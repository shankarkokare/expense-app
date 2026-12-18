// Supervisor fund (advance) maths.
// balance   = money given − money returned − money spent on pre-funded expenses
// committed = pre-funded expenses approved but not yet paid
// available = balance − committed  (what can still be pre-funded)
const COMMITTED = ['approved', 'processing'];
const sum = (list) => list.reduce((s, x) => s + Number(x.amount || 0), 0);

export function fundSummary(supervisorId, txns = [], expenses = []) {
  const mine = txns.filter((t) => t.supervisorId === supervisorId);
  const given = sum(mine.filter((t) => t.type === 'advance'));
  const returned = sum(mine.filter((t) => t.type === 'return'));
  const spent = sum(mine.filter((t) => t.type === 'spend'));
  const balance = given - returned - spent;
  // part-paid pre-funded expenses still need their unpaid balance
  const committed =
    sum(expenses.filter((e) => e.supervisorId === supervisorId && e.fundingMode === 'prefund' && COMMITTED.includes(e.status))) +
    expenses
      .filter((e) => e.supervisorId === supervisorId && e.fundingMode === 'prefund' && e.status === 'partial')
      .reduce((s, e) => s + Math.max(0, Number(e.amount || 0) - Number(e.paidAmount || 0)), 0);
  return { given, returned, spent, balance, committed, available: balance - committed };
}
