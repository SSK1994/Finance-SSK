import { initAuthListener, handleGoogleLogin, handleLogout } from './modules/firebase.js';
import { refreshPrices } from './modules/moex.js';
import { render, toggleCategory } from './modules/render.js';
import {
  openCategoryModal, closeCategoryModal, saveCategory,
  openAddAsset, openEditAsset, closeAssetModal, saveAsset, deleteAsset,
  exportData
} from './modules/ui.js';

Object.assign(window, {
  handleGoogleLogin, handleLogout, refreshPrices, render,
  toggleCategory,
  openCategoryModal, closeCategoryModal, saveCategory,
  openAddAsset, openEditAsset, closeAssetModal, saveAsset, deleteAsset,
  exportData
});

document.getElementById('refreshBtn').addEventListener('click', refreshPrices);

initAuthListener();

// Кнопка обновления цен
document.getElementById('refreshBtn').addEventListener('click', refreshPrices);

window.addEventListener('beforeunload', saveLocalBackup);
window.addEventListener('pagehide', saveLocalBackup);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveLocalBackup();
});

initAuthListener();
// Регистрация PWA (чтобы можно было установить на телефон)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(err => console.log('SW registration failed:', err));
  });
}
