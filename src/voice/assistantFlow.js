// The voice conversation: greeting → raise expenses (repeat) → admin reviews approvals / others hear their open requests.
// io.say(text) speaks; io.ask(spec) speaks a question and resolves with the parsed answer (voice, tap or typing).
// Throws CANCEL when the user says "stop" or closes the assistant.
import { phrases, VOICE_TYPES, PAY_MODE_OPTIONS, typeName, speakDate } from './phrases';
import { yesNo, pickOption, spokenNumber, spokenDate, freeText, WORDS, norm } from './parse';
import { summaryText, rupeesText } from '../services/voice';
import { fundSummary } from '../utils/funds';
import { catLabel, expTitle, todayISO } from '../utils/format';

export const CANCEL = { cancel: true };

const YES_NO = (lang) => [
  { key: 'yes', label: lang === 'mr' ? 'होय' : 'Yes', words: WORDS.yes },
  { key: 'no', label: lang === 'mr' ? 'नाही' : 'No', words: WORDS.no },
];
const parseYesNo = (alts) => {
  const v = yesNo(alts);
  return v == null ? undefined : v ? 'yes' : 'no';
};

async function askYes(io, lang, text) {
  return (await io.ask({ text, options: YES_NO(lang), parse: parseYesNo })) === 'yes';
}

// one option from a list (the list is read out in the question)
const askPick = (io, text, options) => io.ask({ text, options, parse: (alts) => pickOption(alts, options) ?? undefined });

export async function runAssistant(ctx) {
  const { lang, profile, io, greet } = ctx;
  const T = phrases(lang);
  if (greet) await io.say(summaryText(profile, ctx.data, lang));

  // ---------- raise expenses: asked again after each one ----------
  // (not for the admin: the admin's voice assistant only reviews approvals)
  let first = true;
  while (profile.role !== 'admin' && (await askYes(io, lang, first ? T.raise : T.raiseAnother))) {
    first = false;
    await raiseExpense(ctx);
  }

  // ---------- then: approvals (admin) or my open requests ----------
  if (profile.role === 'admin') {
    if (await askYes(io, lang, T.review)) await reviewApprovals(ctx);
  } else if (await askYes(io, lang, T.myOpen)) {
    const mine = ctx.data.expenses.filter((e) => (e.requestedBy === profile.id || e.raisedBy === profile.id) && ['pending', 'info_requested'].includes(e.status));
    if (!mine.length) await io.say(T.myOpenNone);
    for (const e of mine.slice(0, 15))
      await io.say(T.myItem({ title: expTitle(e), amount: rupeesText(e.amount, lang), status: e.status === 'pending' ? T.statusPending : T.statusInfo }));
  }
  await io.say(T.bye);
}

async function raiseExpense(ctx) {
  const { lang, profile, io, lists, data, api } = ctx;
  const T = phrases(lang);
  const isAdmin = profile.role === 'admin';
  const f = { category: null, subType: null, subTypeLabel: null, childId: null, childName: '', personId: null, personName: '' };

  // 1. type (admin raises personal expenses only, like the form)
  if (isAdmin) {
    f.category = 'personal';
    await io.say(T.adminPersonal);
  } else {
    const opts = VOICE_TYPES.map((t) => ({ key: t.key, label: t[lang], words: [t.en, t.mr, ...t.words] }));
    f.category = await askPick(io, T.type(opts.map((o) => o.label)), opts);
  }

  // 2. what it is for (the admin's expense items for this type)
  const items = lists.expenseItems[f.category] || [];
  if (items.length) {
    const opts = [...items.map((i) => ({ key: i.key, label: i.label })), { key: '__other', label: lang === 'mr' ? 'दुसरे काही' : 'Something else', words: WORDS.other }];
    const q = items.length <= 8 ? T.forWhat(items.map((i) => i.label)) : T.forWhatLong(items.map((i) => i.label));
    const k = await askPick(io, q, opts);
    if (k !== '__other') {
      f.subType = k;
      f.subTypeLabel = items.find((i) => i.key === k).label;
    }
  }
  let title = f.subTypeLabel;
  if (!title) title = await io.ask({ text: T.title, input: 'text', parse: (alts) => freeText(alts) ?? undefined });

  // 3. child / person
  if (f.category === 'child' && lists.children.length) {
    const k = await askPick(io, T.child(lists.children.map((c) => c.label)), lists.children);
    f.childId = k;
    f.childName = lists.children.find((c) => c.key === k).label;
  }
  if (f.category === 'personal' && lists.persons.length) {
    const opts = [...lists.persons, { key: '__none', label: lang === 'mr' ? 'कोणी नाही' : 'None', words: WORDS.none }];
    const k = await askPick(io, T.person(lists.persons.map((p) => p.label)), opts);
    if (k !== '__none') {
      f.personId = k;
      f.personName = lists.persons.find((p) => p.key === k).label;
    }
  }

  // 4. amount
  const amount = await io.ask({ text: T.amount, input: 'number', parse: (alts) => spokenNumber(alts) ?? undefined });

  // 5. vendor (only onboarded vendors of this type; otherwise none)
  const vendors = (data.vendors || []).filter((v) => v.active && (v.categories || []).includes(f.category));
  let vendor = null;
  if (vendors.length) {
    const opts = [{ key: '__none', label: lang === 'mr' ? 'विक्रेता नाही' : 'No vendor', words: WORDS.none }, ...vendors.map((v) => ({ key: v.id, label: v.name, words: [v.contactPerson].filter(Boolean) }))];
    const k = await io.ask({ text: T.vendor, options: opts, parse: (alts) => pickOption(alts, opts) ?? (freeText(alts) ? '__unknown' : undefined) });
    if (k === '__unknown') await io.say(T.vendorNotFound);
    else if (k !== '__none') vendor = vendors.find((v) => v.id === k) || null;
  }

  // 6. date
  const expenseDate = await io.ask({
    text: T.date,
    input: 'text',
    options: [
      { key: todayISO(), label: lang === 'mr' ? 'आज' : 'Today' },
      { key: spokenDate(['yesterday']), label: lang === 'mr' ? 'काल' : 'Yesterday' },
    ],
    parse: (alts) => spokenDate(alts) ?? undefined,
  });

  // 7. details
  const details = await io.ask({
    text: T.details,
    input: 'text',
    options: [{ key: '__none', label: lang === 'mr' ? 'नाही' : 'No', words: WORDS.no }],
    parse: (alts) => {
      if (yesNo(alts) === false && norm(alts[0]).split(' ').length <= 2) return '__none';
      return freeText(alts) ?? undefined;
    },
  });
  const description = details === '__none' ? '' : details;

  // 8. admin: how it was paid
  let payMode = null;
  if (isAdmin) {
    const opts = PAY_MODE_OPTIONS.map((m) => ({ key: m.key, label: m[lang], words: [m.en, m.mr, ...m.words] }));
    payMode = await askPick(io, T.payMode, opts);
  }

  // 9. read back and confirm
  const s = T.summary({
    type: typeName(f.category, lang),
    forWhat: title,
    who: f.childName || f.personName,
    amount: rupeesText(amount, lang),
    vendor: vendor ? vendor.name : '',
    date: speakDate(expenseDate, lang),
    details: description,
    mode: payMode ? (PAY_MODE_OPTIONS.find((m) => m.key === payMode) || {})[lang] : '',
  });
  if (!(await askYes(io, lang, T.confirm(s)))) return io.say(T.notSaved);

  const d = { ...f, title, description, event: null, crops: [], items: [], amount, amountPending: false, expenseDate, vendor, forUser: null };
  try {
    if (isAdmin) await api.createAdminExpense(profile, d, { how: 'paid', paymentMode: payMode });
    else await api.createExpense(profile, d);
    await io.say(isAdmin ? T.added : T.submitted);
  } catch (err) {
    await io.say(api.isDuplicateError(err) ? T.duplicate : T.failed);
  }
}

async function reviewApprovals(ctx) {
  const { lang, profile, io, data, api } = ctx;
  const T = phrases(lang);
  const queue = data.expenses
    .filter((e) => e.status === 'pending')
    .sort((a, b) => String(a.expenseDate || '').localeCompare(String(b.expenseDate || '')));
  if (!queue.length) return io.say(T.reviewNone);
  await io.say(T.reviewCount(queue.length));
  const users = data.users || [];
  const supervisors = users.filter((u) => u.role === 'supervisor' && u.status === 'approved');
  const decideOpts = [
    { key: 'reject', label: lang === 'mr' ? 'नामंजूर' : 'Reject', words: WORDS.reject }, // checked first: "नामंजूर" contains "मंजूर"
    { key: 'approve', label: lang === 'mr' ? 'मंजूर' : 'Approve', words: WORDS.approve },
    { key: 'skip', label: lang === 'mr' ? 'पुढे' : 'Skip', words: WORDS.skip },
    { key: 'open', label: lang === 'mr' ? 'उघडा' : 'Open', words: WORDS.open },
  ];
  const parseDecision = (alts) => {
    for (const a of alts) {
      const t = norm(a);
      if (WORDS.reject.some((w) => t.includes(norm(w)))) return 'reject';
      if (WORDS.approve.some((w) => t.includes(norm(w)))) return 'approve';
      if (WORDS.skip.some((w) => t.includes(norm(w)))) return 'skip';
      if (WORDS.open.some((w) => t.includes(norm(w)))) return 'open';
    }
    return pickOption(alts, decideOpts) ?? undefined;
  };

  for (let i = 0; i < queue.length; i++) {
    const e = queue[i];
    await io.say(
      T.reviewItem(i + 1, queue.length, {
        title: expTitle(e),
        amount: Number(e.amount) > 0 ? rupeesText(e.amount, lang) : lang === 'mr' ? 'रक्कम बिलानुसार' : 'amount as per bill',
        type: catLabel(e),
        by: e.raisedByName ? `${e.requestedByName} (${e.raisedByName})` : e.requestedByName,
        date: e.expenseDate ? speakDate(e.expenseDate, lang) : '',
        vendor: e.vendorId ? e.vendorName : '',
      })
    );
    const choice = await io.ask({ text: T.decide, options: decideOpts, parse: parseDecision });
    if (choice === 'open') {
      await io.say(T.opening);
      ctx.openExpense(e.id); // shows the expense on screen and ends the assistant
      throw CANCEL;
    }
    if (choice === 'skip') {
      await io.say(T.skipped);
      continue;
    }
    try {
      if (choice === 'reject') {
        const reason = await io.ask({ text: T.reason, input: 'text', parse: (alts) => freeText(alts) ?? undefined });
        if (await askYes(io, lang, T.confirmReject(reason))) {
          await api.rejectExpense(e, profile, reason);
          await io.say(T.rejected);
        } else await io.say(T.notChanged);
        continue;
      }
      // approve: the supervisor who raised it, otherwise ask (or the admin pays)
      const own = supervisors.find((s) => s.id === e.requestedBy || s.id === e.raisedBy);
      const canSelfPay = Number(e.amount) > 0;
      let who = own ? own.id : null;
      if (!who) {
        const opts = [
          ...supervisors.map((s) => ({ key: s.id, label: s.name })),
          ...(canSelfPay ? [{ key: '__self', label: lang === 'mr' ? 'मी भरतो' : 'I will pay', words: WORDS.selfPay }] : []),
        ];
        if (!opts.length) {
          await io.say(T.notChanged);
          continue;
        }
        const names = supervisors.map((s) => s.name);
        who = await askPick(io, canSelfPay ? T.whichSup(names) : T.whichSupNoPay(names), opts);
      }
      if (who === '__self') {
        const opts = PAY_MODE_OPTIONS.map((m) => ({ key: m.key, label: m[lang], words: [m.en, m.mr, ...m.words] }));
        const mode = await askPick(io, T.payMode, opts);
        if (await askYes(io, lang, T.confirmPaid(rupeesText(e.amount, lang), (PAY_MODE_OPTIONS.find((m) => m.key === mode) || {})[lang]))) {
          await api.recordExpensePayment(e, profile, { amount: Number(e.amount), mode, ref: '', note: 'Approved by voice', final: true });
          await io.say(T.approved);
        } else await io.say(T.notChanged);
        continue;
      }
      const sup = supervisors.find((s) => s.id === who);
      // same rule as the form: from the advance only when enough is available
      const pre = fundSummary(sup.id, data.fundTxns || [], data.expenses).available >= Number(e.amount || 0) && Number(e.amount) > 0;
      if (await askYes(io, lang, T.confirmAssign(sup.name, pre))) {
        await api.approveExpense(e.id, profile, sup, 'Approved by voice', pre ? 'prefund' : 'postfund');
        await io.say(T.approved);
      } else await io.say(T.notChanged);
    } catch (err) {
      if (err === CANCEL) throw err;
      await io.say(T.failed);
    }
  }
  await io.say(T.reviewDone);
}
