import { initAuthListener, handleGoogleLogin, handleLogout } from './modules/firebase.js';
import { refreshPrices } from './modules/moex.js';
import { render, toggleCategory, startLoadingTimer } from './modules/render.js';
import {
  openCategoryModal, closeCategoryModal, saveCategory,
  openAddAsset, openEditAsset, closeAssetModal, saveAsset, deleteAsset,
  exportData
} from './modules/ui.js';
import { renderExpensesPage } from './modules/expenses.js';
import { renderDepositsPage } from './modules/deposits.js';

const SUN_ICON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#F59E0B" stroke-width="2" stroke-linecap="round" xmlns="http://www.w3.org/2000/svg">
  <circle cx="12" cy="12" r="3.5" />
  <line x1="12" y1="1.5" x2="12" y2="5.5" />
  <line x1="12" y1="18.5" x2="12" y2="22.5" />
  <line x1="1.5" y1="12" x2="5.5" y2="12" />
  <line x1="18.5" y1="12" x2="22.5" y2="12" />
  <line x1="4.6" y1="4.6" x2="7.4" y2="7.4" />
  <line x1="19.4" y1="4.6" x2="16.6" y2="7.4" />
  <line x1="4.6" y1="19.4" x2="7.4" y2="16.6" />
  <line x1="19.4" y1="19.4" x2="16.6" y2="16.6" />
</svg>`;

let currentTab = 'portfolio';

window.switchTab = function(tab) {
  if (tab === 'broker') tab = 'deposits';
  currentTab = tab;

  const pages = {
    portfolio: document.getElementById('portfolioPage'),
    expenses: document.getElementById('expensesPage'),
    deposits: document.getElementById('depositsPage')
  };
  Object.values(pages).forEach(p => p && p.classList.add('hidden'));
  if (pages[tab]) pages[tab].classList.remove('hidden');

  document.querySelectorAll('.nav-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.tab === tab);
  });

  if (tab === 'expenses') {
    renderExpensesPage();
  } else if (tab === 'deposits') {
    renderDepositsPage();
  } else {
    render();
  }

  try {
    history.replaceState(null, '', '#' + tab);
  } catch (e) {}
};

window.toggleTheme = function() {
  const html = document.documentElement;
  const isLight = html.classList.toggle('light');
  try { localStorage.setItem('theme', isLight ? 'light' : 'dark'); } catch (e) {}
  const btn = document.getElementById('themeToggle');
  if (btn) btn.innerHTML = isLight ? SUN_ICON : '🌙';
};

(function initThemeButton() {
  const btn = document.getElementById('themeToggle');
  if (!btn) return;
  const isLight = document.documentElement.classList.contains('light');
  btn.innerHTML = isLight ? SUN_ICON : '🌙';
})();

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
    if (currentTab === 'deposits') renderDepositsPage();
  }, 100);
});

let initialHash = (location.hash || '').replace('#', '');
if (initialHash === 'broker') initialHash = 'deposits';
if (['expenses', 'deposits'].includes(initialHash)) {
  switchTab(initialHash);
} else {
  switchTab('portfolio');
}

initAuthListener();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then((reg) => { reg.update(); })
      .catch(err => console.log('SW registration failed:', err));
  });
}
