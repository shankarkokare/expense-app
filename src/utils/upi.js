// UPI payment links and responses (works with PhonePe, Google Pay, Paytm, BHIM…)
export const PHONEPE_PKG = 'com.phonepe.app';

export const isValidVpa = (v) => /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9]{1,64}$/.test(String(v || '').trim());

// upi://pay?pa=<vpa>&pn=<name>&am=<amount>&cu=INR
// Payments to a personal UPI ID: PhonePe / GPay often block links that carry a merchant-style
// reference (tr) or note (tn) – "for security reasons you cannot proceed". So by default only
// pa, pn, am, cu are sent; withAmount:false leaves the amount for the payer to type.
export function buildUpiUrl({ vpa, name, amount, note, ref, withAmount = true, merchant = false }) {
  const p = [
    ['pa', String(vpa).trim()],
    ['pn', String(name || 'Vendor').replace(/[^a-zA-Z0-9 .]/g, '').slice(0, 40) || 'Vendor'],
    ['am', withAmount && Number(amount) > 0 ? Number(amount).toFixed(2) : ''],
    ['cu', 'INR'],
    ['tn', merchant ? String(note || '').slice(0, 60) : ''],
    ['tr', merchant ? String(ref || '').slice(0, 35) : ''],
  ].filter(([, v]) => v !== '');
  // keep '@' readable in the UPI ID: some UPI apps reject '%40'
  return 'upi://pay?' + p.map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%40/g, '@')}`).join('&');
}

// "txnId=AXI123&responseCode=00&Status=SUCCESS&txnRef=EXP1" → { status, txnId, approvalRef, responseCode }
export function parseUpiResponse(raw) {
  const out = { status: 'UNKNOWN', txnId: '', approvalRef: '', responseCode: '', raw: raw || '' };
  if (!raw) return out;
  String(raw)
    .split('&')
    .forEach((pair) => {
      const i = pair.indexOf('=');
      if (i < 0) return;
      const k = pair.slice(0, i).trim().toLowerCase();
      const v = decodeURIComponent(pair.slice(i + 1).trim().replace(/\+/g, ' '));
      if (k === 'status') out.status = v.toUpperCase();
      else if (k === 'txnid') out.txnId = v;
      else if (k === 'approvalrefno' || k === 'approvalref') out.approvalRef = v;
      else if (k === 'responsecode') out.responseCode = v;
    });
  if (out.status === 'SUCCESS' || out.status === 'SUCCESSFUL') out.status = 'SUCCESS';
  else if (/FAIL/.test(out.status)) out.status = 'FAILURE';
  else if (/SUBMIT|PENDING/.test(out.status)) out.status = 'SUBMITTED';
  return out;
}
