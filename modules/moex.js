import { state, session } from './state.js';
import { render, setStatus } from './render.js';
import { fetchViaRoutes } from './data.js';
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
  const text = await fetchViaRoutes('moex', [], url, t => t.includes('<data'));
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
  for (const ticker of tickers) {
    let success = false;

    const urlTqbr = `https://iss.moex.com/iss/engines/stock/markets/shares/boards/TQBR/securities/${ticker}.xml?iss.meta=off&iss.only=securities,marketdata&securities.columns=SECID,PREVPRICE&marketdata.columns=SECID,LAST,MARKETPRICE,LASTTOPREVPRICE`;
    try {
      const data = await fetchMoex(urlTqbr, ['securities', 'marketdata']);
      const sec = data.securities[0] || {};
      const md = data.marketdata[0] || {};
      const live = posNum(md.LAST) ?? posNum(md.MARKETPRICE);
      if (live != null) {
        prices[ticker] = { price: live, changePct: anyNum(md.LASTTOPREVPRICE), source: 'TQBR' };
        success = true;
      } else {
        const prev = posNum(sec.PREVPRICE);
        if (prev != null) {
          prices[ticker] = { price: prev, changePct: null, source: 'TQBR (закрытие)' };
          success = true;
        }
      }
    } catch (e) {}

    if (!success) {
      const urlTqtf = `https://iss.moex.com/iss/engines/stock/markets/shares/boards/TQTF/securities/${ticker}.xml?iss.meta=off&iss.only=securities,marketdata&securities.columns=SECID,PREVPRICE&marketdata.columns=SECID,LAST,MARKETPRICE,LASTTOPREVPRICE`;
      try {
        const data = await fetchMoex(urlTqtf, ['securities', 'marketdata']);
        const sec = data.securities[0] || {};
        const md = data.marketdata[0] || {};
        const live = posNum(md.LAST) ?? posNum(md.MARKETPRICE);
        if (live != null) {
          prices[ticker] = { price: live, changePct: anyNum(md.LASTTOPREVPRICE), source: 'TQTF' };
        } else {
          const prev = posNum(sec.PREVPRICE);
          if (prev != null) {
            prices[ticker] = { price: prev, changePct: null, source: 'TQTF (закрытие)' };
          }
        }
      } catch (e) {
        errors.push(`${ticker}: ${e.message}`);
      }
    }
    await sleep(150); 
  }
  return { prices, errors };
}

async function fetchBondData(ticker, type) {
  const url = `https://iss.moex.com/iss/engines/stock/markets/bonds/securities/${encodeURIComponent(ticker)}.xml?iss.meta=off&iss.only=securities,marketdata`;
  const data = await fetchMoex(url, ['securities', 'marketdata']);
  const securities = data.securities || [];
  const marketdata = data.marketdata || [];

  if (securities.length === 0 && marketdata.length === 0) throw new Error('не найдена среди облигаций MOEX');

  const preferred = (type === 'linker') ? 'TQOB' : 'TQCB';
  const boards = [...new Set([...marketdata, ...securities].map(r => r.BOARDID).filter(Boolean))];
  const board = boards.includes(preferred) ? preferred : (marketdata.find(r => livePrice(r) != null)?.BOARDID || boards[0]);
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

// Курсы ЦБ с зеркала cbr-xml-daily.ru. Возвращаем сегодняшние и вчерашние (Previous).
async function fetchCbrRates() {
  const resp = await fetch('https://www.cbr-xml-daily.ru/daily_json.js', { cache: 'no-store' });
  if (!resp.ok) throw new Error('HTTP ' + resp.status);

  const data = await resp.json();
  const rates = { USD: null, CNY: null, prevUSD: null, prevCNY: null, date: data.Date };

  if (data.Valute && data.Valute.USD) {
    const nominal = data.Valute.USD.Nominal || 1;
    rates.USD = data.Valute.USD.Value / nominal;
    if (data.Valute.USD.Previous != null) {
      rates.prevUSD = data.Valute.USD.Previous / nominal;
    }
  }
  if (data.Valute && data.Valute.CNY) {
    const nominal = data.Valute.CNY.Nominal || 1;
    rates.CNY = data.Valute.CNY.Value / nominal;
    if (data.Valute.CNY.Previous != null) {
      rates.prevCNY = data.Valute.CNY.Previous / nominal;
    }
  }

  if (rates.USD == null && rates.CNY == null) throw new Error('в ответе нет USD/CNY');
  return rates;
}

let refreshing = false;
export async function refreshPrices() {
  if (!session.currentUser || refreshing) return;
  refreshing = true;

  state.isUpdatingPrices = true;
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
        await sleep(150);
      }
    }

    setStatus('Загрузка курсов ЦБ...');
    let cbrPrevRates = { USD: null, CNY: null };
    try {
      const nr = await fetchCbrRates();
      cbrPrevRates = { USD: nr.prevUSD, CNY: nr.prevCNY };

      // prevRates для дневного изменения валютных активов:
      // если у ЦБ есть поле Previous — используем его, иначе старый state.rates
      if (nr.prevUSD != null || nr.prevCNY != null) {
        state.prevRates = {
          USD: nr.prevUSD ?? state.rates.USD ?? null,
          CNY: nr.prevCNY ?? state.rates.CNY ?? null
        };
      } else if (state.rates.date !== nr.date && state.rates.USD != null) {
        state.prevRates = { USD: state.rates.USD, CNY: state.rates.CNY ?? null };
      }

      state.rates = { USD: nr.USD ?? state.rates.USD ?? null, CNY: nr.CNY ?? state.rates.CNY ?? null, date: nr.date };
    } catch (e) { problems.push('Курсы ЦБ: ' + e.message); }

    if (bondAssets.length > 0) {
      let ok = 0;
      for (const asset of bondAssets) {
        const d = bondRaw[asset.id];
        if (!d) continue;
        let fv = asset.type === 'bond' ? 1000 : (asset.type === 'linker' ? (d.faceValue ?? 1000) : (asset.faceValue ?? d.faceValue ?? 1000));
        let rate = 1;
        if (asset.type === 'currency_bond') {
          const cur = asset.bondCurrency || 'USD';
          rate = state.rates[cur];
          if (rate == null) { problems.push(`${asset.ticker}: нет курса ${cur}`); continue; }
        }

        const accrued = d.accruedInt ?? 0;
        const fullPriceRub = (d.price * fv / 100) * rate + accrued;

        // Дневное изменение
        let changePct = null;
        if (!d.priceIsPrev && d.prevPrice) {
          if (asset.type === 'currency_bond') {
            // Для валютных облигаций: (a*b − c*d) / (c*d) × 100,
            // где a, c — цена сегодня и на закрытие вчера (% от номинала),
            // b, d — курс сегодня и вчера.
            const cur = asset.bondCurrency || 'USD';
            const rateToday = state.rates[cur];
            const ratePrev = cbrPrevRates[cur] ?? state.prevRates[cur] ?? rateToday;
            if (rateToday != null && ratePrev != null && ratePrev > 0) {
              const valToday = d.price * rateToday;
              const valPrev = d.prevPrice * ratePrev;
              if (valPrev > 0) {
                changePct = (valToday - valPrev) / valPrev * 100;
              }
            }
          } else {
            changePct = (d.price - d.prevPrice) / d.prevPrice * 100;
          }
        }

        state.lastPrices[asset.id] = {
          price: d.price, prevPriceInPct: d.prevPrice ?? null,
          faceValue: fv, accruedInt: accrued, fullPriceRub, changePct,
          source: d.board + (d.priceIsPrev ? ' (закрытие)' : ''), ts: Date.now()
        };
        ok++;
      }
      summary.push(`облигации ${ok}/${bondAssets.length}`);
    }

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
    state.isUpdatingPrices = false;
    refreshing = false;
    if (btn) btn.disabled = false;
    render();
  }
}
