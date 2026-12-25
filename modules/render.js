import { state, session, getCategoryType } from './state.js';
import { CHART_COLORS, CATEGORY_COLORS } from './config.js';
import { getAssetValue, getAssetPriceRub, getAssetChangePct, calculateTotals } from './calc.js';

export function fmtRub(n) {
  if (n == null || isNaN(n)) return '— ₽';
  return n.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ₽';
}
export function fmtRubCompact(n) {
  if (n == null || isNaN(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 1e6) return (n / 1e6).toFixed(2) + ' млн ₽';
  if (abs >= 1e3) return (n / 1e3).toFixed(1) + ' тыс ₽';
  return Math.round(n) + ' ₽';
}
export function fmtPct(n) { return n == null ? '—' : (n >= 0 ? '+' : '') + n.toFixed(2) + '%'; }
export function fmtPctSimple(n) { return n == null ? '—' : n.toFixed(1) + '%'; }

export function setStatus(t, cls) {
  const el = document.getElementById('statusText');
  if (el) {
    el.textContent = t;
    el.className = 'status' + (cls ? ' ' + cls : '');
  }

  const lt = document.getElementById('loadingText');
  const ls = document.getElementById('loadingScreen');
  if (lt && ls && !ls.classList.contains('hidden')) {
    const firstLine = t.split('\n')[0];
    lt.innerHTML = firstLine + '<span class="loading-dots"></span>';
  }
}

let loadingTimer = null;
export function startLoadingTimer() {
  if (loadingTimer) clearTimeout(loadingTimer);
  loadingTimer = setTimeout(() => {
    const hint = document.getElementById('loadingHint');
    if (hint) hint.classList.remove('hidden');
  }, 10000);
}

function getLatestLMT() {
  if (!state.expenses || !Array.isArray(state.expenses.months)) return 0;
  const months = state.expenses.months;
  if (!months.length) return 0;

  const monthSum = (month) => {
    if (!month || !month.banks) return 0;
    let basic = 0, cashback = 0;
    const basicIds = ['groceries','fastfood','health','home','clothes','transport','utilities','internet'];
    const cashIds = ['cashback','cashback_taxi'];
    Object.values(month.banks).forEach(bank => {
      basicIds.forEach(id => { basic += Number(bank[id]) || 0; });
      cashIds.forEach(id => { cashback += Number(bank[id]) || 0; });
    });
    return basic - cashback;
  };

  let latest = null;
  months.forEach(m => {
    const s = monthSum(m);
    if (s > 0) {
      if (!latest || m.year > latest.year || (m.year === latest.year && m.month > latest.month)) {
        latest = m;
      }
    }
  });
  if (!latest) return 0;

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = new Date(latest.year, latest.month - 1 - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const m = months.find(x => x.id === key);
    if (m) sum += monthSum(m);
  }
  return sum / 12;
}

export function render() {
  const container = document.getElementById('categoriesContainer');
  if (!container) return;
  container.innerHTML = '';

  const isPriceLoading = state.isUpdatingPrices && state.isLoaded;

  if (isPriceLoading) {
    document.getElementById('totalValue').textContent = 'Загрузка...';
    document.getElementById('dailyChange').textContent = '...';
    document.getElementById('dailyChange').className = 'change';
  } else {
    const { total, dailyChange } = calculateTotals();
    document.getElementById('totalValue').textContent = fmtRub(total);
    const changeEl = document.getElementById('dailyChange');
    changeEl.textContent = (dailyChange >= 0 ? '▲ +' : '▼ ') + fmtRub(Math.abs(dailyChange));
    changeEl.className = 'change ' + (dailyChange >= 0 ? 'positive' : 'negative');
  }

  const capInExpEl = document.getElementById('capitalInExpenses');
  if (capInExpEl) {
    if (isPriceLoading) {
      capInExpEl.textContent = '';
    } else {
      const lmt = getLatestLMT();
      const { total } = calculateTotals();
      if (lmt > 0) {
        capInExpEl.textContent = '≈ ' + (total / lmt).toFixed(1) + ' мес. трат';
      } else {
        capInExpEl.textContent = '';
      }
    }
  }

  document.getElementById('ratesInfo').innerHTML =
    `USD: ${state.rates.USD ? state.rates.USD.toFixed(2) + ' ₽' : '—'} &nbsp;|&nbsp; CNY: ${state.rates.CNY ? state.rates.CNY.toFixed(2) + ' ₽' : '—'}`;

  const sortedCategories = [...state.categories].sort((a, b) => {
    const sumA = state.assets.filter(x => x.categoryId === a.id).reduce((s, x) => s + getAssetValue(x), 0);
    const sumB = state.assets.filter(x => x.categoryId === b.id).reduce((s, x) => s + getAssetValue(x), 0);
    return sumB - sumA;
  });

  sortedCategories.forEach(cat => {
    const catAssets = state.assets
      .filter(a => a.categoryId === cat.id)
      .sort((a, b) => getAssetValue(b) - getAssetValue(a));

    let catTotal = 0;
    catAssets.forEach(a => { catTotal += getAssetValue(a); });
    const isOpen = (cat.id === session.activeCategoryId);

    const catEl = document.createElement('div');
    catEl.className = 'category';
    const header = document.createElement('div');
    header.className = 'category-header' + (isOpen ? ' open' : '');
    header.dataset.catId = cat.id;
    header.innerHTML = `
      <span class="name">${cat.name} <span style="color:#666;font-weight:400;font-size:13px">(${catAssets.length})</span></span>
      <div class="header-right">
        <button class="btn-plus" onclick="event.stopPropagation(); openAddAsset('${cat.id}')" title="Добавить актив">+</button>
        <span class="arrow">▼</span>
      </div>`;
    header.addEventListener('click', () => toggleCategory(cat.id));

    const listEl = document.createElement('div');
    listEl.className = 'asset-list' + (isOpen ? ' open' : '');

    catAssets.forEach(asset => {
      const value = getAssetValue(asset);
      const share = (value != null && catTotal > 0) ? (value / catTotal * 100) : null;
      const priceRub = getAssetPriceRub(asset);
      const changePct = getAssetChangePct(asset);
      const changeCls = changePct == null ? '' : (changePct >= 0 ? 'positive' : 'negative');

      const itemEl = document.createElement('div');
      itemEl.className = 'asset-item';
      itemEl.innerHTML = `
        <span class="name">${asset.name || asset.ticker || '—'}</span>
        <span class="qty">${asset.quantity} шт.</span>
        <span class="price"><span class="val">${priceRub != null ? fmtRub(priceRub) : '—'}</span></span>
        <span class="chg ${changeCls}">${changePct != null ? fmtPct(changePct) : '—'}</span>
        <span class="total">${fmtRub(value)}</span>
        <span class="share">${share != null ? fmtPctSimple(share) : '—'}</span>
        <div class="actions">
          <button class="btn-icon" onclick="openEditAsset('${asset.id}')">✏️</button>
          <button class="btn-icon" onclick="deleteAsset('${asset.id}')">🗑️</button>
        </div>`;
      listEl.appendChild(itemEl);
    });

    catEl.appendChild(header);
    catEl.appendChild(listEl);
    container.appendChild(catEl);
  });
  renderPieChart();
}

export function toggleCategory(catId) {
  if (session.activeCategoryId === catId) {
    session.activeCategoryId = null;
    session.chartShowAll = false;
  } else {
    session.activeCategoryId = catId;
    session.chartShowAll = false;
  }
  document.querySelectorAll('.category').forEach(catEl => {
    const h = catEl.querySelector('.category-header');
    const l = catEl.querySelector('.asset-list');
    const open = h.dataset.catId === session.activeCategoryId;
    h.classList.toggle('open', open);
    l.classList.toggle('open', open);
  });
  renderPieChart();
}

export function selectCategoryFromChart(catId) {
  session.activeCategoryId = catId;
  session.chartShowAll = false;
  render();
}

function attachChartButtons(box) {
  const showAllBtn = box.querySelector('#chartShowAllBtn');
  if (showAllBtn) {
    showAllBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      session.chartShowAll = true;
      renderPieChart();
    });
  }
}

// Дневное изменение в рублях: значение × процент / 100
function calcAssetDayChangeRub(asset) {
  const pct = getAssetChangePct(asset);
  if (pct == null) return null;
  return getAssetValue(asset) * pct / 100;
}

// Дневное изменение по классу (сумма по активам). null, если ни у одного актива нет данных
function calcCategoryDayChangeRub(catId) {
  const assets = state.assets.filter(a => a.categoryId === catId);
  let total = 0;
  let hasAny = false;
  assets.forEach(a => {
    const c = calcAssetDayChangeRub(a);
    if (c != null) {
      total += c;
      hasAny = true;
    }
  });
  return hasAny ? total : null;
}

// Форматирование дневного изменения (всегда в тыс. ₽):
// decimals = 0 → целые тысячи (для «Все классы»)
// decimals = 1 → десятые тысячи (внутри категории)
// Малые значения округляются до +0 тыс ₽ / −0 тыс ₽.
function fmtChangeRub(val, decimals = 0) {
  if (val == null) return { text: '', cls: '' };
  const cls = val > 0 ? 'positive' : (val < 0 ? 'negative' : '');
  const sign = val > 0 ? '+' : (val < 0 ? '−' : '');
  const abs = Math.abs(val);

  const thousands = abs / 1000;
  let numStr;
  if (decimals === 0) {
    numStr = Math.round(thousands).toString();
  } else {
    numStr = (Math.round(thousands * 10) / 10).toFixed(1).replace('.', ',');
  }
  return { text: sign + numStr + ' тыс ₽', cls };
}

export function renderPieChart() {
  const box = document.getElementById('pieChartContainer');
  if (!box) return;

  if (state.isUpdatingPrices && state.isLoaded) {
    box.classList.add('hidden');
    return;
  } else {
    box.classList.remove('hidden');
  }

  box.innerHTML = '';
  let items = [];
  let title = '';
  let isCategoryView = false;

  if (session.activeCategoryId && !session.chartShowAll) {
    isCategoryView = true;
    const cat = state.categories.find(c => c.id === session.activeCategoryId);
    title = cat ? cat.name : 'Класс';

    let rawItems = state.assets.filter(a => a.categoryId === session.activeCategoryId)
      .map(a => ({
        name: a.name || a.ticker || '—',
        value: getAssetValue(a),
        changeValue: calcAssetDayChangeRub(a)
      }));

    rawItems = rawItems.filter(x => x.value > 0).sort((a, b) => b.value - a.value);

    items = rawItems.map((item, i) => ({
      ...item,
      color: CHART_COLORS[i % CHART_COLORS.length]
    }));
  } else {
    title = 'Все классы';

    let rawItems = state.categories.map(cat => {
      const sum = state.assets.filter(a => a.categoryId === cat.id).reduce((s, a) => s + getAssetValue(a), 0);
      return {
        id: cat.id,
        name: cat.name,
        value: sum,
        type: getCategoryType(cat),
        changeValue: calcCategoryDayChangeRub(cat.id)
      };
    });

    rawItems = rawItems.filter(x => x.value > 0).sort((a, b) => b.value - a.value);

    items = rawItems.map((item, i) => ({
      ...item,
      color: CATEGORY_COLORS[item.type] || CHART_COLORS[i % CHART_COLORS.length]
    }));
  }

  const total = items.reduce((s, x) => s + x.value, 0);

  let titleHtml = `<div class="pie-chart-title">Распределение: <b>${title}</b>`;
  if (isCategoryView) {
    titleHtml += ` <button class="chart-reset-btn" id="chartShowAllBtn">Показать все классы</button>`;
  }
  titleHtml += ` · Всего: <b>${fmtRubCompact(total)}</b></div>`;

  if (items.length === 0) {
    box.innerHTML = titleHtml + `<div class="empty-chart">Нет данных</div>`;
    attachChartButtons(box);
    return;
  }

  const size = 280, cx = size / 2, cy = size / 2, radius = 116, inner = 68;
  const clickable = !isCategoryView;

  let startAngle = -Math.PI / 2, paths = '';
  items.forEach((item) => {
    const angle = (item.value / total) * Math.PI * 2;
    const endAngle = startAngle + angle;
    const color = item.color;
    const catAttr = clickable && item.id ? ` data-cat-id="${item.id}"` : '';
    const cursorStyle = clickable && item.id ? ` style="cursor:pointer"` : '';

    if (angle >= Math.PI * 2 - 0.0001) {
      paths += `<circle cx="${cx}" cy="${cy}" r="${(radius + inner) / 2}" fill="none" stroke="${color}" stroke-width="${radius - inner}"${catAttr}${cursorStyle} />`;
    } else {
      const x1 = cx + radius * Math.cos(startAngle), y1 = cy + radius * Math.sin(startAngle);
      const x2 = cx + radius * Math.cos(endAngle), y2 = cy + radius * Math.sin(endAngle);
      const x3 = cx + inner * Math.cos(endAngle), y3 = cy + inner * Math.sin(endAngle);
      const x4 = cx + inner * Math.cos(startAngle), y4 = cy + inner * Math.sin(startAngle);
      const large = angle > Math.PI ? 1 : 0;
      paths += `<path d="M ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} L ${x3} ${y3} A ${inner} ${inner} 0 ${large} 0 ${x4} ${y4} Z" fill="${color}"${catAttr}${cursorStyle} />`;
    }
    startAngle = endAngle;
  });

  const svg = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${paths}</svg>`;

  const legend = items.map((item) => {
    const pct = (item.value / total * 100).toFixed(1);
    const clickableClass = clickable && item.id ? ' pie-legend-clickable' : '';
    const catAttr = clickable && item.id ? ` data-cat-id="${item.id}"` : '';
    const chg = fmtChangeRub(item.changeValue, isCategoryView ? 1 : 0);
    const chgHtml = chg.text ? `<span class="legend-change ${chg.cls}">${chg.text}</span>` : `<span class="legend-change"></span>`;
    return `<div class="legend-row${clickableClass}"${catAttr}>
      <span class="legend-color" style="background:${item.color};"></span>
      <span class="legend-name">${item.name}</span>
      <span class="legend-value">${fmtRubCompact(item.value)}</span>
      ${chgHtml}
      <span class="legend-pct">${pct}%</span>
    </div>`;
  }).join('');

  box.innerHTML = `
    ${titleHtml}
    <div class="pie-chart-body">
      <div class="pie-chart-svg-wrap">${svg}</div>
      <div class="pie-chart-legend">${legend}</div>
    </div>`;

  attachChartButtons(box);

  if (clickable) {
    box.querySelectorAll('[data-cat-id]').forEach(el => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        const cid = el.getAttribute('data-cat-id');
        if (cid) selectCategoryFromChart(cid);
      });
    });
  }
}
