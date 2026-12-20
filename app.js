import { initAuthListener, handleGoogleLogin, handleLogout } from './modules/firebase.js';
import { refreshPrices } from './modules/moex.js';
import { render, toggleCategory, startLoadingTimer } from './modules/render.js';
import {
  openCategoryModal, closeCategoryModal, saveCategory,
  openAddAsset, openEditAsset, closeAssetModal, saveAsset, deleteAsset,
  exportData
} from './modules/ui.js';
import { renderExpensesPage } from './modules/expenses.js';

let currentTab = 'portfolio';

window.switchTab = function(tab) {
  currentTab = tab;
  const portfolioPage = document.getElementById('portfolioPage');
  const expensesPage = document.getElementById('expensesPage');
  document.querySelectorAll('.nav-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.tab === tab);
  });

  if (tab === 'expenses') {
    portfolioPage.classList.add('hidden');
    expensesPage.classList.remove('hidden');
    renderExpensesPage();
    const ls = document.getElementById('loadingScreen');
    if (ls) ls.classList.add('hidden');
  } else {
    portfolioPage.classList.remove('hidden');
    expensesPage.classList.add('hidden');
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
    if (currentTab === 'expenses') {
      renderExpensesPage();
    }
  }, 100);
});

// Начальная вкладка по хэшу
const initialHash = (location.hash || '').replace('#', '');
if (initialHash === 'expenses') {
  switchTab('expenses');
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
