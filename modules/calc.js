import { state } from './state.js';

export function isTickerAsset(type) {
  return type === 'stock' || type === 'cash' || type === 'deposit';
}

export function getAssetPriceRub(asset) {
  if (isTickerAsset(asset.type)) {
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
  const priceRub = getAssetPriceRub(asset);
  if (priceRub == null) return 0;
  return priceRub * (asset.quantity || 0);
}

export function getAssetChangePct(asset) {
  if (isTickerAsset(asset.type)) {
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
    const chg = getAssetChangePct(asset);
    if (chg != null) dailyChange += value * (chg / 100);
  });
  return { total, dailyChange };
}
