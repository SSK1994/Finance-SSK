import { state } from './state.js';
import { saveCloudData } from './firebase.js';
import { parseFormula, showModal, closeModal, escapeHtml } from './expenses-core.js';

const YEARS = [2021, 2022, 2023, 2024, 2025, 2026, 2027];

const MONTHS_GEN = ['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];

let editingDepositId = null;
let depositContext = { year: null, person: null };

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
  s = s.replace(/\s+/g, '');

  let mult = 1000;
  if (s.includes('млн')) mult = 1000000;
  else if (s.includes('тыс')) mult = 1000;
  else if (s.includes('руб') || s.includes('₽')) mult = 1;

  s = s.replace(/тыс\.?|руб\.?|₽|млн\.?/g, '');
  s = s.replace(',', '.');

  if (/^[0-9.]+$/.test(s)) {
    const v = parseFloat(s);
    if (!isFinite(v)) return null;
    if (mult === 1000 && v >= 10000) mult = 1;
    return v * mult;
  }
  const fv = parseFormula(s);
  if (fv === null) return null;
  if (mult === 1000 && fv >= 10000) mult = 1;
  return fv * mult;
}

// Отображение даты "12 июня"
function formatDateDisplay(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const day = parseInt(m[3], 10);
  const month = parseInt(m[2], 10) - 1;
  return `${day} ${MONTHS_GEN[month]}`;
}

// Показ в поле ввода "12.06" (без года)
function formatDateInput(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const day = parseInt(m[3], 10);
  const month = parseInt(m[2], 10);
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return `${dd}.${mm}`;
}

// Парсинг "12.06", "12,6", "12/06", "12-06" → ISO с годом года вклада
function parseDateInput(input, year) {
  if (!input) return '';
  const m = /^(\d{1,2})[.\/, -](\d{1,2})$/.exec(String(input).trim());
  if (!m) return '';
  const day = parseInt(m[1], 10);
  const month = parseInt(m[2], 10);
  if (month < 1 || month > 12) return '';
  if (day < 1 || day > 31) return '';
  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

function renderEntriesHtml(year, person) {
  const entries = getEntries(year, person).sort((a, b) => {
    const da = a.maturityDate || '9999-12-31';
    const db = b.maturityDate || '9999-12-31';
    return da.localeCompare(db);
  });

  if (!entries.length) return '<div class="deposit-empty">Нет вкладов</div>';

  return `<div class="deposit-entries">` + entries.map(e => {
    const bank = escapeHtml(e.bank || '');
    const amount = e.amount ? fmtDepositAmount(e.amount) : '';
    const dateStr = formatDateDisplay(e.maturityDate);
    const percent = fmtMoney(e.percent);
    const monthly = (!e.interestAtEnd && e.monthlyInterest) ? `(${fmtMoney(e.monthlyInterest)})` : '';

    let main = `<span class="deposit-entry-bank">${bank}</span>`;
    if (amount) main += ` <span class="deposit-entry-amount">${amount}</span>`;
    if (dateStr) main += ` <span class="deposit-entry-do">до</span> <span class="deposit-entry-date">${dateStr}</span>`;
    if (monthly) main += ` <span class="deposit-entry-monthly">${monthly}</span>`;

    return `<div class="deposit-entry" data-id="${e.id}" data-year="${year}" data-person="${person}">
      <div class="deposit-entry-main">${main}</div>
      <div class="deposit-entry-right">
        <span class="deposit-entry-percent">${percent}</span>
        <button class="btn-icon" onclick="event.stopPropagation(); deleteDepositEntry('${e.id}')">🗑️</button>
      </div>
    </div>`;
  }).join('') + `</div>`;
}

function renderRemainingHtml(year, person, sum) {
  if (year !== 2027) return '';
  const remain = 160000 - sum;
  const cls = remain < 0 ? ' negative' : '';
  return `<span class="deposit-remaining${cls}">Доступный остаток: ${fmtMoney(remain)}</span>`;
}

export function renderDepositsPage() {
  ensureDeposits();
  const container = document.getElementById('depositsContainer');
  if (!container) return;

  let html = `<div class="expenses-table-wrap"><table class="expenses-table deposits-table">
    <thead><tr>
      <th class="deposit-year-col">Год</th>
      <th>Сергей</th>
      <th>Оля</th>
      <th class="deposit-total-col">Итого за год</th>
    </tr></thead><tbody>`;

  YEARS.forEach(year => {
    const sSum = sumBy(year, 'sergey');
    const oSum = sumBy(year, 'olya');
    const yTotal = sSum + oSum;

    html += `<tr class="deposit-year-row" data-year="${year}">
      <td class="deposit-year-cell"><span class="year-toggle collapsed">▼</span> ${year}</td>
      <td class="deposit-sum-cell">${fmtMoneyEmpty(sSum)}</td>
      <td class="deposit-sum-cell">${fmtMoneyEmpty(oSum)}</td>
      <td class="deposit-sum-cell">${fmtMoneyEmpty(yTotal)}</td>
    </tr>`;

    html += `<tr class="deposit-details-row" data-year="${year}" style="display:none">
      <td></td>
      <td class="deposit-details-cell">
        ${renderEntriesHtml(year, 'sergey')}
        <div class="deposit-add-wrap">
          <button class="btn-plus" onclick="openDepositEntryModal(${year}, 'sergey')">+</button>
          ${renderRemainingHtml(year, 'sergey', sSum)}
        </div>
      </td>
      <td class="deposit-details-cell">
        ${renderEntriesHtml(year, 'olya')}
        <div class="deposit-add-wrap">
          <button class="btn-plus" onclick="openDepositEntryModal(${year}, 'olya')">+</button>
          ${renderRemainingHtml(year, 'olya', oSum)}
        </div>
      </td>
      <td></td>
    </tr>`;
  });

  const totalS = totalByPerson('sergey');
  const totalO = totalByPerson('olya');
  const totalAll = totalS + totalO;

  html += `<tr class="deposit-total-row">
    <td style="text-align:right; font-weight:600;">Итого</td>
    <td class="total-cell">${fmtMoney(totalS)}</td>
    <td class="total-cell">${fmtMoney(totalO)}</td>
    <td class="total-cell">${fmtMoney(totalAll)}</td>
  </tr>`;

  html += `<tr class="deposit-grand-total-row">
    <td colspan="3" style="text-align:right; font-weight:600;">Общая сумма</td>
    <td class="total-cell">${fmtMoney(totalAll)}</td>
  </tr>`;

  html += `</tbody></table></div>`;
  container.innerHTML = html;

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
}

function updateDepositMonthlyVisibility() {
  const cb = document.getElementById('depositInterestAtEndInput');
  const field = document.getElementById('depositMonthlyField');
  if (!cb || !field) return;
  field.classList.toggle('hidden', cb.checked);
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

export function saveDepositEntry() {
  if (!depositContext.year || !depositContext.person) return;

  const bank = document.getElementById('depositBankInput').value.trim();
  if (!bank) return alert('Введите банк');

  const amountRaw = document.getElementById('depositAmountInput').value;
  const amount = parseDepositAmount(amountRaw);
  const maturityRaw = document.getElementById('depositMaturityInput').value;
  const maturityDate = parseDateInput(maturityRaw, depositContext.year);
  const percentRaw = document.getElementById('depositPercentInput').value;
  const percent = parseFormula(percentRaw);
  const interestAtEnd = document.getElementById('depositInterestAtEndInput').checked;
  const monthlyRaw = document.getElementById('depositMonthlyInput').value;
  const monthlyInterest = interestAtEnd ? 0 : parseFormula(monthlyRaw);

  if (amount === null) return alert('Некорректная сумма вклада');
  if (maturityRaw && !maturityDate) return alert('Укажите дату в формате дд.мм (например, 12.06)');
  if (percent === null) return alert('Некорректная величина процентов');
  if (!interestAtEnd && monthlyInterest === null) return alert('Некорректные проценты в месяц');

  if (editingDepositId) {
    const entry = state.deposits.find(d => d.id === editingDepositId);
    if (entry) {
      entry.bank = bank;
      entry.amount = amount;
      entry.maturityDate = maturityDate;
      entry.percent = percent;
      entry.interestAtEnd = interestAtEnd;
      entry.monthlyInterest = monthlyInterest;
    }
  } else {
    state.deposits.push({
      id: 'dep_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      year: depositContext.year,
      person: depositContext.person,
      bank,
      amount,
      maturityDate,
      percent,
      interestAtEnd,
      monthlyInterest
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

function setupDepositModalListeners() {
  const cb = document.getElementById('depositInterestAtEndInput');
  if (cb && !cb._bound) {
    cb.addEventListener('change', updateDepositMonthlyVisibility);
    cb._bound = true;
  }
}

setupDepositModalListeners();

if (typeof window !== 'undefined') {
  Object.assign(window, {
    openDepositEntryModal,
    saveDepositEntry,
    deleteDepositEntry
  });
}
