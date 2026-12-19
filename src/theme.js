export const colors = {
  primary: '#1B7F5A',
  primaryDark: '#14603F',
  primaryLight: '#E3F2EC',
  bg: '#F6F8F7',
  accent: '#FFB300', // highlights on the home page
  card: '#FFFFFF',
  text: '#1A1F1C',
  muted: '#6B7570',
  border: '#E1E6E3',
  danger: '#C0392B',
  warning: '#D98A00',
  info: '#2D6CDF',
};

export const CATEGORIES = [
  { key: 'home', label: 'Home', icon: 'home-outline', color: '#2D6CDF' },
  { key: 'farm', label: 'Farm', icon: 'leaf-outline', color: '#1B7F5A' },
  { key: 'child', label: 'Child', icon: 'happy-outline', color: '#F4511E' },
  { key: 'personal', label: 'Personal', icon: 'person-outline', color: '#AB47BC' },
  { key: 'other', label: 'Other', icon: 'apps-outline', color: '#D98A00' },
  { key: 'vehicle', label: 'Car / 2-wheeler', icon: 'car-outline', color: '#455A64' },
  { key: 'gift', label: 'Gifts', icon: 'gift-outline', color: '#E91E63' },
  { key: 'event', label: 'Event', icon: 'calendar-outline', color: '#6A1B9A' },
];

// Expense types inside a category (only Child has them for now)
export const SUBCATEGORIES = {
  child: [
    { key: 'education', label: 'Education', icon: 'school-outline', color: '#3949AB' },
    { key: 'hospital', label: 'Hospital', icon: 'medkit-outline', color: '#E53935' },
    { key: 'games', label: 'Games', icon: 'game-controller-outline', color: '#8E24AA' },
    { key: 'purchase', label: 'Purchase', icon: 'bag-handle-outline', color: '#FB8C00' },
  ],
};

// Expense request lifecycle:
// pending → approved (admin, assigns supervisor) → processing → processed (supervisor paid vendor) → settled (admin ↔ supervisor)
export const STATUS = {
  pending: { label: 'Pending Approval', color: '#D98A00' },
  info_requested: { label: 'Needs Info', color: '#E67E22' }, // admin asked the requester for more details
  approved: { label: 'Approved', color: '#2D6CDF' },
  processing: { label: 'Processing', color: '#7B4DD6' },
  partial: { label: 'Partial Paid · Pending', color: '#E65100' }, // part of the amount paid, balance still due
  review: { label: 'Paid by supervisor · Review', color: '#8E44AD' }, // supervisor already paid; admin reviews
  processed: { label: 'Paid · To Settle', color: '#0E8C8C' },
  settled: { label: 'Settled', color: '#1B7F5A' },
  paid: { label: 'Paid', color: '#00897B' }, // paid directly by admin, or from an approved bank SMS
  rejected: { label: 'Rejected', color: '#C0392B' },
  cancelled: { label: 'Cancelled', color: '#7F8C8D' },
};

export const USER_STATUS = {
  pending: { label: 'Pending', color: '#D98A00' },
  approved: { label: 'Active', color: '#1B7F5A' },
  rejected: { label: 'Rejected', color: '#C0392B' },
  disabled: { label: 'Disabled', color: '#7F8C8D' },
};

export const SETTLEMENT_STATUS = {
  pending: { label: 'Awaiting Confirmation', color: '#D98A00' },
  confirmed: { label: 'Confirmed', color: '#1B7F5A' },
};

export const PAYMENT_MODES = ['Cash', 'UPI', 'Bank Transfer', 'Cheque'];

export const BANK_TXN_STATUS = {
  pending: { label: 'Awaiting Admin', color: '#D98A00' },
  approved: { label: 'Added as Expense', color: '#1B7F5A' },
  linked: { label: 'Linked to expense', color: '#2D6CDF' },
  rejected: { label: 'Rejected', color: '#C0392B' },
};

// ---------- farm & crop management ----------
export const FARM_UNITS = [
  { key: 'acres', label: 'Acres' },
  { key: 'hectares', label: 'Hectares' },
  { key: 'guntha', label: 'Guntha' },
];

export const CROP_STATUS = {
  active: { label: 'Growing', color: '#1B7F5A' },
  sell_awaiting: { label: 'Sell Awaiting', color: '#D98A00' }, // harvested, not sold yet
  sold: { label: 'Sold', color: '#2D6CDF' },
  harvested: { label: 'Harvested', color: '#2D6CDF' }, // older crops (shown by their sale stage)
  cancelled: { label: 'Cancelled', color: '#7F8C8D' },
};

// Duration presets (days)
export const CROP_DURATIONS = [
  { key: '30', label: '1 month' },
  { key: '60', label: '2 months' },
  { key: '90', label: '3 months' },
  { key: '120', label: '4 months' },
  { key: '150', label: '5 months' },
  { key: '180', label: '6 months' },
  { key: '270', label: '9 months' },
  { key: '365', label: '1 year' },
];

// Quick-pick crop names (user can type any name)
export const CROP_SUGGESTIONS = ['Paddy', 'Sugarcane', 'Maize', 'Ragi', 'Cotton', 'Groundnut', 'Tomato', 'Banana', 'Coconut', 'Arecanut', 'Turmeric', 'Chilli'];

// ---------- lend / borrow ----------
export const LOAN_TYPES = [
  { key: 'lent', label: 'I lent money', icon: 'arrow-up-circle-outline' },
  { key: 'borrowed', label: 'I borrowed money', icon: 'arrow-down-circle-outline' },
];
export const LOAN_PARTIES = [
  { key: 'bank', label: 'Bank', icon: 'business-outline' },
  { key: 'friend', label: 'Friend / Relative', icon: 'people-outline' },
  { key: 'other', label: 'Other', icon: 'person-outline' },
];
export const INTEREST_TYPES = [
  { key: 'none', label: 'No interest' },
  { key: 'simple', label: 'Simple interest' },
  { key: 'compound', label: 'Compound' },
];
export const RATE_PER = [
  { key: 'month', label: '% per month' },
  { key: 'year', label: '% per year' },
];
export const LOAN_COLORS = { lent: '#1B7F5A', borrowed: '#C0392B' };

// ---------- events ----------
export const EVENT_TYPES = [
  { key: 'marriage', label: 'Marriage', icon: 'heart-outline', color: '#C2185B' },
  { key: 'function', label: 'Function', icon: 'sparkles-outline', color: '#7B4DD6' },
  { key: 'trip', label: 'Travel Trip', icon: 'airplane-outline', color: '#2D6CDF' },
  { key: 'other', label: 'Other', icon: 'calendar-outline', color: '#D98A00' },
];
export const EVENT_STATUS = {
  active: { label: 'Active', color: '#1B7F5A' },
  completed: { label: 'Completed', color: '#7F8C8D' },
};

// ---------- dropdown lists ----------
// Built-in farm expense types (more can be added in Dropdown Lists)
export const FARM_TYPES_DEFAULT = [
  { key: 'fertilizer', label: 'Fertilizer', icon: 'flask-outline' },
  { key: 'labour', label: 'Labour cost', icon: 'people-outline' },
  { key: 'insecticide', label: 'Insecticide', icon: 'bug-outline' },
  { key: 'tilling', label: 'Tilling', icon: 'construct-outline' },
];
// Built-in units (admin adds more in Dropdown Lists → Units)
export const UNITS_DEFAULT = [
  { key: 'Bag', label: 'Bag' },
  { key: 'Kg', label: 'Kg' },
];
// How an expense item (Groceries, Electricity bill…) is entered
export const ITEM_FIELDS = [
  { key: 'goods', label: 'Item, qty & rate', icon: 'list-outline', hint: 'e.g. Groceries: item, quantity, rate (optional)' },
  { key: 'goodsQty', label: 'Item & qty', icon: 'shirt-outline', hint: 'e.g. Clothing: item and quantity, plus total amount' },
  { key: 'amount', label: 'Amount only', icon: 'cash-outline', hint: 'e.g. Electricity bill, PMC tax, school fees' },
  { key: 'text', label: 'Text & optional amount', icon: 'document-text-outline', hint: 'e.g. Stationery: write the items; amount if known' },
];
// Guess for items added before this setting existed
export const guessItemFields = (name) =>
  /station|notebook|books?\b/i.test(name || '')
    ? 'text'
    : /bill|tax|rent|fee|emi|recharge|insurance|premium|electric|water|gas|internet|wifi|mobile|school|tuition/i.test(name || '')
    ? 'amount'
    : /cloth|dress|shirt|saree|shoe|uniform/i.test(name || '')
    ? 'goodsQty'
    : 'goods';
export const MASTER_LISTS = {
  farmType: { title: 'Farm expense types', icon: 'leaf-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. Irrigation, Seeds, Harvesting' },
  fertilizer: { title: 'Fertilizers', icon: 'flask-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. Urea, DAP, Potash' },
  tillingType: { title: 'Tilling types', icon: 'construct-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. Ploughing, Rotavator, Harrowing' },
  unit: { title: 'Units', icon: 'scale-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. Litre, Packet, Tonne' },
  person: { title: 'Persons (pocket money & personal)', icon: 'people-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. Pratima' },
  insecticide: { title: 'Insecticides', icon: 'bug-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. Imidacloprid, Chlorpyrifos' },
  workType: { title: 'Labour work types', icon: 'hammer-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. Weeding, Sowing, Picking, Spraying' },
  child: { title: 'Children', icon: 'happy-outline', editors: ['admin', 'supervisor'], placeholder: "Child's name" },
  shareName: { title: 'Share names', icon: 'trending-up-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. Reliance Industries' },
  goldVendor: { title: 'Gold vendors', icon: 'storefront-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. PNG Jewellers, Pune' },
  shareHolder: { title: 'Share account holders', icon: 'person-circle-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. Shankar Kokare (Zerodha)' },
  fundType: { title: 'Received fund types', icon: 'wallet-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. Rent, Interest, Gift' },
  expenseItem: { title: 'Expense items', icon: 'pricetag-outline', editors: ['admin', 'supervisor'], placeholder: 'e.g. Groceries, Diesel, Electricity bill', byCategory: true },
};

// ---------- received funds ----------
// Built-in types (admin adds more in Dropdown Lists → Received fund types). 'loan' is set automatically for new loans.
export const FUND_TYPES_DEFAULT = [
  { key: 'crop', label: 'Crop', icon: 'leaf-outline' },
  { key: 'salary', label: 'Salary', icon: 'briefcase-outline' },
];
export const FUND_TYPE_LABELS = { crop: 'Crop', salary: 'Salary', loan: 'Loan', loanrepay: 'Loan repayment' };
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// How the item lines of an expense are entered
export const ENTRY_STYLES = [
  { key: 'qty', label: 'Qty × rate', icon: 'calculator-outline' },
  { key: 'rate', label: 'Rate & amount', icon: 'pricetags-outline' },
  { key: 'amount', label: 'Amount only', icon: 'cash-outline' },
];
