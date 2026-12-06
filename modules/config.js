export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBK8IFAMAmkej3IqoWyb4na-qxNGkmuP8Y",
  authDomain: "finance-ssk.firebaseapp.com",
  projectId: "finance-ssk",
  storageBucket: "finance-ssk.firebasestorage.app",
  messagingSenderId: "87477341276",
  appId: "1:87477341276:web:be6c7b96716e62dc056a99"
};

export const WORKER_URL = 'https://finance-ssk.sergey-kochegarov94.workers.dev/?url=';

export const CHART_COLORS = ['#5B8FF9', '#5AD8A6', '#F6BD16', '#E8684A', '#6DC8EC', '#9270CA', '#FF9D4D', '#269A99', '#FF99C3', '#74C0FC'];

// Фиксированные цвета для классов активов (верхняя диаграмма)
export const CATEGORY_COLORS = {
  stock: '#E8684A',         // Акции — красный
  bond: '#F6BD16',          // Облигации — желтый
  currency_bond: '#9270CA', // Валюта — фиолетовый
  deposit: '#52C41A',       // Вклады — зеленый
  cash: '#00E676',          // Кэш — ярко-зеленый
  linker: '#5B8FF9',        // Линкеры — синий
  currency: '#9270CA'       // Старый тип "Валюта" — фиолетовый
};
