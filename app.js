import { initAuthListener, handleGoogleLogin, handleLogout } from './modules/firebase.js';
import { refreshPrices } from './modules/moex.js';
import { render, toggleCategory, startLoadingTimer } from './modules/render.js';
import {
  openCategoryModal, closeCategoryModal, saveCategory,
  openAddAsset, openEditAsset, closeAssetModal, saveAsset, deleteAsset,
  exportData
} from './modules/ui.js';
import { renderExpensesPage } from './modules/expenses.js';
import { renderBrokerAccountsPage } from './modules/broker-accounts.js';
import { renderDepositsPage } from './modules/deposits.js';

let currentTab = 'portfolio';

window.switchTab = function(tab) {
  currentTab = tab;
  const pages = {
    portfolio: document.getElementById('portfolioPage'),
    expenses: document.getElementById('expensesPage'),
    broker: document.getElementById('brokerPage'),
    deposits: document.getElementById('depositsPage')
  };
  Object.values(pages).forEach(p => p && p.classList.add('hidden'));
  if (pages[tab]) pages[tab].classList.remove('hidden');

  document.querySelectorAll('.nav-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.tab === tab);
  });

  if (tab === 'expenses') {
    renderExpensesPage();
  } else if (tab === 'broker') {
    renderBrokerAccountsPage();
  } else if (tab === 'deposits') {
    renderDepositsPage();
  } else {
    render();
  }

  try {
    history.replaceState(null, '', '#' + tab);
  } catch (e) {}
};

Object.assign(window, {
  handleGoogleLogin, handleLogout, refreshPrices, render,
  toggleCategory,
  openCategoryModal, closeCategoryModal, saveCategory,
  openAddAsset, openEditAsset, closeAssetModal, saveAsset, deleteAsset,
  exportData
});

startLoadingTimer();

window.addEventListener('financeDataLoaded', () => {
  setTimeout(() => {
    refreshPrices();
    if (currentTab === 'expenses') renderExpensesPage();
    if (currentTab === 'broker') renderBrokerAccountsPage();
    if (currentTab === 'deposits') renderDepositsPage();
  }, 100);
});

const initialHash = (location.hash || '').replace('#', '');
if (['expenses', 'broker', 'deposits'].includes(initialHash)) {
  switchTab(initialHash);
} else {
  switchTab('portfolio');
}

initAuthListener();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .catch(err => console.log('SW registration failed:', err));
  });
}
