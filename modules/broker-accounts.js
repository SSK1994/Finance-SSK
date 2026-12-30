import { state } from './state.js';
import { saveCloudData } from './firebase.js';
import { parseFormula, showModal, closeModal } from './expenses-core.js';

const DEFAULT_ACCOUNTS = [
  { id: 'iis_sber', name: 'ИИС Сбер' },
  { id: 'iis_vtb', name: 'ИИС ВТБ' },
  { id: 'sber', name: 'Сбер' },
  { id: 'sber_olya', name: 'Сбер Оля' },
  { id: 'vtb', name: 'ВТБ' },
  { id: 'vtb_olya', name: 'ВТБ Оля' }
];

function ensureBrokerAccounts() {
  if (!state.brokerAccounts) state.brokerAccounts = [];
  const ids = new Set(state.brokerAccounts.map(a => a.id));
  DEFAULT_ACCOUNTS.forEach(def => {
    if (!ids.has(def.id)) {
      state.brokerAccounts.push({
        id: def.id,
        name: def.name,
        deposits: 0,
        withdrawals: 0,
        adjustment: 0,
        date: ''
      });
    }
  });
}

function calcInvested(acc) {
  return (Number(acc.deposits) || 0) - (Number(acc.withdrawals) || 0);
}

function fmtMoney(n) {
  if (n == null || isNaN(n)) return '';
  return n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₽';
}

function fmtMoneyEmpty(n) {
  if (!n) return '';
  return fmtMoney(n);
}

let editingBrokerAccountId = null;

export function renderBrokerAccountsPage() {
  ensureBrokerAccounts();
  const container = document.getElementById('brokerAccountsContainer');
  if (!container) return;

  const sorted = [...state.brokerAccounts].sort((a, b) => calcInvested(b) - calcInvested(a));
  const totalInvested = sorted.reduce((s, a) => s + calcInvested(a), 0);

  let html = `<div class="expenses-table-wrap"><table class="expenses-table broker-table"><thead><tr>
    <th>Счёт</th>
    <th>Пополнения</th>
    <th>Выводы</th>
    <th>Корректировка</th>
    <th>Вложено</th>
    <th>Дата внесения</th>
  </tr></thead><tbody>`;

  sorted.forEach(acc => {
    const invested = calcInvested(acc);
    html += `<tr class="broker-row" data-id="${acc.id}">
      <td>${acc.name}</td>
      <td>${fmtMoneyEmpty(acc.deposits)}</td>
      <td>${fmtMoneyEmpty(acc.withdrawals)}</td>
      <td>${fmtMoneyEmpty(acc.adjustment)}</td>
      <td class="total-cell">${fmtMoney(invested)}</td>
      <td>${acc.date || ''}</td>
    </tr>`;
  });

  html += `<tr class="broker-total-row"><td colspan="4" style="text-align:right; font-weight:600;">Всего вложено</td>
    <td class="total-cell">${fmtMoney(totalInvested)}</td><td></td></tr>`;
  html += `</tbody></table></div>`;
  container.innerHTML = html;

  container.querySelectorAll('.broker-row').forEach(row => {
    row.addEventListener('click', () => openBrokerAccountModal(row.dataset.id));
  });
}

export function openBrokerAccountModal(id) {
  ensureBrokerAccounts();
  const acc = state.brokerAccounts.find(a => a.id === id);
  if (!acc) return;
  editingBrokerAccountId = id;
  document.getElementById('brokerAccountModalTitle').textContent = `Счёт: ${acc.name}`;
  document.getElementById('brokerDepositsInput').value = acc.deposits || '';
  document.getElementById('brokerWithdrawalsInput').value = acc.withdrawals || '';
  document.getElementById('brokerAdjustmentInput').value = acc.adjustment || '';
  document.getElementById('brokerDateInput').value = acc.date || '';
  showModal('brokerAccountModal');
}

export function saveBrokerAccount() {
  if (!editingBrokerAccountId) return;
  const acc = state.brokerAccounts.find(a => a.id === editingBrokerAccountId);
  if (!acc) return;

  const depRaw = document.getElementById('brokerDepositsInput').value;
  const wdRaw = document.getElementById('brokerWithdrawalsInput').value;
  const adjRaw = document.getElementById('brokerAdjustmentInput').value;

  const depVal = parseFormula(depRaw);
  const wdVal = parseFormula(wdRaw);
  const adjVal = parseFormula(adjRaw);

  if (depVal === null || wdVal === null || adjVal === null) {
    alert('Некорректное число в одном из полей');
    return;
  }

  acc.deposits = depVal;
  acc.withdrawals = wdVal;
  acc.adjustment = adjVal;
  acc.date = document.getElementById('brokerDateInput').value;

  saveCloudData(true);
  closeModal('brokerAccountModal');
  editingBrokerAccountId = null;
  renderBrokerAccountsPage();
}

if (typeof window !== 'undefined') {
  Object.assign(window, {
    openBrokerAccountModal,
    saveBrokerAccount
  });
}