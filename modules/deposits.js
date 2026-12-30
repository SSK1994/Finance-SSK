import { state } from './state.js';
import { saveCloudData } from './firebase.js';
import { parseFormula, showModal, closeModal, escapeHtml } from './expenses-core.js';
import { renderBrokerAccountsPage } from './broker-accounts.js';

const YEARS = [2021, 2022, 2023, 2024, 2025, 2026, 2027];
const TAX_YEARS = [2022, 2023, 2024, 2025, 2026, 2027];
const MONTHS_GEN = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];

let editingDepositId = null;
let depositContext = { year: null, person: null };
let editingTaxYear = null;

function ensureDeposits() {
  if (!state.deposits) state.deposits = [];
  state.deposits.forEach(d => {
    if (d.bank === undefined) d.bank = d.name || '';
    if (d.amount === undefined) d.amount = 0;
    if (d.maturityDate === undefined) d.maturityDate = '';
    if (d.percent === undefined) d.percent = 0;
    if (d.interestAtEnd === undefined) d.interestAtEnd = true;
    if (d.monthlyInterest === undefined) d.monthlyInterest = 0;
  });
  if (!state.depositTaxes) state.depositTaxes = {};
  TAX_YEARS.forEach(y => {
    const key = String(y);
    if (!state.depositTaxes[key]) {
      state.depositTaxes[key] = {
        sergey: { deduction: 0, tax: 0 },
        olya: { deduction: 0, tax: 0 }
      };
    }
  });
}

function getEntries(year, person) {
  return state.deposits.filter(d => d.year === year && d.person === person);
}

function sumBy(year, person) {
  return getEntries(year, person).reduce((s, d) => s + (Number(d.percent) || 0), 0);
}

function totalByPerson(person) {
  return state.deposits.filter(d => d.person === person).reduce((s, d) => s + (Number(d.percent) || 0), 0);
}

function getTax(year, person) {
  ensureDeposits();
  const key = String(year);
  if (!state.depositTaxes[key]) {
    state.depositTaxes[key] = {
      sergey: { deduction: 0, tax: 0 },
      olya: { deduction: 0, tax: 0 }
    };
  }
  return state.depositTaxes[key][person] || { deduction: 0, tax: 0 };
}

function fmtMoney(n) {
  if (n == null || isNaN(n)) return '';
  return n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₽';
}

function fmtMoneyEmpty(n) {
  if (!n) return '';
  return fmtMoney(n);
}

function fmtDepositAmount(n) {
  if (!n) return '';
  const th = n / 1000;
  const s = th.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
  return s + ' тыс. руб.';
}

function parseDepositAmount(input) {
  if (input == null) return 0;
  let s = String(input).trim().toLowerCase();
  if (s === '') return 0;
  if (s.startsWith('=')) s = s.slice(1);
  s = s.replace(/\s+/g, '');
  let mult = 1000;
  if (s.includes('млн')) mult = 1000000;
  else if (s.includes('тыс')) mult = 1000;
  s = s.replace(/млн|тыс|руб\.?/g, '');
  s = s.replace(',', '.');
  const v = parseFloat(s);
  return isNaN(v) ? 0 : v * mult;
}

function formatDateInput(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

function renderEntriesHtml(year, person) {
  const entries = getEntries(year, person);
  if (!entries.length) return '';
  let html = '';
  entries.forEach(entry => {
    html += `
      <div class="deposit-entry" data-id="${entry.id}" data-year="${year}" data-person="${person}">
        <span>${escapeHtml(entry.bank || '')} — ${fmtDepositAmount(entry.amount)}</span>
        <span>${entry.percent || 0}%</span>
        <button class="btn-icon deposit-delete" data-id="${entry.id}" title="Удалить">✕</button>
      </div>
    `;
  });
  return html;
}

function renderRemainingHtml(year, person, sum) {
  return '';
}

export function renderDepositsPage() {
  ensureDeposits();
  const container = document.getElementById('depositsContainer');
  if (!container) return;

  let html = '';

  // ==== Вклады по годам ====
  YEARS.forEach(year => {
    const sSum = sumBy(year, 'sergey');
    const oSum = sumBy(year, 'olya');
    const yTotal = sSum + oSum;
    html += `
      <div class="deposit-year-row" data-year="${year}">
        <span class="year-toggle">▼</span>
        <span>${year}</span>
        <span>${fmtMoneyEmpty(sSum)}</span>
        <span>${fmtMoneyEmpty(oSum)}</span>
        <span>${fmtMoneyEmpty(yTotal)}</span>
      </div>
      <div class="deposit-details-row" data-year="${year}" style="display:none">
        ${renderEntriesHtml(year, 'sergey')}
        <div>+ ${renderRemainingHtml(year, 'sergey', sSum)}</div>
        ${renderEntriesHtml(year, 'olya')}
        <div>+ ${renderRemainingHtml(year, 'olya', oSum)}</div>
      </div>
    `;
  });

  const totalS = totalByPerson('sergey');
  const totalO = totalByPerson('olya');
  const totalAll = totalS + totalO;
  html += `
    <div class="deposit-total-row">
      <span>Итого</span>
      <span>${fmtMoney(totalS)}</span>
      <span>${fmtMoney(totalO)}</span>
      <span>${fmtMoney(totalAll)}</span>
    </div>
    <div class="deposit-total-row">
      <span>Общая сумма</span>
      <span colspan="3">${fmtMoney(totalAll)}</span>
    </div>
  `;

  html += `<div class="section-title">Брокерские счета</div>`;

  // ==== Налоги и вычеты ====
  html += `<div class="section-title">Налоги и вычеты</div>`;
  html += `
    <table class="taxes-table">
      <colgroup>
        <col style="width: 70px;">
        <col style="width: auto;">
        <col style="width: auto;">
        <col style="width: auto;">
        <col style="width: auto;">
      </colgroup>
      <thead>
        <tr>
          <th rowspan="2">Год</th>
          <th colspan="2">Налоговые вычеты</th>
          <th colspan="2">Налог на доход</th>
        </tr>
        <tr>
          <th>Сергей</th>
          <th>Оля</th>
          <th>Сергей</th>
          <th>Оля</th>
        </tr>
      </thead>
      <tbody>
  `;

  let totDeductionS = 0, totDeductionO = 0, totTaxS = 0, totTaxO = 0;
  TAX_YEARS.forEach(year => {
    const s = getTax(year, 'sergey');
    const o = getTax(year, 'olya');
    totDeductionS += Number(s.deduction) || 0;
    totDeductionO += Number(o.deduction) || 0;
    totTaxS += Number(s.tax) || 0;
    totTaxO += Number(o.tax) || 0;
    html += `
      <tr class="tax-row" data-year="${year}">
        <td>${year}</td>
        <td>${fmtMoneyEmpty(s.deduction)}</td>
        <td>${fmtMoneyEmpty(o.deduction)}</td>
        <td>${fmtMoneyEmpty(s.tax)}</td>
        <td>${fmtMoneyEmpty(o.tax)}</td>
      </tr>
    `;
  });

  html += `
      </tbody>
      <tfoot>
        <tr class="tax-total-row">
          <td>Итого</td>
          <td colspan="2">${fmtMoney(totDeductionS + totDeductionO)}</td>
          <td colspan="2">${fmtMoney(totTaxS + totTaxO)}</td>
        </tr>
      </tfoot>
    </table>
  `;

  container.innerHTML = html;
  renderBrokerAccountsPage();

  // Обработчики для строк вкладов
  container.querySelectorAll('.deposit-year-row').forEach(row => {
    row.addEventListener('click', () => {
      const year = row.dataset.year;
      const toggle = row.querySelector('.year-toggle');
      const wasCollapsed = toggle.classList.contains('collapsed');
      container.querySelectorAll('.deposit-year-row .year-toggle').forEach(t => t.classList.add('collapsed'));
      container.querySelectorAll('.deposit-details-row').forEach(r => r.style.display = 'none');
      if (wasCollapsed) {
        toggle.classList.remove('collapsed');
        const details = container.querySelector(`.deposit-details-row[data-year="${year}"]`);
        if (details) details.style.display = '';
      }
    });
  });

  container.querySelectorAll('.deposit-entry').forEach(el => {
    el.addEventListener('click', (e) => {
      if (e.target.closest('.btn-icon')) return;
      const id = el.dataset.id;
      const year = parseInt(el.dataset.year);
      const person = el.dataset.person;
      openDepositEntryModal(year, person, id);
    });
  });

  // Обработчики для строк налогов
  container.querySelectorAll('.tax-row').forEach(row => {
    row.addEventListener('click', () => openTaxEntryModal(parseInt(row.dataset.year)));
  });
}

export function openDepositEntryModal(year, person, id = null) {
  ensureDeposits();
  depositContext = { year, person };
  editingDepositId = id;
  const modalTitle = document.getElementById('depositEntryModalTitle');
  if (id) {
    const entry = state.deposits.find(d => d.id === id);
    if (entry) {
      modalTitle.textContent = 'Редактировать вклад';
      document.getElementById('depositBankInput').value = entry.bank || '';
      document.getElementById('depositAmountInput').value = entry.amount ? fmtDepositAmount(entry.amount) : '';
      document.getElementById('depositMaturityInput').value = formatDateInput(entry.maturityDate);
      document.getElementById('depositPercentInput').value = entry.percent || '';
      document.getElementById('depositInterestAtEndInput').checked = entry.interestAtEnd !== false;
      document.getElementById('depositMonthlyInput').value = entry.monthlyInterest || '';
    }
  } else {
    modalTitle.textContent = `Новый вклад — ${person === 'sergey' ? 'Сергей' : 'Оля'}, ${year}`;
    document.getElementById('depositBankInput').value = '';
    document.getElementById('depositAmountInput').value = '';
    document.getElementById('depositMaturityInput').value = '';
    document.getElementById('depositPercentInput').value = '';
    document.getElementById('depositInterestAtEndInput').checked = true;
    document.getElementById('depositMonthlyInput').value = '';
  }
  updateDepositMonthlyVisibility();
  showModal('depositEntryModal');
}

export function updateDepositMonthlyVisibility() {
  const cb = document.getElementById('depositInterestAtEndInput');
  const field = document.getElementById('depositMonthlyField');
  if (!cb || !field) return;
  field.classList.toggle('hidden', cb.checked);
}

// ==== Налоги ====
export function openTaxEntryModal(year) {
  ensureDeposits();
  editingTaxYear = year;
  const s = getTax(year, 'sergey');
  const o = getTax(year, 'olya');
  document.getElementById('taxEntryModalTitle').textContent = `Налоги и вычеты — ${year}`;
  document.getElementById('taxDeductionSergeyInput').value = s.deduction || '';
  document.getElementById('taxDeductionOlyaInput').value = o.deduction || '';
  document.getElementById('taxTaxSergeyInput').value = s.tax || '';
  document.getElementById('taxTaxOlyaInput').value = o.tax || '';
  showModal('taxEntryModal');
}

export function saveTaxEntry() {
  if (!editingTaxYear) return;
  const year = String(editingTaxYear);
  if (!state.depositTaxes) state.depositTaxes = {};
  if (!state.depositTaxes[year]) {
    state.depositTaxes[year] = {
      sergey: { deduction: 0, tax: 0 },
      olya: { deduction: 0, tax: 0 }
    };
  }
  state.depositTaxes[year].sergey.deduction = parseFloat(document.getElementById('taxDeductionSergeyInput').value) || 0;
  state.depositTaxes[year].olya.deduction = parseFloat(document.getElementById('taxDeductionOlyaInput').value) || 0;
  state.depositTaxes[year].sergey.tax = parseFloat(document.getElementById('taxTaxSergeyInput').value) || 0;
  state.depositTaxes[year].olya.tax = parseFloat(document.getElementById('taxTaxOlyaInput').value) || 0;
  saveCloudData(true);
  closeModal('taxEntryModal');
  renderDepositsPage();
}
