import { initAuthListener, handleGoogleLogin, handleLogout } from './modules/firebase.js';
import { refreshPrices } from './modules/moex.js';
import { render, toggleCategory } from './modules/render.js';
import {
  openCategoryModal, closeCategoryModal, saveCategory,
  openAddAsset, openEditAsset, closeAssetModal, saveAsset, deleteAsset,
  exportData
} from './modules/ui.js';
import { saveLocalBackup } from './modules/state.js';

Object.assign(window, {
  handleGoogleLogin, handleLogout, refreshPrices, render,
  toggleCategory,
  openCategoryModal, closeCategoryModal, saveCategory,
  openAddAsset, openEditAsset, closeAssetModal, saveAsset, deleteAsset,
  exportData
});

// Кнопка обновления цен
document.getElementById('refreshBtn').addEventListener('click', refreshPrices);

// Кнопка добавления класса (если её нет в HTML — пропускаем)
const addCategoryBtn = document.getElementById('addCategoryBtn');
if (addCategoryBtn) addCategoryBtn.addEventListener('click', openCategoryModal);

window.addEventListener('beforeunload', saveLocalBackup);
window.addEventListener('pagehide', saveLocalBackup);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveLocalBackup();
});

initAuthListener();
