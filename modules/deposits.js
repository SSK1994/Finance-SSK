import { state } from './state.js';
import { saveCloudData } from './firebase.js';
import { parseFormula, showModal, closeModal } from './expenses-core.js';

const YEARS = [2021, 2022, 2023, 2024, 2025, 2026, 2027];

let editingDepositId = null;
let depositContext = { year: null, person: null };

function ensureDeposits() {
  if (!state.deposits) state.deposits = [];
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

function fmtMoney(n) {
  if (n == null || isNaN(n)) return '';
  return n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₽';
}

function fmtMoneyEmpty(n) {
  if (!n) return '';
  return fmtMoney(n);
}

export function renderDepositsPage() {
  ensureDeposits();
  const container = document.getElementById('depositsContainer');
  if (!container) return;

  let html = `<div class="expenses-table-wrap"><table class="expenses-table deposits-table">
    <thead><tr><th>Год</th><th>Сергей</th><th>Оля</th></tr></thead><tbody>`;

  YEARS.forEach(year => {
    const sSum = sumBy(year, 'sergey');
    const oSum = sumBy(year, 'olya');
    html += `<tr class="deposit-year-row" data-year="${year}">
      <td class="deposit-year-cell"><span class="year-toggle collapsed">▼</span> ${year}</td>
      <td class="deposit-sum-cell">${fmtMoneyEmpty(sSum)}</td>
      <td class="deposit-sum-cell">${fmtMoneyEmpty(oSum)}</td>
    </tr>`;
    html += `<tr class="deposit-details-row" data-year="${year}" style="display:none">
      <td colspan="3">
        <div class="deposit-details-grid">
          <div class="deposit-person-col">
            <div class="deposit-person-header">Сергей <button class="btn-plus" onclick="openDepositEntryModal(${year}, 'sergey')">+</button></div>
            <div class="deposit-entries">${renderEntries(year, 'sergey')}</div>
          </div>
          <div class="deposit-person-col">
            <div class="deposit-person-header">Оля <button class="btn-plus" onclick="openDepositEntryModal(${year}, 'olya')">+</button></div>
            <div class="deposit-entries">${renderEntries(year, 'olya')}</div>
          </div>
        </div>
      </td>
    </tr>`;
  });

  const totalS = totalByPerson('sergey');
  const totalO = totalByPerson('olya');
  html += `<tr class="deposit-total-row">
    <td style="text-align:right; font-weight:600;">Итого</td>
    <td class="total-cell">${fmtMoney(totalS)}</td>
    <td class="total-cell">${fmtMoney(totalO)}</td>
  </tr>`;
  html += `<tr class="deposit-grand-total-row"><td style="text-align:right; font-weight:600;">Общая сумма</td><td colspan="2" class="total-cell">${fmtMoney(totalS + totalO)}</td></tr>`;

  html += `</tbody></table></div>`;
  container.innerHTML = html;

  container.querySelectorAll('.deposit-year-row').forEach(row => {
    row.addEventListener('click', () => {
      const year = row.dataset.year;
      const toggle = row.querySelector('.year-toggle');
      const collapsed = toggle.classList.toggle('collapsed');
      const details = container.querySelector(`.deposit-details-row[data-year="${year}"]`);
      if (details) details.style.display = collapsed ? 'none' : '';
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
}

function renderEntries(year, person) {
  const entries = getEntries(year, person);
  if (!entries.length) return '<div class="deposit-empty">Нет вкладов</div>';
  return entries.map(e => `
    <div class="deposit-entry" data-id="${e.id}" data-year="${year}" data-person="${person}">
      <span class="deposit-entry-name">${e.name}</span>
      <span class="deposit-entry-percent">${fmtMoney(e.percent)}</span>
      <button class="btn-icon" onclick="event.stopPropagation(); deleteDepositEntry('${e.id}')">🗑️</button>
    </div>
  `).join('');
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
      document.getElementById('depositNameInput').value = entry.name || '';
      document.getElementById('depositPercentInput').value = entry.percent || '';
    }
  } else {
    modalTitle.textContent = `Новый вклад — ${person === 'sergey' ? 'Сергей' : 'Оля'}, ${year}`;
    document.getElementById('depositNameInput').value = '';
    document.getElementById('depositPercentInput').value = '';
  }
  showModal('depositEntryModal');
}

export function saveDepositEntry() {
  if (!depositContext.year || !depositContext.person) return;
  const name = document.getElementById('depositNameInput').value.trim();
  const percentRaw = document.getElementById('depositPercentInput').value;
  if (!name) return alert('Введите название вклада');
  const percent = parseFormula(percentRaw);
  if (percent === null) return alert('Некорректный процент');

  if (editingDepositId) {
    const entry = state.deposits.find(d => d.id === editingDepositId);
    if (entry) {
      entry.name = name;
      entry.percent = percent;
    }
  } else {
    state.deposits.push({
      id: 'dep_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      year: depositContext.year,
      person: depositContext.person,
      name,
      percent
    });
  }

  saveCloudData(true);
  closeModal('depositEntryModal');
  editingDepositId = null;
  depositContext = { year: null, person: null };
  renderDepositsPage();
}

export function deleteDepositEntry(id) {
  if (!confirm('Удалить запись о вкладе?')) return;
  state.deposits = state.deposits.filter(d => d.id !== id);
  saveCloudData(true);
  renderDepositsPage();
}

if (typeof window !== 'undefined') {
  Object.assign(window, {
    openDepositEntryModal,
    saveDepositEntry,
    deleteDepositEntry
  });
}