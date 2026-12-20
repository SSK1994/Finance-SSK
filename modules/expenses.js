import { state } from './state.js';
import { saveCloudData } from './firebase.js';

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

// ==== Helpers ====
function ensureExpenses() {
  if (!state.expenses) state.expenses = { months: [] };
  if (!state.expenses.months) state.expenses.months = [];
}

function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function getMonth(id) {
  ensureExpenses();
  return state.expenses.months.find(m => m.id === id);
}

function ensureMonth(year, month) {
  ensureExpenses();
  const id = monthKey(year, month);
  let m = state.expenses.months.find(x => x.id === id);
  if (!m) {
    m = { id, year, month, banks: {} };
    state.expenses.months.push(m);
  }
  return m;
}

function aggregateMonth(month) {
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

// «Сумма» теперь без «Разовых»
function calcSum(agg) {
  return agg.groceries + agg.fastfood + agg.health + agg.home + agg.clothes +
         agg.transport + agg.utilities + agg.internet +
         agg.cashback + agg.cashback_taxi;
}

function calcLMT12(month) {
  ensureExpenses();
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = new Date(month.year, month.month - 1 - i, 1);
    const id = monthKey(d.getFullYear(), d.getMonth() + 1);
    const m = state.expenses.months.find(x => x.id === id);
    if (m) sum += calcSum(aggregateMonth(m));
  }
  return sum;
}

function fmt(n) {
  if (!n) return '';
  return Math.round(n).toLocaleString('ru-RU');
}

function showModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('active');
}

// Безопасный парсер формул: + - * / ( )
function parseFormula(input) {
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

// ==== Render table ====
export function renderExpensesPage() {
  ensureExpenses();
  const container = document.getElementById('expensesContainer');
  if (!container) return;
  container.innerHTML = '';

  if (state.expenses.months.length === 0) {
    container.innerHTML = '<div class="empty-state">Нет данных. Нажмите «Добавить новый месяц» чтобы начать.</div>';
    return;
  }

  const byYear = {};
  state.expenses.months.forEach(m => {
    if (!byYear[m.year]) byYear[m.year] = [];
    byYear[m.year].push(m);
  });
  const years = Object.keys(byYear).map(Number).sort((a, b) => b - a);

  let html = `
    <div class="expenses-table-wrap">
      <table class="expenses-table">
        <thead>
          <tr>
            <th>Период</th>
            <th>Супермаркеты</th>
            <th>Фастфуд</th>
            <th>Здоровье</th>
            <th>Для дома</th>
            <th>Одежда</th>
            <th>Транспорт</th>
            <th>Коммунальные</th>
            <th>Интернет</th>
            <th>Кешбэк</th>
            <th>Сумма</th>
            <th>LMT 12 мес.</th>
            <th>Разовые</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
  `;

  years.forEach(year => {
    html += `<tr class="year-row" data-year="${year}"><td colspan="14"><span class="year-toggle">▼</span> ${year}</td></tr>`;

    const yearMonths = byYear[year].sort((a, b) => b.month - a.month);
    yearMonths.forEach(m => {
      const agg = aggregateMonth(m);
      const sum = calcSum(agg);
      const lmt = calcLMT12(m);
      html += `
        <tr class="month-row" data-month-id="${m.id}" data-year="${year}">
          <td>${MONTH_NAMES[m.month - 1]} ${m.year}</td>
          <td>${fmt(agg.groceries)}</td>
          <td>${fmt(agg.fastfood)}</td>
          <td>${fmt(agg.health)}</td>
          <td>${fmt(agg.home)}</td>
          <td>${fmt(agg.clothes)}</td>
          <td>${fmt(agg.transport)}</td>
          <td>${fmt(agg.utilities)}</td>
          <td>${fmt(agg.internet)}</td>
          <td>${fmt(agg.cashback + agg.cashback_taxi)}</td>
          <td class="total-cell">${fmt(sum)}</td>
          <td>${fmt(lmt)}</td>
          <td>${fmt(agg.one_time)}</td>
          <td><button class="btn-icon" onclick="event.stopPropagation(); openBankPickerForMonth('${m.id}')" title="Добавить банк">+</button></td>
        </tr>
      `;
    });
  });

  html += '</tbody></table></div>';
  container.innerHTML = html;

  container.querySelectorAll('.year-row').forEach(row => {
    row.addEventListener('click', () => {
      const year = row.dataset.year;
      const toggle = row.querySelector('.year-toggle');
      const collapsed = toggle.classList.toggle('collapsed');
      container.querySelectorAll(`.month-row[data-year="${year}"]`).forEach(mr => {
        mr.style.display = collapsed ? 'none' : '';
      });
    });
  });

  container.querySelectorAll('.month-row').forEach(row => {
    row.addEventListener('click', () => openMonthDetail(row.dataset.monthId));
  });
}

// ==== Add month flow ====
export function openAddMonthModal() {
  const yearSel = document.getElementById('addMonthYear');
  const monthSel = document.getElementById('addMonthMonth');
  const now = new Date();
  const curYear = now.getFullYear();

  yearSel.innerHTML = '';
  for (let y = 2020; y <= curYear + 1; y++) {
    const opt = document.createElement('option');
    opt.value = y;
    opt.textContent = y;
    if (y === curYear) opt.selected = true;
    yearSel.appendChild(opt);
  }

  monthSel.innerHTML = '';
  MONTH_NAMES.forEach((name, i) => {
    const opt = document.createElement('option');
    opt.value = i + 1;
    opt.textContent = name;
    if (i === now.getMonth()) opt.selected = true;
    monthSel.appendChild(opt);
  });

  showModal('addMonthModal');
}

export function saveNewMonthFromModal() {
  const year = parseInt(document.getElementById('addMonthYear').value);
  const month = parseInt(document.getElementById('addMonthMonth').value);
  ensureMonth(year, month);
  saveCloudData(true);
  closeModal('addMonthModal');
  renderExpensesPage();
}

// ==== Month detail ====
let currentMonthId = null;

export function openMonthDetail(monthId) {
  const m = getMonth(monthId);
  if (!m) return;
  currentMonthId = monthId;

  document.getElementById('monthDetailTitle').textContent = `${MONTH_NAMES[m.month - 1]} ${m.year}`;

  const content = document.getElementById('monthDetailContent');
  const bankIds = Object.keys(m.banks || {});

  if (bankIds.length === 0) {
    content.innerHTML = '<div class="empty-state">Пока нет данных. Нажмите «Добавить банк».</div>';
  } else {
    let html = '';
    bankIds.forEach(bankId => {
      const bankData = m.banks[bankId];
      const bankName = BANKS.find(b => b.id === bankId)?.name || bankId;
      const bankSum = EXPENSE_CATEGORIES.reduce((s, c) => s + (Number(bankData[c.id]) || 0), 0);
      html += `
        <div class="bank-entry">
          <div class="bank-info" onclick="openBankForm('${monthId}', '${bankId}', true)">
            <span class="bank-name">${bankName}</span>
            <span class="bank-total">${fmt(bankSum)} ₽</span>
          </div>
          <button class="btn-icon delete-bank-btn" onclick="deleteBank('${monthId}', '${bankId}')" title="Удалить">🗑️</button>
        </div>
      `;
    });
    content.innerHTML = html;
  }

  showModal('monthDetailModal');
}

export function deleteCurrentMonth() {
  if (!currentMonthId) return;
  const m = getMonth(currentMonthId);
  if (!m) return;
  if (!confirm(`Удалить весь месяц ${MONTH_NAMES[m.month - 1]} ${m.year}?`)) return;

  state.expenses.months = state.expenses.months.filter(x => x.id !== currentMonthId);
  saveCloudData(true);
  closeModal('monthDetailModal');
  renderExpensesPage();
  currentMonthId = null;
}

export function deleteBank(monthId, bankId) {
  const m = getMonth(monthId);
  if (!m || !m.banks) return;
  const bankName = BANKS.find(b => b.id === bankId)?.name || bankId;
  if (!confirm(`Удалить данные банка "${bankName}"?`)) return;

  delete m.banks[bankId];
  saveCloudData(true);
  renderExpensesPage();
  openMonthDetail(monthId);
}

// ==== Bank picker ====
let pickerMonthId = null;
let pickerReturnToDetail = false;

export function openBankPickerForMonth(monthId, returnToDetail = false) {
  pickerMonthId = monthId;
  pickerReturnToDetail = returnToDetail;

  const content = document.getElementById('bankPickerContent');
  let html = '<div class="bank-grid">';
  BANKS.forEach(bank => {
    html += `<button class="bank-pick-btn" onclick="pickBankFromModal('${bank.id}')">${bank.name}</button>`;
  });
  html += '</div>';
  content.innerHTML = html;

  showModal('bankPickerModal');
}

export function openBankPickerForCurrentMonth() {
  if (!currentMonthId) return;
  openBankPickerForMonth(currentMonthId, true);
}

export function pickBankFromModal(bankId) {
  closeModal('bankPickerModal');
  if (!pickerMonthId) return;
  openBankForm(pickerMonthId, bankId, pickerReturnToDetail);
}

// ==== Bank form ====
let editingMonthId = null;
let editingBankId = null;
let bankReturnToDetail = false;

export function openBankForm(monthId, bankId, returnToDetail = false) {
  const m = getMonth(monthId);
  if (!m) return;

  editingMonthId = monthId;
  editingBankId = bankId;
  bankReturnToDetail = returnToDetail;

  const bankData = m.banks?.[bankId] || {};
  const bankName = BANKS.find(b => b.id === bankId)?.name || bankId;
  const monthTitle = `${MONTH_NAMES[m.month - 1]} ${m.year}`;

  document.getElementById('bankFormTitle').textContent = `${bankName} — ${monthTitle}`;

  let html = '';
  EXPENSE_CATEGORIES.forEach(cat => {
    const val = bankData[cat.id];
    const displayVal = (val === undefined || val === null || val === 0 || val === '') ? '' : val;
    html += `
      <label>${cat.name}</label>
      <input type="text" inputmode="decimal" data-cat="${cat.id}" value="${displayVal}" placeholder="0">
    `;
    if (cat.hasComment) {
      html += `
        <label>Комментарий к разовым</label>
        <input type="text" data-comment="one_time" value="${bankData.one_time_comment || ''}" placeholder="Например: Ремонт машины">
      `;
    }
  });

  document.getElementById('bankFormContent').innerHTML = html;
  showModal('bankFormModal');
}

export function saveBankForm() {
  if (!editingMonthId || !editingBankId) return;

  const m = getMonth(editingMonthId);
  if (!m) return;

  const form = document.getElementById('bankFormContent');
  const data = {};
  let hasError = false;

  form.querySelectorAll('input[data-cat]').forEach(inp => {
    const catId = inp.dataset.cat;
    const raw = inp.value;
    const val = parseFormula(raw);
    if (val === null) {
      const catName = EXPENSE_CATEGORIES.find(c => c.id === catId)?.name || catId;
      alert(`Некорректная формула в категории "${catName}": ${raw}`);
      hasError = true;
      return;
    }
    data[catId] = val;
  });

  if (hasError) return;

  form.querySelectorAll('input[data-comment]').forEach(inp => {
    data[inp.dataset.comment + '_comment'] = inp.value;
  });

  if (!m.banks) m.banks = {};
  m.banks[editingBankId] = data;

  saveCloudData(true);
  closeModal('bankFormModal');
  renderExpensesPage();

  const returnMonthId = editingMonthId;
  const returnToDetail = bankReturnToDetail;
  editingMonthId = null;
  editingBankId = null;
  bankReturnToDetail = false;

  if (returnToDetail) {
    openMonthDetail(returnMonthId);
  } else {
    closeModal('monthDetailModal');
  }
}

// Закрытие модальных окон по клику на тёмный фон
document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.classList.remove('active');
  });
});

// ==== Экспорт в window ====
if (typeof window !== 'undefined') {
  Object.assign(window, {
    openAddMonthModal,
    saveNewMonthFromModal,
    openMonthDetail,
    openBankForm,
    saveBankForm,
    deleteCurrentMonth,
    deleteBank,
    openBankPickerForMonth,
    openBankPickerForCurrentMonth,
    pickBankFromModal,
    closeModal
  });
}
