import { state, session } from './state.js';
import { render, setStatus } from './render.js';
import { fetchViaRoutes, resetRouteCache, MOEX_ROUTES, CBR_ROUTES } from './data.js';
import { saveCloudData } from './firebase.js';

const sleep = ms => new Promise(r => setTimeout(r, ms));
const posNum = v => {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return (isFinite(n) && n > 0) ? n : null;
};
const anyNum = v => {
  if (v == null || v === '') return null;
  const n = parseFloat(String(v).replace(',', '.'));
  return isFinite(n) ? n : null;
};

async function fetchMoex(url, blockIds) {
  const text = await fetchViaRoutes('moex', MOEX_ROUTES, url, t => t.includes('<data'));
  const xml = new DOMParser().parseFromString(text, 'text/xml');
  if (xml.querySelector('parsererror')) throw new Error('ошибка разбора XML');
  const out = {};
  for (const id of blockIds) {
    out[id] = [...xml.querySelectorAll(`data[id="${id}"] rows row`)].map(row => {
      const o = {};
      for (const a of row.attributes) o[a.name] = a.value;
      return o;
    });
  }
  return out;
}

// Новая логика: запрашиваем котировки по одному тикеру
async function fetchAllStockPrices(tickers) {
  const prices = {}, errors = [];
  
  for (const ticker of tickers) {
    let success = false;
    
    // Сначала пробуем основную доску TQBR
    const urlTqbr = `https://iss.moex.com/iss/engines/stock/markets/shares/boards/TQBR/securities/${ticker}.xml?iss.meta=off&iss.only=securities,marketdata&securities.columns=SECID,PREVPRICE&marketdata.columns=SECID,LAST,MARKETPRICE,LASTCHANGEPRCNT`;
    
    try {
      const data = await fetchMoex(urlTqbr, ['securities', 'marketdata']);
      const sec = data.securities[0] || {};
      const md = data.marketdata[0] || {};
      
      const live = posNum(md.LAST) ?? posNum(md.MARKETPRICE);
      if (live != null) {
        prices[ticker] = { price: live, changePct: anyNum(md.LASTCHANGEPRCNT), source: 'TQBR' };
        success = true;
      } else {
        const prev = posNum(sec.PREVPRICE);
        if (prev != null) {
          prices[ticker] = { price: prev, changePct: null, source: 'TQBR (закрытие)' };
          success = true;
        }
      }
    } catch (e) {
      // Если TQBR не ответил, идем в fallback (TQTF)
    }

    // Если TQBR не дал результата, пробуем TQTF (для ETF и выходных дней)
    if (!success) {
      const urlTqtf = `https://iss.moex.com/iss/engines/stock/markets/shares/boards/TQTF/securities/${ticker}.xml?iss.meta=off&iss.only=securities,marketdata&securities.columns=SECID,PREVPRICE&marketdata.columns=SECID,LAST,MARKETPRICE,LASTCHANGEPRCNT`;
      try {
        const data = await fetchMoex(urlTqtf, ['securities', 'marketdata']);
        const sec = data.securities[0] || {};
        const md = data.marketdata[0] || {};
        
        const live = posNum(md.LAST) ?? posNum(md.MARKETPRICE);
        if (live != null) {
          prices[ticker] = { price: live, changePct: anyNum(md.LASTCHANGEPRCNT), source: 'TQTF' };
          success = true;
        } else {
          const prev = posNum(sec.PREVPRICE);
          if (prev != null) {
            prices[ticker] = { price: prev, changePct: null, source: 'TQTF (закрытие)' };
            success = true;
          }
        }
      } catch (e) {
        errors.push(`${ticker}: ${e.message}`);
      }
    }
    
    // Пауза 300мс, чтобы Мосбиржа не блокировала за частые запросы
    await sleep(300); 
  }
  
  return { prices, errors };
}

async function fetchBondData(ticker, type) {
  const url = `https://iss.moex.com/iss/engines/stock/markets/bonds/securities/${encodeURIComponent(ticker)}.xml?iss.meta=off&iss.only=securities,marketdata`;
  const { securities, marketdata } = await fetchMoex(url, ['securities', 'marketdata']);
  if (securities.length === 0 && marketdata.length === 0) throw new Error('не найдена среди облигаций MOEX');

  const preferred = (type === 'linker') ? 'TQOB' : 'TQCB';
  const boards = [...new Set([...marketdata, ...securities].map(r => r.BOARDID).filter(Boolean))];
  const board = boards.includes(preferred)
    ? preferred
    : (marketdata.find(r => livePrice(r) != null)?.BOARDID || boards[0]);
  const md = marketdata.find(r => r.BOARDID === board) || {};
  const sec = securities.find(r => r.BOARDID === board) || {};

  const prevPrice = posNum(sec.PREVPRICE);
  let price = livePrice(md), priceIsPrev = false;
  if (price == null && prevPrice != null) { price = prevPrice; priceIsPrev = true; }
  if (price == null) throw new Error('нет цены');

  return {
    price, priceIsPrev, prevPrice, board,
    faceValue: posNum(sec.FACEVALUEONSETTLEDATE) ?? posNum(sec.FACEVALUE),
    accruedInt: anyNum(sec.ACCRUEDINT)
  };
}

const livePrice = r => posNum(r?.LAST) ?? posNum(r?.LCURRENTPRICE) ?? posNum(r?.MARKETPRICE);

async function fetchCbrRates() {
  const text = await fetchViaRoutes('cbr', CBR_ROUTES, 'https://www.cbr.ru/scripts/XML_daily.asp', t => t.includes('<ValCurs'));
  const xml = new DOMParser().parseFromString(text, 'text/xml');
  if (xml.querySelector('parsererror')) throw new Error('ошибка разбора XML');
  const rates = { USD: null, CNY: null, date: xml.documentElement.getAttribute('Date') };
  xml.querySelectorAll('Valute').forEach(v => {
    const code = v.querySelector('CharCode')?.textContent;
    const value = parseFloat((v.querySelector('Value')?.textContent || '').replace(',', '.'));
    const nominal = parseFloat(v.querySelector('Nominal')?.textContent) || 1;
    if ((code === 'USD' || code === 'CNY') && isFinite(value)) rates[code] = value / nominal;
  });
  if (rates.USD == null && rates.CNY == null) throw new Error('в ответе нет USD/CNY');
  return rates;
}

let refreshing = false;
export async function refreshPrices() {
  if (!session.currentUser || refreshing) return;
  refreshing = true;
  resetRouteCache();
  const btn = document.getElementById('refreshBtn');
  if (btn) btn.disabled = true;
  const problems = [];
  const summary = [];
  try {
    state.assets.forEach(a => {
      if ((a.type === 'stock' || a.type === 'cash' || a.type === 'deposit') && a.ticker === '1') {
        state.lastPrices[a.id] = { price: 1, changePct: null, source: 'рубль', ts: Date.now() };
      }
    });

    const stockAssets = state.assets.filter(a => (a.type === 'stock' || a.type === 'cash' || a.type === 'deposit') && a.ticker && a.ticker !== '1');
    if (stockAssets.length > 0) {
      const tickers = [...new Set(stockAssets.map(a => a.ticker))];
      setStatus(`Загрузка котировок (${tickers.length})...`);
      const { prices, errors } = await fetchAllStockPrices(tickers);
      errors.forEach(e => problems.push('Котировки, ' + e));
      let ok = 0;
      for (const a of stockAssets) {
        const p = prices[a.ticker];
        if (p) { state.lastPrices[a.id] = { ...p, ts: Date.now() }; ok++; }
      }
      const missing = tickers.filter(t => !prices[t]);
      if (missing.length && errors.length === 0) problems.push('Без цены: ' + missing.join(', '));
      summary.push(`котировки ${ok}/${stockAssets.length}`);
    }

    const bondAssets = state.assets.filter(a => (a.type === 'bond' || a.type === 'linker' || a.type === 'currency_bond') && a.ticker);
    const bondRaw = {};
    if (bondAssets.length > 0) {
      setStatus(`Загрузка котировок облигаций (${bondAssets.length})...`);
      for (const asset of bondAssets) {
        try {
          bondRaw[asset.id] = await fetchBondData(asset.ticker, asset.type);
        } catch (e) {
          problems.push(`${asset.ticker}: ${e.message}`);
        }
        await sleep(300);
      }
    }

    setStatus('Загрузка курсов ЦБ...');
    try {
      const nr = await fetchCbrRates();
      if (state.rates.date !== nr.date && state.rates.USD != null) {
        state.prevRates = { USD: state.rates.USD, CNY: state.rates.CNY ?? null };
      }
      state.rates = { USD: nr.USD ?? state.rates.USD ?? null, CNY: nr.CNY ?? state.rates.CNY ?? null, date: nr.date };
    } catch (e) { problems.push('Курсы ЦБ: ' + e.message); }

    if (bondAssets.length > 0) {
      let ok = 0;
      for (const asset of bondAssets) {
        const d = bondRaw[asset.id];
        if (!d) continue;
        let fv;
        if (asset.type === 'bond') fv = 1000;
        else if (asset.type === 'linker') fv = d.faceValue ?? 1000;
        else fv = asset.faceValue ?? d.faceValue ?? 1000;

        let rate = 1;
        if (asset.type === 'currency_bond') {
          const cur = asset.bondCurrency || 'USD';
          rate = state.rates[cur];
          if (rate == null) { problems.push(`${asset.ticker}: нет курса ${cur}`); continue; }
        }

        const accrued = d.accruedInt ?? 0;
        const fullPriceRub = (d.price * fv / 100) * rate + accrued;

        let changePct = null;
        if (!d.priceIsPrev && d.prevPrice) changePct = (d.price - d.prevPrice) / d.prevPrice * 100;

        state.lastPrices[asset.id] = {
          price: d.price, prevPriceInPct: d.prevPrice ?? null,
          faceValue: fv, accruedInt: accrued, fullPriceRub, changePct,
          source: d.board + (d.priceIsPrev ? ' (закрытие)' : ''), ts: Date.now()
        };
        ok++;
      }
      summary.push(`облигации ${ok}/${bondAssets.length}`);
    }

    render();
    saveCloudData();
    const time = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
    let msg = (problems.length ? 'Обновлено с ошибками' : 'Обновлено') + ` в ${time}`;
    if (summary.length) msg += ' · ' + summary.join(' · ');
    if (problems.length) {
      msg += '\n' + problems.join('\n');
      console.warn('refreshPrices:', problems);
    }
    setStatus(msg, problems.length ? 'warn' : '');
  } catch (e) {
    console.error('refreshPrices:', e);
    setStatus('Ошибка обновления: ' + e.message, 'error');
  } finally {
    refreshing = false;
    if (btn) btn.disabled = false;
  }
}
