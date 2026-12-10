import { initAuthListener, handleGoogleLogin, handleLogout } from './modules/firebase.js';
import { refreshPrices } from './modules/moex.js';
import { render, toggleCategory, startLoadingTimer } from './modules/render.js'; // <-- Добавлен импорт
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

// Запускаем таймер для экрана загрузки
startLoadingTimer();

// АВТООБНОВЛЕНИЕ: Как только данные из Firebase загружены, сразу запускаем загрузку котировок
window.addEventListener('financeDataLoaded', () => {
  setTimeout(() => {
    refreshPrices();
  }, 100);
});

// Запуск авторизации
initAuthListener();

// Регистрация PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js')
      .catch(err => console.log('SW registration failed:', err));
  });
}
