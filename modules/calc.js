import { state } from './state.js';

export function getAssetPriceRub(asset) {
  if (asset.type === 'deposit') return null;
  if (asset.type === 'stock' || asset.type === 'cash') {
    if (asset.ticker === '1') return 1;
    const p = state.lastPrices[asset.id];
    return p?.price ?? null;
  }
  if (asset.type === 'bond' || asset.type === 'linker' || asset.type === 'currency_bond') {
    return state.lastPrices[asset.id]?.fullPriceRub ?? null;
  }
  if (asset.type === 'currency') {
    return state.rates[asset.currency] ?? null;
  }
  return null;
}

export function getAssetValue(asset) {
  if (asset.type === 'deposit') return asset.amount || 0;
  const priceRub = getAssetPriceRub(asset);
  if (priceRub == null) return 0;
  return priceRub * asset.quantity;
}

export function getAssetChangePct(asset) {
  if (asset.type === 'deposit') return null;
  if (asset.type === 'stock' || asset.type === 'cash') {
    if (asset.ticker === '1') return 0;
    return state.lastPrices[asset.id]?.changePct ?? null;
  }
  if (asset.type === 'currency') {
    const prev = state.prevRates?.[asset.currency];
    const cur = state.rates?.[asset.currency];
    if (prev && cur && prev > 0) return (cur - prev) / prev * 100;
    return null;
  }
  return state.lastPrices[asset.id]?.changePct ?? null;
}

export function calculateTotals() {
  let total = 0, dailyChange = 0;
  state.assets.forEach(asset => {
    const value = getAssetValue(asset);
    total += value;
    if (asset.type !== 'deposit') {
      const chg = getAssetChangePct(asset);
      if (chg != null) dailyChange += value * (chg / 100);
    }
  });
  return { total, dailyChange };
}