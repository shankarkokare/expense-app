// Pictures and words for the simple (voice-first) expense screens
export const TYPES = [
  { key: 'farm', emoji: '🌾', en: 'Farm', mr: 'शेती', color: '#2E7D32', bg: '#E8F5E9', words: ['farm', 'शेती', 'शेत', 'शेतीचा', 'शेताचा', 'पीक', 'खत', 'मजुरी', 'फवारणी', 'मशागत', 'sheti'] },
  { key: 'home', emoji: '🏠', en: 'Home', mr: 'घर', color: '#1565C0', bg: '#E3F2FD', words: ['home', 'house', 'घर', 'घरचा', 'घराचा', 'घरासाठी', 'किराणा', 'लाईट', 'वीज', 'ghar'] },
  { key: 'event', emoji: '🎉', en: 'Event', mr: 'कार्यक्रम', color: '#7B1FA2', bg: '#F3E5F5', words: ['event', 'कार्यक्रम', 'कार्यक्रमाचा', 'लग्न', 'समारंभ', 'उत्सव', 'बांधकाम', 'karyakram'] },
  { key: 'personal', emoji: '👤', en: 'Personal', mr: 'वैयक्तिक', color: '#E65100', bg: '#FFF3E0', words: ['personal', 'वैयक्तिक', 'माझा', 'माझे', 'स्वतः', 'स्वतःचा', 'दवाखाना', 'स्वतःसाठी'] },
  { key: 'other', emoji: '📝', en: 'Other', mr: 'इतर', color: '#455A64', bg: '#ECEFF1', words: ['other', 'इतर', 'दुसरा', 'दुसरे', 'बाकी'], wide: true },
];
export const FARM_WORK_EMOJI = { fertilizer: '🧪', labour: '👷', insecticide: '🐛', tilling: '🚜' };
export const FARM_WORK_WORDS = {
  fertilizer: ['fertilizer', 'खत', 'खताचे', 'खतासाठी', 'युरिया', 'urea', 'dap', 'पोटॅश', 'khat'],
  labour: ['labour', 'labor', 'मजुरी', 'मजूर', 'मजुरांची', 'कामगार', 'majuri'],
  insecticide: ['insecticide', 'spray', 'फवारणी', 'औषध', 'औषधे', 'कीटकनाशक', 'औषधाचे'],
  tilling: ['tilling', 'मशागत', 'नांगरणी', 'ट्रॅक्टर', 'रोटाव्हेटर', 'कुळवणी', 'tractor'],
};
const CROP_EMOJI = [
  [/sugar|ऊस/i, '🎋'], [/onion|कांदा/i, '🧅'], [/soy|सोयाबीन/i, '🌿'], [/cotton|कापूस/i, '☁️'], [/wheat|गहू/i, '🌾'], [/rice|paddy|भात|तांदूळ/i, '🌾'],
  [/tomato|टोमॅटो/i, '🍅'], [/grape|द्राक्ष/i, '🍇'], [/banana|केळ/i, '🍌'], [/mango|आंबा/i, '🥭'], [/chilli|मिरची/i, '🌶️'], [/potato|बटाटा/i, '🥔'], [/maize|corn|मका/i, '🌽'], [/pomegranate|डाळिंब/i, '🍎'], [/turmeric|हळद/i, '🟡'], [/groundnut|भुईमूग/i, '🥜'],
];
export const cropEmoji = (n) => (CROP_EMOJI.find(([re]) => re.test(n || '')) || [0, '🌱'])[1];
const ITEM_EMOJI = [
  [/sand|वाळू/i, '🏖️'], [/cement|सिमेंट/i, '🧱'], [/brick|वीट|विटा/i, '🧱'], [/steel|rod|सळई/i, '🔩'], [/food|meal|lunch|dinner|catering|जेवण|केटरिंग/i, '🍛'], [/grocer|किराणा/i, '🛒'],
  [/electric|light|वीज|लाईट/i, '💡'], [/water|पाणी/i, '💧'], [/medic|doctor|hospital|औषध|दवाखाना|डॉक्टर/i, '💊'], [/school|book|stationery|शाळा|पुस्तक/i, '📚'], [/fuel|petrol|diesel|पेट्रोल|डिझेल/i, '⛽'],
  [/mandap|tent|pandal|मंडप|तंबू/i, '⛺'], [/flower|decor|फुल|सजावट/i, '💐'], [/cloth|कपडे/i, '👕'], [/gas|गॅस/i, '🔥'], [/phone|mobile|recharge|मोबाईल/i, '📱'], [/rent|भाडे/i, '🏠'], [/labour|मजुरी/i, '👷'], [/milk|दूध/i, '🥛'], [/transport|travel|प्रवास|वाहतूक/i, '🚚'],
];
export const itemEmoji = (n) => (ITEM_EMOJI.find(([re]) => re.test(n || '')) || [0, '🧾'])[1];

// how an expense stands, in pictures
export function statusLook(e) {
  const s = e.status;
  if (s === 'pending') return { emoji: '⏳', en: 'Waiting', mr: 'वाट पाहत आहे', color: '#E65100', group: 'wait' };
  if (s === 'info_requested') return { emoji: '❓', en: 'Info needed', mr: 'माहिती हवी', color: '#C62828', group: 'wait' };
  if (s === 'approved' || s === 'processing') return { emoji: '✅', en: 'Approved', mr: 'मंजूर', color: '#1B7F5A', group: 'ok' };
  if (s === 'partial') return { emoji: '💰', en: 'Part paid', mr: 'काही पैसे दिले', color: '#2D6CDF', group: 'paid' };
  if (['paid', 'processed', 'settled', 'review'].includes(s)) return e.userPaid ? { emoji: '💰', en: 'Repaid to you', mr: 'पैसे परत मिळाले', color: '#2D6CDF', group: 'paid' } : { emoji: '💰', en: 'Paid', mr: 'पैसे दिले', color: '#2D6CDF', group: 'paid' };
  if (s === 'rejected') return { emoji: '❌', en: 'Rejected', mr: 'नाकारले', color: '#C62828', group: 'no' };
  return { emoji: '🚫', en: 'Cancelled', mr: 'रद्द', color: '#9AA39F', group: 'no' };
}
