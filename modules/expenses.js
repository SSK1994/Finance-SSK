// expenses.js — таблица расходов и модальные окна

import { state } from './state.js';
import { saveCloudData } from './firebase.js';
import {
  BANKS,
  ACCOUNTS,
  EXPENSE_CATEGORIES,
  MONTH_NAMES,
  ensureExpenses,
  getMonth,
  ensureMonth,
  ensureAllMonths,
  aggregateMonth,
  calcCapital,
  calcSum,
  calcLMT12,
  fmt,
  escapeHtml,
  showModal,
  closeModal,
  parseFormula
} from './expenses-core.js';
import { renderExpensesChart } from './expenses-charts.js';

// ==== Render table ====
export function renderExpensesPage() {
  ensureExpenses();
  const addedMonths = ensureAllMonths();
  if (addedMonths && state.isLoaded) saveCloudData(true);

  const container = document.getElementById('expensesContainer');
  if (!container) return;
  container.innerHTML = '';

  const byYear = {};
  state.expenses.months.forEach(m => {
    if (!byYear[m.year]) byYear[m.year] = [];
    byYear[m.year].push(m);
  });
  const years = Object.keys(byYear).map(Number).sort((a, b) => a - b);

  let html = `
    <div class="expenses-table-wrap">
      <table class="expenses-table">
        <tbody>
  `;

  years.forEach(year => {
    html += `<tr class="year-row" data-year="${year}"><td colspan="15"><span class="year-toggle collapsed">▼</span> ${year}</td></tr>`;

    html += `
      <tr class="category-header-row" data-year="${year}" style="display:none">
        <th style="text-align:left">Период</th>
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
        <th>Капитал</th>
      </tr>
    `;

    const yearMonths = byYear[year].sort((a, b) => a.month - b.month);
    yearMonths.forEach(m => {
      const agg = aggregateMonth(m);
      const sum = calcSum(agg);
      const lmt = calcLMT12(m);
      const cap = calcCapital(m);

      const comments = [];
      Object.values(m.banks || {}).forEach(bankData => {
        const txt = (bankData.one_time_comment || '').trim();
        if (txt) comments.push(txt);
      });
      const commentText = comments.join('\n');
      const hasComment = comments.length > 0;
      const commentAttr = hasComment ? `data-comment="${escapeHtml(commentText)}"` : '';
      const commentClick = `onclick="event.stopPropagation(); showCommentTooltipForCell(this)"`;
      const oneTimeStyle = hasComment ? 'cursor:pointer; text-decoration: underline dotted;' : '';

      html += `
        <tr class="month-row" data-month-id="${m.id}" data-year="${year}" style="display:none">
          <td>${MONTH_NAMES[m.month - 1]}</td>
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
          <td class="one-time-cell" ${commentAttr} ${commentClick} style="${oneTimeStyle}">${fmt(agg.one_time)}</td>
          <td class="capital-cell">${fmt(cap)}</td>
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
      const wasCollapsed = toggle.classList.contains('collapsed');

      container.querySelectorAll('.year-row').forEach(yr => {
        yr.querySelector('.year-toggle').classList.add('collapsed');
        const yrYear = yr.dataset.year;
        container.querySelectorAll(`.month-row[data-year="${yrYear}"], .category-header-row[data-year="${yrYear}"]`).forEach(tr => {
          tr.style.display = 'none';
        });
      });

      if (wasCollapsed) {
        toggle.classList.remove('collapsed');
        container.querySelectorAll(`.month-row[data-year="${year}"], .category-header-row[data-year="${year}"]`).forEach(tr => {
          tr.style.display = '';
        });
      }
    });
  });

  container.querySelectorAll('.month-row').forEach(row => {
    row.addEventListener('click', () => openMonthDetail(row.dataset.monthId));
  });

  renderExpensesChart();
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
  const capitalTotal = calcCapital(m);

  let html = '';

  // Строка «Капитал»
  html += `
    <div class="bank-entry capital-entry">
      <div class="bank-info" onclick="openAccountsFormForCurrentMonth()">
        <span class="bank-name">💰 Капитал (счета)</span>
        <span class="bank-total">${capitalTotal ? fmt(capitalTotal) + ' ₽' : '0 ₽'}</span>
      </div>
      ${capitalTotal ? `<button class="btn-icon delete-bank-btn" onclick="deleteCapital('${monthId}')" title="Очистить капитал">🗑️</button>` : ''}
    </div>
  `;

  if (bankIds.length === 0) {
    html += '<div class="empty-state" style="padding: 12px 0;">Траты не внесены</div>';
  } else {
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
  }

  content.innerHTML = html;
  showModal('monthDetailModal');
}

export function deleteCapital(monthId) {
  const m = getMonth(monthId);
  if (!m) return;
  if (!confirm('Очистить капитал за этот месяц?')) return;
  m.accounts = {};
  saveCloudData(true);
  renderExpensesPage();
  openMonthDetail(monthId);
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

// ==== Accounts form ====
export function openAccountsFormForCurrentMonth() {
  if (!currentMonthId) return;
  const m = getMonth(currentMonthId);
  if (!m) return;

  const accountsData = m.accounts || {};

  let html = '';
  ACCOUNTS.forEach(acc => {
    const val = accountsData[acc.id];
    const displayVal = (val === undefined || val === null || val === 0 || val === '') ? '' : val;
    html += `
      <label>${acc.name}</label>
      <input type="text" inputmode="decimal" data-account="${acc.id}" value="${displayVal}" placeholder="0">
    `;
  });

  document.getElementById('accountsModalTitle').textContent = `Активы на счетах — ${MONTH_NAMES[m.month - 1]} ${m.year}`;
  document.getElementById('accountsModalContent').innerHTML = html;
  showModal('accountsModal');
}

export function saveAccountsForm() {
  if (!currentMonthId) return;
  const m = getMonth(currentMonthId);
  if (!m) return;

  const content = document.getElementById('accountsModalContent');
  const accounts = {};
  let hasError = false;

  content.querySelectorAll('input[data-account]').forEach(inp => {
    const accId = inp.dataset.account;
    const raw = inp.value;
    const val = parseFormula(raw);
    if (val === null) {
      const accName = ACCOUNTS.find(a => a.id === accId)?.name || accId;
      alert(`Некорректная сумма в поле "${accName}": ${raw}`);
      hasError = true;
      return;
    }
    if (val !== 0) accounts[accId] = val;
  });

  if (hasError) return;

  m.accounts = accounts;
  saveCloudData(true);
  closeModal('accountsModal');
  renderExpensesPage();
  openMonthDetail(currentMonthId);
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
        <input type="text" data-comment="one_time" value="${escapeHtml(bankData.one_time_comment || '')}" placeholder="Например: Ремонт машины">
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

// ==== Экспорт в window (то, что вызывается из inline onclick) ====
if (typeof window !== 'undefined') {
  Object.assign(window, {
    openMonthDetail,
    openBankForm,
    saveBankForm,
    deleteCapital,
    deleteBank,
    openBankPickerForMonth,
    openBankPickerForCurrentMonth,
    pickBankFromModal,
    openAccountsFormForCurrentMonth,
    saveAccountsForm
  });
}