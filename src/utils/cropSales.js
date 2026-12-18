// Harvest & sales summary for a crop
const r2 = (x) => Math.round(x * 100) / 100;

export const HARVEST_UNITS = ['Quintal', 'Kg', 'Tonne', 'Bags', 'Nos'];

// Crop life: active (growing) → sell_awaiting (harvested, waiting to be sold) → sold.
// Crops harvested before this stage existed are saved as 'harvested'; they count as
// sell_awaiting until fully sold.
export const HARVESTED_STATUSES = ['harvested', 'sell_awaiting', 'sold'];

export function cropStage(c) {
  if (c.status === 'harvested') return saleSummary(c).status === 'sold' ? 'sold' : 'sell_awaiting';
  return c.status;
}
export const isSellAwaiting = (c) => cropStage(c) === 'sell_awaiting';

export function saleSummary(crop) {
  const sales = crop.sales || [];
  const harvestQty = Number(crop.harvestQty || 0);
  const soldQty = r2(sales.reduce((t, s) => t + Number(s.qty || 0), 0));
  const revenue = r2(sales.reduce((t, s) => t + Number(s.amount || 0), 0));
  const remaining = harvestQty ? r2(Math.max(0, harvestQty - soldQty)) : 0;
  let status = 'none';
  if (HARVESTED_STATUSES.includes(crop.status)) {
    if (crop.status === 'sold') status = 'sold';
    else if (!sales.length) status = 'unsold';
    else if ((harvestQty && remaining > 0) || crop.status === 'sell_awaiting') status = 'partial';
    else status = 'sold';
  }
  return { harvestQty, unit: crop.harvestUnit || '', soldQty, remaining, revenue, status, sales };
}

// Profit / loss given the crop's total expense
export function profitSummary(crop, expense) {
  const s = saleSummary(crop);
  const profit = r2(s.revenue - expense);
  return {
    ...s,
    expense: r2(expense),
    profit,
    costPerUnit: s.harvestQty ? r2(expense / s.harvestQty) : null,
    pricePerUnit: s.soldQty ? r2(s.revenue / s.soldQty) : null,
    perAcre: crop.area ? r2(profit / Number(crop.area)) : null,
  };
}

// Final sale amount: the amount typed, otherwise quantity × rate
export function saleAmount({ qty, rate, amount }) {
  if (Number(amount) > 0) return r2(Number(amount));
  const q = Number(qty);
  const r = Number(rate);
  return q > 0 && r > 0 ? r2(q * r) : 0;
}

// Status after a sale is added: sold when the seller says so or nothing is left in stock
export function statusAfterSale(crop, sale) {
  if (sale.final) return 'sold';
  const harvestQty = Number(crop.harvestQty || 0);
  if (!harvestQty) return 'sell_awaiting';
  const soldQty = (crop.sales || []).reduce((t, s) => t + Number(s.qty || 0), 0) + Number(sale.qty || 0);
  return harvestQty - soldQty <= 1e-9 ? 'sold' : 'sell_awaiting';
}
