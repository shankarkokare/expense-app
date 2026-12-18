const r2 = (x) => Math.round(x * 100) / 100;

// Holdings by share (bought − sold) with the latest price from the internet
export function holdingsOf(entries, shares) {
  const map = {};
  entries
    .filter((e) => e.shareId && (e.direction === 'out' || e.direction === 'in'))
    .forEach((e) => {
      const h = (map[e.shareId] = map[e.shareId] || { id: e.shareId, name: e.shareName, symbol: '', boughtQty: 0, boughtAmt: 0, soldQty: 0, soldAmt: 0 });
      const q = Number(e.qty || 0);
      if (e.direction === 'out') {
        h.boughtQty += q;
        h.boughtAmt += Number(e.amount || 0);
      } else {
        h.soldQty += q;
        h.soldAmt += Number(e.amount || 0);
      }
    });
  return Object.values(map)
    .map((h) => {
      const m = shares.find((x) => x.id === h.id);
      const qty = r2(h.boughtQty - h.soldQty);
      const avg = h.boughtQty ? h.boughtAmt / h.boughtQty : 0;
      return { ...h, name: m ? m.name : h.name, symbol: (m && m.symbol) || '', qty, avg: r2(avg), cost: r2(avg * qty) };
    })
    .sort((a, b) => b.cost - a.cost);
}

