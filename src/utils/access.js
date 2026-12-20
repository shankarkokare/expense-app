// Investments (share market + gold): the admin, or anyone the admin has switched on in Users
export const canInvest = (p) => !!p && (p.role === 'admin' || p.investAccess === true);
// Bank loans (gold / home / personal…): the admin, or anyone the admin has switched on in Users
export const canLoans = (p) => !!p && (p.role === 'admin' || p.loanAccess === true);
