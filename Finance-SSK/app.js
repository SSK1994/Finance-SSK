import { initAuthListener, handleGoogleLogin, handleLogout } from './modules/firebase.js';
import { refreshPrices } from './modules/moex.js';
import { render, toggleCategory } from './modules/render.js';
import {
  openCategoryModal, closeCategoryModal, saveCategory,
  openAddAsset, openEditAsset, closeAssetModal, saveAsset, deleteAsset,
  exportData
} from './modules/ui.js';
import { saveLocalBackup } from './modules/state.js';

// Экспорт в window — нужно для inline onclick в HTML и в сгенерированной разметке
Object.assign(window, {
  handleGoogleLogin, handleLogout, refreshPrices, render,
  toggleCategory,
  openCategoryModal, closeCategoryModal, saveCategory,
  openAddAsset, openEditAsset, closeAssetModal, saveAsset, deleteAsset,
  exportData
});

// Кнопки
document.getElementById('refreshBtn').addEventListener('click', refreshPrices);
document.getElementById('addCategoryBtn').addEventListener('click', openCategoryModal);

// Сохранение при закрытии/скрытии вкладки
window.addEventListener('beforeunload', saveLocalBackup);
window.addEventListener('pagehide', saveLocalBackup);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') saveLocalBackup();
});

// Старт
initAuthListener();