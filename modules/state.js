export const STORAGE_BACKUP_KEY = 'finance_state_backup';

export const DEFAULT_CATEGORIES = [
  { id: 'cat_stocks', name: 'Акции', type: 'stock' },
  { id: 'cat_bonds', name: 'Облигации', type: 'bond' },
  { id: 'cat_currency', name: 'Валюта', type: 'currency_bond' },
  { id: 'cat_linkers', name: 'Линкеры', type: 'linker' },
  { id: 'cat_deposits', name: 'Вклады', type: 'deposit' },
  { id: 'cat_cash', name: 'Кэш', type: 'cash' }
];

export const state = {
  categories: [],
  assets: [],
  rates: { USD: null, CNY: null },
  prevRates: { USD: null, CNY: null },
  lastPrices: {}
};

export const session = { activeCategoryId: null, currentUser: null };

export function uid() {
  return 'id_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
}

export function guessType(name) {
  const n = (name || '').toLowerCase();
  if (n.includes('вклад') || n.includes('депозит')) return 'deposit';
  if (n.includes('кэш') || n.includes('нал')) return 'cash';
  if (n.includes('линкер')) return 'linker';
  if (n.includes('валют')) return 'currency_bond';
  if (n.includes('облиг') || n.includes('bond')) return 'bond';
  return 'stock';
}

export function getCategoryType(cat) {
  if (!cat) return 'stock';
  return cat.type || guessType(cat.name);
}

export function normalizeCategories() {
  state.categories.forEach(cat => {
    if (!cat.type) cat.type = guessType(cat.name);
  });
}

export function ensureInitialCategories() {
  if (!state.categories) state.categories = [];
  if (!state.assets) state.assets = [];

  // Проверяем, что каждый дефолтный тип присутствует в категориях
  DEFAULT_CATEGORIES.forEach(defCat => {
    const exists = state.categories.find(c => getCategoryType(c) === defCat.type);
    if (!exists) {
      state.categories.push(JSON.parse(JSON.stringify(defCat)));
    }
  });
  
  normalizeCategories();
}

export function saveLocalBackup() {
  try { localStorage.setItem(STORAGE_BACKUP_KEY, JSON.stringify(state)); } catch (e) {}
}

export function loadLocalBackup() {
  try {
    const raw = localStorage.getItem(STORAGE_BACKUP_KEY);
    if (!raw) return false;
    const cached = JSON.parse(raw);
    state.categories = cached.categories || [];
    state.assets = cached.assets || [];
    state.rates = cached.rates || { USD: null, CNY: null };
    state.prevRates = cached.prevRates || { USD: null, CNY: null };
    state.lastPrices = cached.lastPrices || {};
    return true;
  } catch (e) {
    console.warn('localStorage load:', e);
    return false;
  }
}

export function clearLocalBackup() {
  try { localStorage.removeItem(STORAGE_BACKUP_KEY); } catch (e) {}
}
