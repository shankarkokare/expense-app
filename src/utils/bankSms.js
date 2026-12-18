// Parses Indian bank / card / UPI transaction SMS into a structured debit.
// Returns null for anything that isn't a completed money-out transaction
// (OTPs, credits, offers, reminders, failed/declined payments).

const BANKS = [
  [/HDFC/i, 'HDFC Bank'],
  [/SBI|CBSSBI/i, 'SBI'],
  [/ICICI/i, 'ICICI Bank'],
  [/AXIS/i, 'Axis Bank'],
  [/KOTAK/i, 'Kotak Bank'],
  [/PNB/i, 'PNB'],
  [/BOI|BKOFIN/i, 'Bank of India'],
  [/BOB|BARODA/i, 'Bank of Baroda'],
  [/CANBNK|CANARA/i, 'Canara Bank'],
  [/UNION/i, 'Union Bank'],
  [/IDFC/i, 'IDFC First'],
  [/YESBNK|YES BANK/i, 'Yes Bank'],
  [/INDUS/i, 'IndusInd Bank'],
  [/FEDBNK|FEDERAL/i, 'Federal Bank'],
  [/KVB|KARUR/i, 'Karur Vysya Bank'],
  [/KARNATAKA|KBLBNK/i, 'Karnataka Bank'],
  [/INDIAN BANK|INDBNK/i, 'Indian Bank'],
  [/IOB/i, 'Indian Overseas Bank'],
  [/PAYTM/i, 'Paytm'],
  [/AMEX/i, 'Amex'],
];

const SKIP = /\bOTP\b|one[\s-]?time password|verification code|will be debited|to be debited|is due|due on|due date|payment due|requested|request of|declined|failed|unsuccessful|reversed|reversal|refund|cashback|pre-?approved|offer|apply now|loan of|win\b|mandate.*(created|registered)|auto ?pay.*(set|registered)|minimum amount due/i;
const DEBIT = /\b(debited|debit|spent|withdrawn|withdrawal|paid|sent|purchase|deducted|transferred|dr\.?\b|txn of|transaction of|used for)\b/i;
const CREDIT = /\b(credited to your|has been credited|received|deposited)\b/i;
const AMOUNT = /(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/gi;

// FNV-1a hash → stable id for de-duplication
export function hashText(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function findAmount(body) {
  AMOUNT.lastIndex = 0;
  let m;
  while ((m = AMOUNT.exec(body))) {
    const before = body.slice(Math.max(0, m.index - 18), m.index);
    if (/bal|balance|limit|avl|available/i.test(before)) continue; // skip balance figures
    const v = Number(m[1].replace(/,/g, ''));
    if (v > 0) return v;
  }
  const m2 = body.match(/(?:debited|spent|paid|sent|deducted)\s+(?:by|for|of|with)\s*(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i);
  return m2 ? Number(m2[1].replace(/,/g, '')) || null : null;
}

const tidy = (s) =>
  s
    .replace(/\s+/g, ' ')
    .replace(/^(vpa|upi|mr\.?|ms\.?|m\/s\.?)\s+/i, '')
    .replace(/[\s.,;:-]+$/, '')
    .trim();

function prettyVpa(v) {
  const handle = v.split('@')[0].replace(/[._-]+/g, ' ').replace(/\d{6,}/g, '').trim();
  return handle ? handle.replace(/\b\w/g, (c) => c.toUpperCase()) : v;
}

function findMerchant(body) {
  const patterns = [
    /;\s*([A-Za-z0-9 &.'\-]{2,40}?)\s+credited/i, // ICICI: "...; NETFLIX credited"
    /UPI\/(?:P2M|P2A|DR)\/\d+\/([A-Za-z0-9 &.\-]{2,40})/i, // UPI/P2M/1234/SWIGGY
    /\bat\s+([A-Za-z0-9&.'\-* ]{2,40}?)(?=\s+on\b|\s+via\b|\s+ref|\s+txn|\s+avl|\s+from\b|\.\s|,|\(|$)/i, // at AMAZON on
    /\bto\s+(?:vpa\s+|a\/c\s+)?([A-Za-z0-9@&.'\- ]{2,40}?)(?=\s+on\b|\s+ref|\s+upi|\s+via\b|\s*\(|\.\s|,|$)/i, // to VPA x@y / To RAMESH
    /\binfo[:\s]+([A-Za-z0-9 \/&.\-]{2,40})/i,
  ];
  for (const re of patterns) {
    const m = body.match(re);
    if (m) {
      let name = tidy(m[1].split(/\.\s|\s+avl\b|\s+bal\b|\s+ref|\s+from\b/i)[0]);
      if (/^(your|a\/c|ac|account|card|xx|\*)/i.test(name) || /^[x*\d\s]+$/i.test(name)) continue;
      if (name.includes('@')) name = prettyVpa(name);
      if (name.length >= 2) return name.slice(0, 40);
    }
  }
  return '';
}

function findBank(sender, body) {
  for (const [re, name] of BANKS) if (re.test(sender || '')) return name;
  for (const [re, name] of BANKS) if (re.test(body)) return name;
  return (sender || '').replace(/^[A-Z]{2}-/i, '').replace(/-[A-Z]$/i, '') || 'Bank';
}

function findMode(body) {
  if (/\bupi\b|vpa/i.test(body)) return 'UPI';
  if (/\batm\b|withdrawn|withdrawal/i.test(body)) return 'ATM';
  if (/credit card|debit card|\bcard\b/i.test(body)) return 'Card';
  if (/\bneft\b/i.test(body)) return 'NEFT';
  if (/\bimps\b/i.test(body)) return 'IMPS';
  if (/\brtgs\b/i.test(body)) return 'RTGS';
  return 'Bank';
}

// Best-guess category from merchant/body. Admin can change it before approving.
const RULES = [
  { re: /school|college|academy|tuition|coaching|universit|vidyalaya|book ?store|stationer|exam fee|byju|vedantu/i, category: 'child', subType: 'education' },
  { re: /toy|hamleys|firstcry|games?\b|playstation|sports|decathlon|play ?zone/i, category: 'child', subType: 'games' },
  { re: /fertili[sz]|seeds?\b|agro|krishi|pesticide|tractor|farm|nursery|irrigation|drip|cattle|feed|dairy|mandi|urea|kisan/i, category: 'farm' },
  { re: /electric|bescom|mseb|tneb|power|water bill|gas|indane|bharat ?gas|hp ?gas|grocery|kirana|mart|bigbasket|blinkit|zepto|swiggy|zomato|amazon|flipkart|myntra|recharge|airtel|jio|\bvi\b|broadband|rent|dmart|reliance|petrol|fuel|pharma|medical|hospital|clinic/i, category: 'home' },
];

export function guessCategory(text) {
  for (const r of RULES) if (r.re.test(text)) return { category: r.category, subType: r.subType || null };
  return { category: 'other', subType: null };
}

export function parseBankSms(body, sender = '', smsDateMs = Date.now()) {
  if (!body || typeof body !== 'string') return null;
  const text = body.replace(/\s+/g, ' ').trim();
  if (SKIP.test(text)) return null;
  const isDebit = DEBIT.test(text);
  if (!isDebit || (CREDIT.test(text) && !/debited|spent|withdrawn|sent|paid/i.test(text))) return null;
  const amount = findAmount(text);
  if (!amount) return null;
  // must look like it's about an account / card / UPI
  if (!/a\/c|acct|account|card|upi|vpa|bank|\bxx|\*\d{3,}|atm|neft|imps|wallet/i.test(text)) return null;

  const mode = findMode(text);
  const merchant = mode === 'ATM' ? 'ATM Cash Withdrawal' : findMerchant(text);
  const acct = (text.match(/(?:a\/c|acct|account|card)\s*(?:no\.?)?\s*(?:ending\s*(?:with)?\s*)?[x*\s.]*(\d{3,6})/i) || [])[1] || '';
  const ref = (text.match(/(?:ref(?:erence)?\.?\s*(?:no\.?)?|utr|upi ref(?:\s*no)?|rrn|txn\s*(?:id|no))[:\s#.-]*([A-Za-z0-9]{6,22})/i) || text.match(/\bupi[:\s]+(\d{10,22})/i) || [])[1] || '';
  const d = new Date(smsDateMs);
  const pad = (x) => String(x).padStart(2, '0');
  const guess = guessCategory(`${merchant} ${text}`);

  return {
    hash: hashText(text.toLowerCase()),
    amount,
    merchant: merchant || 'Bank transaction',
    bank: findBank(sender, text),
    account: acct,
    mode,
    ref,
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    smsDate: smsDateMs,
    sender: sender || '',
    body: text,
    suggested: {
      category: guess.category,
      subType: guess.subType,
      title: merchant ? `${merchant}` : 'Bank payment',
    },
  };
}
