import { WORKER_URL } from './config.js';

const viaWorker = u => WORKER_URL + encodeURIComponent(u);
const viaAllOrigins = u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u);
const viaCodetabs = u => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u);

// Прокси только для ЦБ
export const CBR_ROUTES = [
  { name: 'Worker', build: viaWorker },
  { name: 'allorigins', build: viaAllOrigins },
  { name: 'codetabs', build: viaCodetabs },
];

let lastGoodRoute = {};

export async function fetchViaRoutes(setName, routes, url, looksValid) {
  // Для Мосбиржи делаем ПРЯМОЙ запрос (Яндекс.Браузер с сертификатом его пропустит)
  if (setName === 'moex') {
    try {
      const resp = await fetch(url, { cache: 'no-store' });
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      return await resp.text();
    } catch (e) {
      throw new Error(`Ошибка сети: ${e.message}`);
    }
  }

  // Для ЦБ используем прокси, так как cbr.ru не отдаёт CORS-заголовки
  const first = lastGoodRoute[setName] ?? 0;
  const order = [first, ...routes.map((_, i) => i).filter(i => i !== first)];
  const errors = [];

  for (const i of order) {
    const route = routes[i];
    try {
      const resp = await fetch(route.build(url), { cache: 'no-store' });
      if (!resp.ok) { errors.push(`${route.name}: HTTP ${resp.status}`); continue; }
      const text = await resp.text();
      if (!looksValid(text)) { errors.push(`${route.name}: ответ не похож на данные`); continue; }
      lastGoodRoute[setName] = i;
      return text;
    } catch (e) {
      errors.push(`${route.name}: ${e.message}`);
    }
  }
  throw new Error(errors.join('; '));
}

export function resetRouteCache() {}
