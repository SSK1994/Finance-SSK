// expenses-core.js — общие данные, расчёты и утилиты для раздела «Траты»

import { state } from './state.js';

export const BANKS = [
  { id: 'sber', name: 'Сбер' },
  { id: 'vtb', name: 'ВТБ' },
  { id: 'alfa', name: 'Альфа' },
  { id: 'tbank', name: 'Т-банк' },
  { id: 'sber_olya', name: 'Сбер Оля' },
  { id: 'vtb_olya', name: 'ВТБ Оля' },
  { id: 'tbank_olya', name: 'Т-банк Оля' },
  { id: 'ozon', name: 'Ozon' },
  { id: 'ozon_olya', name: 'Ozon Оля' },
  { id: 'wb', name: 'WB' },
  { id: 'cash', name: 'Наличные' }
];

export const ACCOUNTS = [
  { id: 'acc_vtb_broker', name: 'ВТБ брокерский' },
  { id: 'acc_sber_iis', name: 'Сбер ИИС' },
  { id: 'acc_vtb_iis_olya', name: 'ВТБ ИИС Оля' },
  { id: 'acc_sber_broker_olya', name: 'Сбер брокерский Оля' },
  { id: 'acc_sber', name: 'Сбер' },
  { id: 'acc_vtb', name: 'ВТБ' },
  { id: 'acc_tbank', name: 'Т-банк' },
  { id: 'acc_alfa', name: 'Альфа-банк' },
  { id: 'acc_sber_olya', name: 'Сбер Оля' },
  { id: 'acc_vtb_olya', name: 'ВТБ Оля' },
  { id: 'acc_tbank_olya', name: 'Т-банк Оля' },
  { id: 'acc_cash', name: 'Наличные' }
];

export const EXPENSE_CATEGORIES = [
  { id: 'groceries', name: 'Супермаркеты' },
  { id: 'fastfood', name: 'Фастфуд' },
  { id: 'health', name: 'Здоровье' },
  { id: 'home', name: 'Для дома' },
  { id: 'clothes', name: 'Одежда' },
  { id: 'transport', name: 'Транспорт' },
  { id: 'utilities', name: 'Коммунальные' },
  { id: 'internet', name: 'Интернет' },
  { id: 'cashback', name: 'Кешбэк' },
  { id: 'cashback_taxi', name: 'Кэшбэк такси' },
  { id: 'one_time', name: 'Разовые', hasComment: true }
];

export const MONTH_NAMES = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

export const MONTH_SHORT = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];

// ==== Helpers ====
export function ensureExpenses() {
  if (!state.expenses) state.expenses = { months: [] };
  if (!state.expenses.months) state.expenses.months = [];
}

export function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

export function getMonth(id) {
  ensureExpenses();
  return state.expenses.months.find(m => m.id === id);
}

export function ensureMonth(year, month) {
  ensureExpenses();
  const id = monthKey(year, month);
  let m = state.expenses.months.find(x => x.id === id);
  if (!m) {
    m = { id, year, month, banks: {}, accounts: {} };
    state.expenses.months.push(m);
  }
  if (!m.accounts) m.accounts = {};
  return m;
}

export function ensureAllMonths() {
  ensureExpenses();
  let changed = false;

  // Удаляем 2021 год
  const beforeLen = state.expenses.months.length;
  state.expenses.months = state.expenses.months.filter(m => m.year !== 2021);
  if (state.expenses.months.length !== beforeLen) changed = true;

  for (let y = 2022; y <= 2027; y++) {
    for (let m = 1; m <= 12; m++) {
      const id = monthKey(y, m);
      let existing = state.expenses.months.find(x => x.id === id);
      if (!existing) {
        state.expenses.months.push({ id, year: y, month: m, banks: {}, accounts: {} });
        changed = true;
      } else if (!existing.accounts) {
        existing.accounts = {};
        changed = true;
      }
    }
  }
  return changed;
}

export function aggregateMonth(month) {
  const result = {
    groceries: 0, fastfood: 0, health: 0, home: 0, clothes: 0,
    transport: 0, utilities: 0, internet: 0,
    cashback: 0, cashback_taxi: 0, one_time: 0
  };
  if (month.banks) {
    Object.values(month.banks).forEach(bank => {
      Object.keys(result).forEach(cat => {
        result[cat] += Number(bank[cat]) || 0;
      });
    });
  }
  return result;
}

export function calcCapital(month) {
  if (!month || !month.accounts) return 0;
  return Object.values(month.accounts).reduce((s, v) => s + (Number(v) || 0), 0);
}

export function calcSum(agg) {
  return agg.groceries + agg.fastfood + agg.health + agg.home + agg.clothes +
         agg.transport + agg.utilities + agg.internet -
         (agg.cashback + agg.cashback_taxi);
}

export function calcLMT12(month) {
  ensureExpenses();

  for (let i = 1; i <= 11; i++) {
    const d = new Date(month.year, month.month - 1 - i, 1);
    const id = monthKey(d.getFullYear(), d.getMonth() + 1);
    const m = state.expenses.months.find(x => x.id === id);
    if (!m) return null;
    if (calcSum(aggregateMonth(m)) === 0) return null;
  }

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = new Date(month.year, month.month - 1 - i, 1);
    const id = monthKey(d.getFullYear(), d.getMonth() + 1);
    const m = state.expenses.months.find(x => x.id === id);
    if (m) sum += calcSum(aggregateMonth(m));
  }
  return sum / 12;
}

export function fmt(n) {
  if (!n) return '';
  return Math.round(n).toLocaleString('ru-RU');
}
export function fmtAxis(n) {
  return Math.round(Number(n) || 0).toLocaleString('ru-RU') + ' ₽';
}
export function fmtNum(n) {
  return Math.round(Number(n) || 0).toLocaleString('ru-RU');
}
export function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

export function showModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}
export function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('active');
}

// ==== Глобальный тултип ====
function getTooltip() {
  let t = document.getElementById('globalChartTooltip');
  if (!t) {
    t = document.createElement('div');
    t.id = 'globalChartTooltip';
    t.style.cssText = 'position:fixed; background:#2a3a6a; color:#fff; padding:8px 14px; border-radius:8px; font-size:13px; font-weight:600; pointer-events:none; display:none; z-index:9999; white-space:pre-line; max-width:320px; box-shadow:0 2px 10px rgba(0,0,0,0.5); line-height:1.5;';
    document.body.appendChild(t);
  }
  return t;
}

export function showTooltipAt(text, clientX, clientY) {
  const t = getTooltip();
  t.textContent = text;
  t.style.display = 'block';
  const tw = t.offsetWidth;
  const th = t.offsetHeight;
  let left = clientX - tw / 2;
  let top = clientY - th - 8;
  if (left < 8) left = 8;
  if (left + tw > window.innerWidth - 8) left = window.innerWidth - tw - 8;
  if (top < 8) top = clientY + 12;
  if (top + th > window.innerHeight - 8) top = clientY - th - 8;
  t.style.left = left + 'px';
  t.style.top = top + 'px';
}

export function hideTooltip() {
  const t = document.getElementById('globalChartTooltip');
  if (t) t.style.display = 'none';
}

document.addEventListener('click', (e) => {
  const isChartClick = e.target.closest('#expensesChartContainer') && e.target.closest('[data-chart-value]');
  const isCommentClick = e.target.closest('.one-time-cell') && e.target.closest('.one-time-cell').dataset.comment;
  if (!isChartClick && !isCommentClick) {
    hideTooltip();
  }
});

export function showCommentTooltipForCell(cell) {
  const text = cell.dataset.comment;
  if (!text) {
    hideTooltip();
    return;
  }
  const rect = cell.getBoundingClientRect();
  showTooltipAt(text, rect.left + rect.width / 2, rect.bottom + 8);
}

// ==== Формулы ====
export function parseFormula(input) {
  if (input == null) return 0;
  let s = String(input).trim();
  if (s === '') return 0;
  s = s.replace(/,/g, '.').replace(/\s+/g, '');
  if (!/^[0-9+\-*/().]+$/.test(s)) return null;
  let pos = 0;

  function parseExpression() {
    let value = parseTerm();
    if (value === null) return null;
    while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
      const op = s[pos++];
      const rhs = parseTerm();
      if (rhs === null) return null;
      value = op === '+' ? value + rhs : value - rhs;
    }
    return value;
  }
  function parseTerm() {
    let value = parseFactor();
    if (value === null) return null;
    while (pos < s.length && (s[pos] === '*' || s[pos] === '/')) {
      const op = s[pos++];
      const rhs = parseFactor();
      if (rhs === null) return null;
      if (op === '*') value *= rhs;
      else {
        if (rhs === 0) return null;
        value /= rhs;
      }
    }
    return value;
  }
  function parseFactor() {
    if (s[pos] === '+') { pos++; return parseFactor(); }
    if (s[pos] === '-') { pos++; const v = parseFactor(); return v === null ? null : -v; }
    if (s[pos] === '(') {
      pos++;
      const v = parseExpression();
      if (v === null) return null;
      if (s[pos] !== ')') return null;
      pos++;
      return v;
    }
    let start = pos;
    while (pos < s.length && /[0-9.]/.test(s[pos])) pos++;
    if (start === pos) return null;
    const num = parseFloat(s.slice(start, pos));
    return isFinite(num) ? num : null;
  }
  const result = parseExpression();
  if (result === null || pos !== s.length) return null;
  return result;
}

if (typeof window !== 'undefined') {
  Object.assign(window, {
    closeModal,
    showCommentTooltipForCell
  });
}
