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
  lastPrices: {},
  isLoaded: false,
  isUpdatingPrices: true,
  expenses: { months: [] },
  brokerAccounts: [],
  deposits: []
};

export const session = { activeCategoryId: null, currentUser: null, chartShowAll: false };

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

  DEFAULT_CATEGORIES.forEach(defCat => {
    const exists = state.categories.find(c => getCategoryType(c) === defCat.type);
    if (!exists) {
      state.categories.push(JSON.parse(JSON.stringify(defCat)));
    }
  });
  normalizeCategories();

  if (!state.expenses) state.expenses = { months: [] };
  if (!state.expenses.months) state.expenses.months = [];
  if (!state.brokerAccounts) state.brokerAccounts = [];
  if (!state.deposits) state.deposits = [];
}
