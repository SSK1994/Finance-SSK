import { WORKER_URL } from './config.js';

const viaWorker = u => WORKER_URL + encodeURIComponent(
  u.replace(/^https:\/\/iss\.moex\.com/, 'http://iss.moex.com')
);
const viaAllOrigins = u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u);
const viaCodetabs = u => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u);

export const MOEX_ROUTES = [
  { name: 'напрямую', build: u => u },
  { name: 'Worker', build: viaWorker },
  { name: 'allorigins', build: viaAllOrigins },
  { name: 'codetabs', build: viaCodetabs },
];

export const CBR_ROUTES = [
  { name: 'Worker', build: viaWorker },
  { name: 'allorigins', build: viaAllOrigins },
  { name: 'codetabs', build: viaCodetabs },
];

let lastGoodRoute = {};
let routeDown = {};

export function resetRouteCache() {
  lastGoodRoute = {};
  routeDown = {};
}

async function fetchWithTimeout(url, ms = 15000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try { 
    return await fetch(url, { signal: ctrl.signal, cache: 'no-store' }); 
  }
  finally { clearTimeout(timer); }
}

export async function fetchViaRoutes(setName, routes, url, looksValid) {
  if (routeDown[setName]) throw new Error('нет связи ни по одному маршруту');
  const first = lastGoodRoute[setName] ?? 0;
  const order = [first, ...routes.map((_, i) => i).filter(i => i !== first)];
  const errors = [];
  let gotResponse = false;
  
  for (const i of order) {
    const route = routes[i];
    try {
      const resp = await fetchWithTimeout(route.build(url));
      gotResponse = true;
      if (!resp.ok) { errors.push(`${route.name}: HTTP ${resp.status}`); continue; }
      const text = await resp.text();
      if (!looksValid(text)) { errors.push(`${route.name}: ответ не похож на данные`); continue; }
      lastGoodRoute[setName] = i;
      return text;
    } catch (e) {
      errors.push(`${route.name}: ${e.name === 'AbortError' ? 'таймаут' : (e.message || 'сеть/CORS')}`);
    }
  }
  if (!gotResponse) routeDown[setName] = true;
  throw new Error(errors.join('; '));
}
