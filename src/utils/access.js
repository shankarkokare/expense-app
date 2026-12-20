// Investments (share market + gold): the admin, or anyone the admin has switched on in Users
export const canInvest = (p) => !!p && (p.role === 'admin' || p.investAccess === true);
