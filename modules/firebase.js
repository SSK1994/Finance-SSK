import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithPopup,
  onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  initializeFirestore, doc, getDocFromServer, setDoc
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

import { FIREBASE_CONFIG } from './config.js';
import { state, session, ensureInitialCategories } from './state.js';
import { render, setStatus } from './render.js';
import { refreshPrices } from './moex.js';

export const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);

// Убрали persistentLocalCache. Только сеть!
export let db = null;
try {
  db = initializeFirestore(app, {
    experimentalForceLongPolling: true,
    useFetchStreams: false
  });
} catch (e) {
  console.error('Firestore init error:', e);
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
      'auth/unauthorized-domain': 'Домен не разрешён в Firebase.',
      'auth/network-request-failed': 'Нет доступа к серверам Google (Firebase). Попробуйте VPN.',
      'auth/operation-not-allowed': 'Провайдер Google не включён в Firebase Console.'
    };
    errorEl.textContent = messages[e.code] || e.message;
  }
}

export async function handleLogout() {
  await signOut(auth);
}

let saveTimeout = null;

export async function saveCloudData(immediate = false) {
  if (!session.currentUser || !db) return;

  // ПРЕДОХРАНИТЕЛЬ: Если мы не смогли загрузить данные из облака, мы НЕ ИМЕЕМ ПРАВА их сохранять!
  if (!state.isLoaded) {
    if (immediate) alert('Ошибка: Нет связи с облаком. Ваши изменения не сохранены. Включите VPN или проверьте интернет.');
    return; 
  }

  const doSave = async () => {
    try {
      const ref = doc(db, 'users', session.currentUser.uid);
      await setDoc(ref, state, { merge: true });
      console.log('Сохранено в Firebase');
    } catch (e) {
      const code = (e.code || '').toString().toLowerCase();
      if (code !== 'unavailable') {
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

  if (!db) {
    state.isLoaded = false;
    ensureInitialCategories();
    render();
    setStatus('Ошибка: Нет соединения с Firebase.', 'error');
    return;
  }

  setStatus('Загрузка данных из облака...');
  try {
    const ref = doc(db, 'users', session.currentUser.uid);
    // Строго запрашиваем данные с сервера
    const snap = await getDocFromServer(ref);
    
    if (snap.exists()) {
      const cloud = snap.data();
      if (cloud.categories?.length || cloud.assets?.length) {
        state.categories = cloud.categories || [];
        state.assets = cloud.assets || [];
        state.rates = cloud.rates || { USD: null, CNY: null };
        state.prevRates = cloud.prevRates || { USD: null, CNY: null };
        state.lastPrices = cloud.lastPrices || {};
      }
    } else {
      // Данных нет (первый вход) - создаем категории
      ensureInitialCategories();
    }
    
    state.isLoaded = true; // <--- ДАННЫЕ УСПЕШНО ЗАГРУЖЕНЫ. МОЖНО СОХРАНЯТЬ.
    render();
    setStatus('Данные загружены из облака');
    if (!snap.exists() || (!snap.data()?.categories?.length && !snap.data()?.assets?.length)) {
       await saveCloudData(true);
    }
  } catch (e) {
    state.isLoaded = false; // <--- ОШИБКА ЗАГРУЗКИ. СОХРАНЕНИЕ ЗАБЛОКИРОВАНО.
    const code = (e.code || '').toString().toLowerCase();
    const msg = (e.message || '').toString().toLowerCase();
    const isNetwork = code === 'unavailable' || code === 'deadline-exceeded' || msg.includes('offline') || msg.includes('network') || msg.includes('failed to get document');
    
    if (isNetwork) {
      setStatus('❌ ОШИБКА: Нет доступа к Firebase (блокировка Google). Данные в облаке целы, но браузер не может их скачать. Добавление активов ЗАБЛОКИРОВАНО. Включите VPN.', 'error');
    } else {
      setStatus('Ошибка синхронизации: ' + (e.code || e.message), 'error');
    }
    
    ensureInitialCategories();
    render();
  }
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
      state.isLoaded = false;
    }
  });
}
