import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup,
  onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  initializeFirestore, persistentLocalCache, persistentSingleTabManager,
  doc, getDoc, getDocFromServer, setDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import { FIREBASE_CONFIG } from './config.js';
import { state, session, ensureInitialCategories, saveLocalBackup, loadLocalBackup, clearLocalBackup } from './state.js';
import { render, setStatus } from './render.js';
import { refreshPrices } from './moex.js';

export const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);

export let db = null;
try {
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentSingleTabManager() }),
    experimentalForceLongPolling: true,
    useFetchStreams: false
  });
} catch (e) {
  try {
    db = initializeFirestore(app, { experimentalForceLongPolling: true, useFetchStreams: false });
  } catch (e2) { db = null; }
}

const googleProvider = new GoogleAuthProvider();

export async function handleGoogleLogin() {
  const errorEl = document.getElementById('authError');
  errorEl.textContent = '';
  try {
    await signInWithPopup(auth, googleProvider);
  } catch (e) {
    const messages = {
      'auth/popup-closed-by-user': 'Окно входа было закрыто.',
      'auth/popup-blocked': 'Браузер заблокировал всплывающее окно.',
      'auth/cancelled-popup-request': 'Запрос отменён.',
      'auth/unauthorized-domain': 'Домен не разрешён в Firebase.',
      'auth/operation-not-allowed': 'Провайдер Google не включён в Firebase Console.'
    };
    errorEl.textContent = messages[e.code] || e.message;
  }
}

export async function handleLogout() {
  clearLocalBackup();
  await signOut(auth);
}

let saveTimeout = null;

export async function saveCloudData(immediate = false) {
  saveLocalBackup();
  if (!session.currentUser || !db) return;

  const doSave = async () => {
    try {
      const ref = doc(db, 'users', session.currentUser.uid);
      await setDoc(ref, state, { merge: true });
      console.log('Сохранено в Firebase');
    } catch (e) {
      const code = (e.code || '').toString().toLowerCase();
      const msg = (e.message || '').toString().toLowerCase();
      const isNetwork = code === 'unavailable' || code === 'deadline-exceeded' || msg.includes('offline') || msg.includes('network');
      if (!isNetwork) {
        console.error('saveCloudData:', e);
        setStatus(`Ошибка сохранения: ${e.code || e.message}`, 'error');
      }
    }
  };

  if (saveTimeout) clearTimeout(saveTimeout);
  if (immediate) { saveTimeout = null; doSave(); }
  else { saveTimeout = setTimeout(() => { saveTimeout = null; doSave(); }, 400); }
}

export async function loadCloudData() {
  if (!session.currentUser) return;

  if (loadLocalBackup()) { 
    ensureInitialCategories(); 
    render(); 
  }

  if (!db) {
    ensureInitialCategories();
    render();
    setStatus('Работа в локальном режиме', 'warn');
    refreshPrices();
    return;
  }

  setStatus('Синхронизация с облаком...');
  try {
    const ref = doc(db, 'users', session.currentUser.uid);
    // Используем getDocFromServer, чтобы принудительно забрать свежие данные с сервера, а не из кэша
    const snap = await getDocFromServer(ref);
    
    if (snap.exists()) {
      const cloud = snap.data();
      if (cloud.categories?.length || cloud.assets?.length) {
        state.categories = cloud.categories || [];
        state.assets = cloud.assets || [];
        state.rates = cloud.rates || { USD: null, CNY: null };
        state.prevRates = cloud.prevRates || { USD: null, CNY: null };
        state.lastPrices = cloud.lastPrices || {};
        
        ensureInitialCategories(); 
        saveLocalBackup(); // Обновляем локальный кэш свежими данными
      } else if (state.categories?.length || state.assets?.length) {
        await saveCloudData(true);
      } else {
        ensureInitialCategories();
        await saveCloudData(true);
      }
    } else if (state.categories?.length || state.assets?.length) {
      await saveCloudData(true);
    } else {
      ensureInitialCategories();
      await saveCloudData(true);
    }
    render();
    setStatus('Данные загружены');
  } catch (e) {
    // Если сервер недоступен, используем локальный кэш и НЕ перезаписываем облако
    const code = (e.code || '').toString().toLowerCase();
    const msg = (e.message || '').toString().toLowerCase();
    const isNetwork = code === 'unavailable' || code === 'deadline-exceeded' || msg.includes('offline') || msg.includes('network') || msg.includes('failed to get document');
    if (isNetwork) setStatus('Нет связи с облаком. Работаем с локальными данными.', 'warn');
    else if (code === 'permission-denied') setStatus('Нет доступа к облаку.', 'error');
    else setStatus('Ошибка синхронизации: ' + (e.code || e.message), 'error');
    
    ensureInitialCategories();
    render();
  }
  refreshPrices();
}

export function initAuthListener() {
  onAuthStateChanged(auth, async (user) => {
    session.currentUser = user;
    if (user) {
      document.getElementById('authScreen').classList.add('hidden');
      document.getElementById('appScreen').classList.remove('hidden');
      document.getElementById('userEmail').textContent = user.email || user.displayName || '';
      await loadCloudData();
    } else {
      document.getElementById('authScreen').classList.remove('hidden');
      document.getElementById('appScreen').classList.add('hidden');
      document.getElementById('userEmail').textContent = '';
      state.categories = [];
      state.assets = [];
      state.rates = { USD: null, CNY: null };
      state.prevRates = { USD: null, CNY: null };
      state.lastPrices = {};
    }
  });
}
