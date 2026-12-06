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
const livePrice = r => posNum(r?.LAST) ?? posNum(r?.LCURRENTPRICE) ?? posNum(r?.MARKETPRICE);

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

async function fetchAllStockPrices(tickers) {
  const prices = {}, errors = [];
  for (const board of ['TQBR', 'TQTF']) {
    const pending = tickers.filter(t => !prices[t]);
    if (pending.length === 0) break;
    const url = `https://iss.moex.com/iss/engines/stock/markets/shares/boards/${board}/securities.xml?iss.meta=off&iss.only=securities,marketdata&securities.columns=SECID,PREVPRICE&marketdata.columns=SECID,LAST,MARKETPRICE,LASTCHANGEPRCNT`;
    let data;
    try { data = await fetchMoex(url, ['securities', 'marketdata']); }
    catch (e) { errors.push(`${board}: ${e.message}`); continue; }
    const sec = {}, md = {};
    data.securities.forEach(r => { if (r.SECID) sec[r.SECID] = r; });
    data.marketdata.forEach(r => { if (r.SECID) md[r.SECID] = r; });
    for (const t of pending) {
      const m = md[t] || {}, s = sec[t] || {};
      const live = posNum(m.LAST) ?? posNum(m.MARKETPRICE);
      if (live != null) {
        prices[t] = { price: live, changePct: anyNum(m.LASTCHANGEPRCNT), source: board };
      } else {
        const prev = posNum(s.PREVPRICE);
        if (prev != null) prices[t] = { price: prev, changePct: null, source: board + ' (закрытие)' };
      }
    }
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
    // ============ ФАЗА 1: КОТИРОВКИ MOEX ============

    // Рубли (тикер "1" в Акциях и Кэше)
    state.assets.forEach(a => {
      if ((a.type === 'stock' || a.type === 'cash') && a.ticker === '1') {
        state.lastPrices[a.id] = { price: 1, changePct: null, source: 'рубль', ts: Date.now() };
      }
    });

    // Акции и Кэш
    const stockAssets = state.assets.filter(a => (a.type === 'stock' || a.type === 'cash') && a.ticker && a.ticker !== '1');
    if (stockAssets.length > 0) {
      const tickers = [...new Set(stockAssets.map(a => a.ticker))];
      setStatus(`Загрузка котировок акций (${tickers.length})...`);
      const { prices, errors } = await fetchAllStockPrices(tickers);
      errors.forEach(e => problems.push('Акции, ' + e));
      let ok = 0;
      for (const a of stockAssets) {
        const p = prices[a.ticker];
        if (p) { state.lastPrices[a.id] = { ...p, ts: Date.now() }; ok++; }
      }
      const missing = tickers.filter(t => !prices[t]);
      if (missing.length && errors.length === 0) problems.push('Акции без цены: ' + missing.join(', '));
      summary.push(`акции ${ok}/${stockAssets.length}`);
    }

    // Облигации — сначала собираем сырые данные, пересчёт в рубли будет после курсов ЦБ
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
        await sleep(150);
      }
    }

    // ============ ФАЗА 2: КУРСЫ ЦБ ============
    setStatus('Загрузка курсов ЦБ...');
    try {
      const nr = await fetchCbrRates();
      if (state.rates.date !== nr.date && state.rates.USD != null) {
        state.prevRates = { USD: state.rates.USD, CNY: state.rates.CNY ?? null };
      }
      state.rates = { USD: nr.USD ?? state.rates.USD ?? null, CNY: nr.CNY ?? state.rates.CNY ?? null, date: nr.date };
    } catch (e) { problems.push('Курсы ЦБ: ' + e.message); }

    // ============ ФАЗА 3: РАСЧЁТ ОБЛИГАЦИЙ С УЧЁТОМ КУРСОВ ============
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

    const deposits = state.assets.filter(a => a.type === 'deposit');
    if (deposits.length > 0) summary.push(`вклады ${deposits.length}`);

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