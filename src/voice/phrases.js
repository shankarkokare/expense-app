// Everything the assistant says, in English and Marathi
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_MR = ['जानेवारी', 'फेब्रुवारी', 'मार्च', 'एप्रिल', 'मे', 'जून', 'जुलै', 'ऑगस्ट', 'सप्टेंबर', 'ऑक्टोबर', 'नोव्हेंबर', 'डिसेंबर'];

const list = (items, lang) => {
  if (items.length <= 1) return items.join('');
  const last = items[items.length - 1];
  return `${items.slice(0, -1).join(', ')} ${lang === 'mr' ? 'किंवा' : 'or'} ${last}`;
};

// Expense types the assistant can raise (Farm and Event stay on the form)
export const VOICE_TYPES = [
  { key: 'home', en: 'Home', mr: 'घर', words: ['home', 'house', 'ghar', 'घर', 'घरखर्च'] },
  { key: 'child', en: 'Child', mr: 'मूल', words: ['child', 'children', 'kid', 'kids', 'son', 'daughter', 'मूल', 'मुलगा', 'मुलगी', 'मुलांचा', 'मुलाचा', 'मुलांसाठी', 'बाळ'] },
  { key: 'personal', en: 'Personal', mr: 'वैयक्तिक', words: ['personal', 'self', 'वैयक्तिक', 'पर्सनल', 'स्वतः'] },
  { key: 'other', en: 'Other', mr: 'इतर', words: ['other', 'others', 'miscellaneous', 'इतर', 'दुसरा'] },
  { key: 'vehicle', en: 'Vehicle', mr: 'गाडी', words: ['car', 'vehicle', 'bike', 'two wheeler', 'scooter', 'petrol', 'गाडी', 'वाहन', 'कार', 'बाईक', 'दुचाकी', 'स्कूटर'] },
  { key: 'gift', en: 'Gifts', mr: 'भेटवस्तू', words: ['gift', 'gifts', 'present', 'भेट', 'भेटवस्तू', 'गिफ्ट', 'आहेर'] },
];
export const typeName = (key, lang) => {
  const t = VOICE_TYPES.find((x) => x.key === key);
  return t ? t[lang] : key;
};

export const PAY_MODE_OPTIONS = [
  { key: 'Cash', en: 'Cash', mr: 'रोख', words: ['cash', 'rokh', 'रोख', 'कॅश', 'नगद'] },
  { key: 'UPI', en: 'UPI', mr: 'यूपीआय', words: ['upi', 'u p i', 'google pay', 'gpay', 'phonepe', 'phone pay', 'paytm', 'यूपीआय', 'युपीआय', 'गुगल पे', 'फोन पे'] },
  { key: 'Bank Transfer', en: 'Bank transfer', mr: 'बँक ट्रान्सफर', words: ['bank', 'transfer', 'neft', 'imps', 'rtgs', 'बँक', 'ट्रान्सफर'] },
  { key: 'Cheque', en: 'Cheque', mr: 'चेक', words: ['cheque', 'check', 'चेक', 'धनादेश'] },
];

export function speakDate(isoDate, lang) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return `${d} ${(lang === 'mr' ? MONTHS_MR : MONTHS_EN)[m - 1]}${y !== new Date().getFullYear() ? ' ' + y : ''}`;
}

const en = {
  sorry: "Sorry, I didn't catch that. ",
  tapHint: 'Tap an answer, type it, or tap the mic to speak again.',
  noMic: 'Microphone permission is off, so please tap or type your answers.',
  raise: 'Do you want to raise an expense? Say yes or no.',
  raiseAnother: 'Do you want to raise another expense?',
  adminPersonal: 'Your expense will be added as a personal expense.',
  type: (names) => `Which type of expense? ${list(names, 'en')}. For farm and event expenses, please use the form.`,
  forWhat: (names) => `What is it for? ${list([...names, 'something else'], 'en')}.`,
  forWhatLong: (names) => `What is it for? For example ${names.slice(0, 6).join(', ')}. Or say something else.`,
  title: 'Please say a short name for the expense.',
  child: (names) => `Which child? ${list(names, 'en')}.`,
  person: (names) => `For which person? ${list([...names, 'none'], 'en')}.`,
  amount: 'How much is the amount, in rupees?',
  vendor: 'What is the vendor name? Or say no vendor.',
  vendorNotFound: 'I could not find that vendor, so no vendor is set.',
  date: 'Which date? Say today, yesterday, or a date like 15 December.',
  details: 'Any details to add? Say them, or say no.',
  payMode: 'How did you pay? Cash, UPI, bank transfer or cheque?',
  summary: (s) => `${s.type}${s.forWhat ? ', ' + s.forWhat : ''}${s.who ? ', for ' + s.who : ''}, ${s.amount}, ${s.vendor ? 'vendor ' + s.vendor : 'no vendor'}, dated ${s.date}${s.details ? ', details: ' + s.details : ''}${s.mode ? ', paid by ' + s.mode : ''}`,
  confirm: (s) => `Please check. ${s}. Shall I submit it?`,
  submitted: 'Done. Your expense has been sent for approval.',
  added: 'Done. The expense has been added.',
  notSaved: 'Okay, it was not saved.',
  duplicate: 'This expense already exists with the same type, date, amount and vendor, so it was not saved.',
  failed: 'Sorry, it could not be saved. Please try from the form.',
  review: 'Do you want to review the requests waiting for approval?',
  reviewNone: 'There are no requests waiting for approval.',
  reviewCount: (n) => `There ${n === 1 ? 'is 1 request' : `are ${n} requests`}.`,
  reviewItem: (i, n, e) => `Request ${i} of ${n}. ${e.title}, ${e.amount}, ${e.type}, by ${e.by}, dated ${e.date}${e.vendor ? ', vendor ' + e.vendor : ''}.`,
  decide: 'Approve, reject, skip, or open it?',
  opening: 'Opening the expense.',
  whichSup: (names) => `Assign to which supervisor? ${list([...names, 'say I will pay'], 'en')}.`,
  whichSupNoPay: (names) => `Assign to which supervisor? ${list(names, 'en')}.`,
  confirmAssign: (sup, pre) => `Approve and assign to ${sup}, ${pre ? 'paid from the advance' : 'to be reimbursed after payment'}? Yes or no.`,
  confirmPaid: (amt, mode) => `Approve and mark as paid by you, ${amt} by ${mode}? Yes or no.`,
  approved: 'Approved.',
  reason: 'What is the reason for rejecting?',
  confirmReject: (r) => `Reject with the reason: ${r}? Yes or no.`,
  rejected: 'Rejected.',
  skipped: 'Skipped.',
  notChanged: 'Okay, not changed.',
  reviewDone: 'That was the last request.',
  myOpen: 'Do you want to hear your open requests?',
  myOpenNone: 'You have no open requests.',
  myItem: (e) => `${e.title}, ${e.amount}, ${e.status}.`,
  statusPending: 'waiting for approval',
  statusInfo: 'the admin needs more information',
  bye: 'Okay. Have a good day.',
};

const mr = {
  sorry: 'माफ करा, समजले नाही. ',
  tapHint: 'उत्तरावर टॅप करा, टाइप करा, किंवा पुन्हा बोलण्यासाठी माइक दाबा.',
  noMic: 'मायक्रोफोनची परवानगी नाही, कृपया उत्तरे टॅप किंवा टाइप करा.',
  raise: 'तुम्हाला खर्च नोंदवायचा आहे का? होय किंवा नाही सांगा.',
  raiseAnother: 'अजून एक खर्च नोंदवायचा आहे का?',
  adminPersonal: 'तुमचा खर्च वैयक्तिक खर्च म्हणून नोंदवला जाईल.',
  type: (names) => `कोणत्या प्रकारचा खर्च? ${list(names, 'mr')}. शेती आणि कार्यक्रमाचे खर्च फॉर्ममधून भरा.`,
  forWhat: (names) => `खर्च कशासाठी आहे? ${list([...names, 'दुसरे काही'], 'mr')}.`,
  forWhatLong: (names) => `खर्च कशासाठी आहे? उदाहरणार्थ ${names.slice(0, 6).join(', ')}. किंवा दुसरे काही म्हणा.`,
  title: 'खर्चाचे छोटे नाव सांगा.',
  child: (names) => `कोणत्या मुलासाठी? ${list(names, 'mr')}.`,
  person: (names) => `कोणत्या व्यक्तीसाठी? ${list([...names, 'कोणी नाही'], 'mr')}.`,
  amount: 'रक्कम किती रुपये आहे?',
  vendor: 'विक्रेत्याचे नाव सांगा, किंवा विक्रेता नाही म्हणा.',
  vendorNotFound: 'तो विक्रेता सापडला नाही, त्यामुळे विक्रेता नाही ठेवला आहे.',
  date: 'कोणती तारीख? आज, काल, किंवा 15 डिसेंबर अशी तारीख सांगा.',
  details: 'काही तपशील द्यायचा आहे का? सांगा, किंवा नाही म्हणा.',
  payMode: 'पैसे कसे दिले? रोख, यूपीआय, बँक ट्रान्सफर की चेक?',
  summary: (s) => `${s.type}${s.forWhat ? ', ' + s.forWhat : ''}${s.who ? ', ' + s.who + ' साठी' : ''}, ${s.amount}, ${s.vendor ? 'विक्रेता ' + s.vendor : 'विक्रेता नाही'}, दिनांक ${s.date}${s.details ? ', तपशील: ' + s.details : ''}${s.mode ? ', ' + s.mode + ' ने भरले' : ''}`,
  confirm: (s) => `कृपया तपासा. ${s}. सबमिट करू का?`,
  submitted: 'झाले. तुमचा खर्च मंजुरीसाठी पाठवला आहे.',
  added: 'झाले. खर्च नोंदवला आहे.',
  notSaved: 'ठीक आहे, खर्च जतन केला नाही.',
  duplicate: 'याच प्रकार, तारीख, रक्कम आणि विक्रेत्याचा खर्च आधीच नोंदवलेला आहे, त्यामुळे जतन केला नाही.',
  failed: 'माफ करा, जतन करता आले नाही. कृपया फॉर्ममधून भरा.',
  review: 'मंजुरीसाठी प्रलंबित विनंत्या तपासायच्या आहेत का?',
  reviewNone: 'मंजुरीसाठी कोणतीही विनंती प्रलंबित नाही.',
  reviewCount: (n) => `${n} ${n === 1 ? 'विनंती आहे' : 'विनंत्या आहेत'}.`,
  reviewItem: (i, n, e) => `${n} पैकी विनंती क्रमांक ${i}. ${e.title}, ${e.amount}, ${e.type}, ${e.by} यांची, दिनांक ${e.date}${e.vendor ? ', विक्रेता ' + e.vendor : ''}.`,
  decide: 'मंजूर, नामंजूर, पुढे, की उघडायचे?',
  opening: 'खर्च उघडत आहे.',
  whichSup: (names) => `कोणत्या पर्यवेक्षकाकडे द्यायचे? ${list([...names, 'मी भरतो म्हणा'], 'mr')}.`,
  whichSupNoPay: (names) => `कोणत्या पर्यवेक्षकाकडे द्यायचे? ${list(names, 'mr')}.`,
  confirmAssign: (sup, pre) => `मंजूर करून ${sup} यांच्याकडे द्यायचे, ${pre ? 'आगाऊ रकमेतून भरायचे' : 'भरल्यानंतर परतफेड'}? होय की नाही?`,
  confirmPaid: (amt, mode) => `तुम्ही ${mode} ने ${amt} भरले, असे मंजूर करायचे? होय की नाही?`,
  approved: 'मंजूर केले.',
  reason: 'नामंजूर करण्याचे कारण सांगा.',
  confirmReject: (r) => `कारण: ${r}. नामंजूर करायचे? होय की नाही?`,
  rejected: 'नामंजूर केले.',
  skipped: 'पुढे.',
  notChanged: 'ठीक आहे, बदल केला नाही.',
  reviewDone: 'ही शेवटची विनंती होती.',
  myOpen: 'तुमच्या प्रलंबित विनंत्या ऐकायच्या आहेत का?',
  myOpenNone: 'तुमची कोणतीही विनंती प्रलंबित नाही.',
  myItem: (e) => `${e.title}, ${e.amount}, ${e.status}.`,
  statusPending: 'मंजुरीसाठी प्रलंबित',
  statusInfo: 'ॲडमिनला अधिक माहिती हवी आहे',
  bye: 'ठीक आहे. तुमचा दिवस शुभ जावो.',
};

export const phrases = (lang) => (lang === 'mr' ? mr : en);
