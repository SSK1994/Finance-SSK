import { WORKER_URL } from './config.js';

const viaWorker = u => WORKER_URL + encodeURIComponent(u);

// Для ЦБ используем Worker и запасные прокси
export const CBR_ROUTES = [
  { name: 'Worker', build: viaWorker },
  { name: 'allorigins', build: u => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u) },
  { name: 'codetabs', build: u => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u) },
];

let lastGoodRoute = {};
let routeDown = {};

export function resetRouteCache() {
  lastGoodRoute = {};
  routeDown = {};
}

async function fetchWithTimeout(url, ms = 10000) {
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

// Магия JSONP для Мосбиржи
export function fetchJSONP(url) {
  return new Promise((resolve, reject) => {
    const callbackName = 'jsonp_cb_' + Math.round(100000 * Math.random());
    window[callbackName] = function(data) {
      delete window[callbackName];
      document.body.removeChild(script);
      resolve(data);
    };

    const script = document.createElement('script');
    // Заменяем .xml на .json и добавляем параметр iss.jsonp=callbackName
    const jsonUrl = url.replace('.xml', '.json') + (url.includes('?') ? '&' : '?') + 'iss.jsonp=' + callbackName;
    script.src = jsonUrl;
    script.onerror = function() {
      delete window[callbackName];
      document.body.removeChild(script);
      reject(new Error('JSONP запрос не удался'));
    };
    document.body.appendChild(script);
    
    // Таймаут на всякий случай
    setTimeout(() => {
      if (window[callbackName]) {
        delete window[callbackName];
        if (script.parentNode) document.body.removeChild(script);
        reject(new Error('JSONP таймаут'));
      }
    }, 10000);
  });
}
