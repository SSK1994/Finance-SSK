// expenses-charts.js — все графики и легенда для раздела «Траты»

import { state } from './state.js';
import {
  MONTH_SHORT,
  MONTH_NAMES,
  ensureExpenses,
  monthKey,
  aggregateMonth,
  calcSum,
  calcCapital,
  calcLMT12,
  fmtAxis,
  fmtNum,
  showTooltipAt,
  hideTooltip
} from './expenses-core.js';

const YEAR_COLORS = [
  '#EA4335', '#FBBC04', '#34A853', '#4285F4', '#A142F4', '#FF6D01',
  '#46BDC6', '#7CB342', '#F06292', '#BA68C8', '#FF8A65', '#90A4AE'
];

// ==== Years helpers ====
function getYearsWithData() {
  ensureExpenses();
  return [...new Set(state.expenses.months.map(m => m.year))]
    .filter(y => y >= 2022)
    .sort((a, b) => a - b);
}

function getYearMonthlyTotals(year) {
  ensureExpenses();
  const arr = new Array(12).fill(0);
  for (let m = 1; m <= 12; m++) {
    const id = monthKey(year, m);
    const month = state.expenses.months.find(x => x.id === id);
    if (month) arr[m - 1] = calcSum(aggregateMonth(month));
  }
  return arr;
}

// Накопленные траты — только до последнего месяца с ненулевой «Суммой»
function getYearCumulativeActive(year) {
  const monthly = getYearMonthlyTotals(year);
  let lastIdx = -1;
  for (let i = 11; i >= 0; i--) {
    if (monthly[i] > 0) { lastIdx = i; break; }
  }
  if (lastIdx < 0) return [];
  const cum = [];
  let s = 0;
  for (let i = 0; i <= lastIdx; i++) {
    s += monthly[i];
    cum.push(s);
  }
  return cum;
}

function yearColor(year) {
  const idx = (((year - 2022) % YEAR_COLORS.length) + YEAR_COLORS.length) % YEAR_COLORS.length;
  return YEAR_COLORS[idx];
}

function niceScale(maxVal) {
  if (maxVal <= 0) return { max: 100, step: 25 };
  const rough = maxVal / 5;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const frac = rough / pow;
  let niceFrac;
  if (frac <= 1) niceFrac = 1;
  else if (frac <= 2) niceFrac = 2;
  else if (frac <= 2.5) niceFrac = 2.5;
  else if (frac <= 5) niceFrac = 5;
  else niceFrac = 10;
  const step = niceFrac * pow;
  const max = Math.ceil(maxVal / step) * step;
  return { max, step };
}

function niceScaleRange(minVal, maxVal) {
  if (!isFinite(minVal)) minVal = 0;
  if (!isFinite(maxVal)) maxVal = 100;
  let span = maxVal - minVal;
  if (span <= 0) {
    const base = Math.max(Math.abs(maxVal), 1);
    span = base * 0.1;
    minVal = maxVal - span / 2;
    maxVal = maxVal + span / 2;
  }
  const rough = span / 5;
  const pow = Math.pow(10, Math.floor(Math.log10(rough)));
  const frac = rough / pow;
  let niceFrac;
  if (frac <= 1) niceFrac = 1;
  else if (frac <= 2) niceFrac = 2;
  else if (frac <= 2.5) niceFrac = 2.5;
  else if (frac <= 5) niceFrac = 5;
  else niceFrac = 10;
  const step = niceFrac * pow;
  const min = Math.floor(minVal / step) * step;
  const max = Math.ceil(maxVal / step) * step;
  return { min, max, step };
}

function formatMoneyAxis(v) {
  const abs = Math.abs(v);
  if (abs >= 1e6) return (v / 1e6).toFixed(1).replace('.0', '').replace('.', ',') + ' млн ₽';
  if (abs >= 1e3) return (v / 1e3).toFixed(0).replace('.0', '') + ' тыс ₽';
  return Math.round(v).toLocaleString('ru-RU') + ' ₽';
}

function formatMonthsAxis(v, step) {
  const abs = Math.abs(v);
  if (abs >= 1e6) return (v / 1e6).toFixed(1).replace('.0', '').replace('.', ',') + ' млн мес.';
  if (step < 1) return v.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' мес.';
  return Math.round(v).toLocaleString('ru-RU') + ' мес.';
}

// ==== Chart state ====
let chartMode = 'monthly';
let enabledYears = new Set();
let knownYears = new Set();

// ==== Клик по точке/столбцу ====
function initChartClick() {
  const container = document.getElementById('expensesChartContainer');
  if (!container) return;
  if (container._chartClickBound) return;
  container._chartClickBound = true;

  container.addEventListener('click', (e) => {
    const el = e.target.closest('[data-chart-value]');
    if (!el) {
      hideTooltip();
      return;
    }
    const val = el.dataset.chartValue;
    let clientX = null, clientY = null;
    if (el.dataset.anchorX && el.dataset.anchorY) {
      const svg = container.querySelector('svg');
      if (svg) {
        const pt = svg.createSVGPoint();
        pt.x = parseFloat(el.dataset.anchorX);
        pt.y = parseFloat(el.dataset.anchorY);
        const ctm = svg.getScreenCTM();
        if (ctm) {
          const sp = pt.matrixTransform(ctm);
          clientX = sp.x;
          clientY = sp.y;
        }
      }
    }
    if (clientX == null) {
      const rect = el.getBoundingClientRect();
      clientX = rect.left + rect.width / 2;
      clientY = rect.top;
    }
    showTooltipAt(val, clientX, clientY);
  });
}

// ==== Bar chart ====
function renderBarChart(container, years) {
  const W = 800, H = 340;
  const padL = 75, padR = 20, padT = 20, padB = 45;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;

  const data = years.map(y => ({ year: y, values: getYearMonthlyTotals(y) }));
  let maxVal = 0;
  data.forEach(d => d.values.forEach(v => { if (v > maxVal) maxVal = v; }));
  if (maxVal <= 0) {
    container.innerHTML = '<div class="chart-empty">Нет данных для отображения</div>';
    return;
  }
  const { max: maxRound, step } = niceScale(maxVal);
  const groupW = plotW / 12;
  const barCount = data.length;

  let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;

  const ticks = Math.round(maxRound / step);
  for (let i = 0; i <= ticks; i++) {
    const val = step * i;
    const y = baseY - (val / maxRound) * plotH;
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" class="chart-grid-line" stroke-width="1" />`;
    svg += `<text x="${padL - 8}" y="${y + 4}" class="chart-axis-y" font-size="11" text-anchor="end">${fmtAxis(val)}</text>`;
  }

  data.forEach((d, idx) => {
    const color = yearColor(d.year);
    d.values.forEach((val, mIdx) => {
      const gx = padL + mIdx * groupW;
      const groupInnerW = groupW * 0.8;
      const groupStart = gx + (groupW - groupInnerW) / 2;
      const bw = groupInnerW / barCount - 2;
      const x = groupStart + idx * (bw + 2);
      const h = maxRound > 0 ? (val / maxRound) * plotH : 0;
      const y = baseY - h;
      if (val > 0) {
        svg += `<rect x="${x}" y="${y}" width="${Math.max(1, bw)}" height="${h}" fill="${color}" rx="2" pointer-events="none"></rect>`;
        const hitW = Math.max(10, bw + 4);
        const hitX = x + bw / 2 - hitW / 2;
        svg += `<rect x="${hitX}" y="${padT}" width="${hitW}" height="${plotH}" fill="rgba(0,0,0,0.001)" pointer-events="all" data-chart-value="${fmtNum(val)} ₽" data-anchor-x="${x + bw / 2}" data-anchor-y="${y}" style="cursor:pointer"></rect>`;
      }
    });
  });

  MONTH_SHORT.forEach((lbl, i) => {
    const x = padL + i * groupW + groupW / 2;
    svg += `<text x="${x}" y="${H - 15}" class="chart-axis-label" font-size="12" text-anchor="middle">${lbl}</text>`;
  });
  svg += '</svg>';
  container.innerHTML = svg;
}

// ==== Cumulative chart ====
function renderCumulativeChart(container, years) {
  const W = 800, H = 340;
  const padL = 75, padR = 20, padT = 20, padB = 45;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;

  const data = years.map(y => ({ year: y, values: getYearCumulativeActive(y) }))
    .filter(d => d.values.length > 0);

  let maxVal = 0;
  data.forEach(d => d.values.forEach(v => { if (v > maxVal) maxVal = v; }));
  if (maxVal <= 0) {
    container.innerHTML = '<div class="chart-empty">Нет данных для отображения</div>';
    return;
  }
  const { max: maxRound, step } = niceScale(maxVal);
  let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;

  const ticks = Math.round(maxRound / step);
  for (let i = 0; i <= ticks; i++) {
    const val = step * i;
    const y = baseY - (val / maxRound) * plotH;
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" class="chart-grid-line" stroke-width="1" />`;
    svg += `<text x="${padL - 8}" y="${y + 4}" class="chart-axis-y" font-size="11" text-anchor="end">${fmtAxis(val)}</text>`;
  }

  const xPos = i => padL + (i / 11) * plotW;

  data.forEach(d => {
    const color = yearColor(d.year);
    const pts = d.values.map((v, i) => ({
      x: xPos(i),
      y: baseY - (maxRound > 0 ? (v / maxRound) * plotH : 0),
      v
    }));

    let path = '';
    if (pts.length > 0) {
      path = `M ${pts[0].x} ${pts[0].y}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[i - 1] || pts[i];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[i + 2] || p2;
        const cp1x = p1.x + (p2.x - p0.x) / 6;
        let cp1y = p1.y + (p2.y - p0.y) / 6;
        const cp2x = p2.x - (p3.x - p1.x) / 6;
        let cp2y = p2.y - (p3.y - p1.y) / 6;
        const minY = baseY - plotH;
        const maxY = baseY;
        cp1y = Math.max(minY, Math.min(maxY, cp1y));
        cp2y = Math.max(minY, Math.min(maxY, cp2y));
        path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
      }
    }

    svg += `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" pointer-events="none" />`;

    pts.forEach((p) => {
      svg += `<circle cx="${p.x}" cy="${p.y}" r="12" fill="rgba(0,0,0,0.001)" pointer-events="all" data-chart-value="${fmtNum(p.v)} ₽" data-anchor-x="${p.x}" data-anchor-y="${p.y}" style="cursor:pointer"></circle>`;
      svg += `<circle cx="${p.x}" cy="${p.y}" r="2.5" fill="${color}" pointer-events="none" />`;
    });
  });

  MONTH_SHORT.forEach((lbl, i) => {
    const x = xPos(i);
    svg += `<text x="${x}" y="${H - 15}" class="chart-axis-label" font-size="11.5" text-anchor="middle">${lbl}</text>`;
  });
  svg += '</svg>';
  container.innerHTML = svg;
}

// ==== Capital charts ====
function getCapitalData(mode) {
  ensureExpenses();
  const points = [];
  const sorted = state.expenses.months.slice().sort((a, b) => (a.year - b.year) || (a.month - b.month));
  sorted.forEach(m => {
    if (m.year < 2022) return;
    const cap = calcCapital(m);
    if (cap === 0) return;
    let val = cap;
    if (mode === 'capital_expenses') {
      const lmt = calcLMT12(m);
      if (!lmt) return;
      val = cap / lmt;
    }
    points.push({
      year: m.year,
      month: m.month,
      value: val,
      monthIndex: m.year * 12 + (m.month - 1)
    });
  });
  return points;
}

function renderCapitalChart(container, mode) {
  const points = getCapitalData(mode);
  if (points.length < 2) {
    container.innerHTML = '<div class="chart-empty">Недостаточно данных для отображения</div>';
    return;
  }

  const W = 800, H = 360;
  const padL = 85, padR = 20, padT = 20, padB = 45;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;

  let minVal = Infinity, maxVal = -Infinity;
  points.forEach(p => {
    if (p.value < minVal) minVal = p.value;
    if (p.value > maxVal) maxVal = p.value;
  });
  const { min: minRound, max: maxRound, step } = niceScaleRange(minVal, maxVal);

  const minMonth = points[0].monthIndex;
  const maxMonth = points[points.length - 1].monthIndex;
  const range = maxMonth - minMonth || 1;
  const xPos = (mi) => padL + ((mi - minMonth) / range) * plotW;

  const pts = points.map(p => ({
    x: xPos(p.monthIndex),
    y: baseY - (maxRound > minRound ? ((p.value - minRound) / (maxRound - minRound)) * plotH : 0),
    value: p.value,
    year: p.year,
    month: p.month,
    monthIndex: p.monthIndex
  }));

  const color = mode === 'capital_rub' ? '#00BCD4' : '#FF9800';

  let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;

  const ticks = Math.max(1, Math.round((maxRound - minRound) / step));
  for (let i = 0; i <= ticks; i++) {
    const val = minRound + step * i;
    const y = baseY - (maxRound > minRound ? ((val - minRound) / (maxRound - minRound)) * plotH : 0);
    let label;
    if (mode === 'capital_expenses') {
      label = formatMonthsAxis(val, step);
    } else {
      label = formatMoneyAxis(val);
    }
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" class="chart-grid-line" stroke-width="1" />`;
    svg += `<text x="${padL - 8}" y="${y + 4}" class="chart-axis-y" font-size="11" text-anchor="end">${label}</text>`;
  }

  // Сглаженная кривая Catmull-Rom
  let path = '';
  if (pts.length > 0) {
    path = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      let cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      let cp2y = p2.y - (p3.y - p1.y) / 6;
      const minY = baseY - plotH;
      const maxY = baseY;
      cp1y = Math.max(minY, Math.min(maxY, cp1y));
      cp2y = Math.max(minY, Math.min(maxY, cp2y));
      path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }
  }
  svg += `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" pointer-events="none" />`;

  pts.forEach(p => {
    let valLabel;
    if (mode === 'capital_expenses') {
      valLabel = (Math.round(p.value * 10) / 10).toLocaleString('ru-RU') + ' мес.';
    } else {
      valLabel = fmtNum(p.value) + ' ₽';
    }
    const monthLabel = MONTH_NAMES[p.month - 1] + ' ' + p.year;
    const tooltipText = monthLabel + '\n' + valLabel;
    svg += `<circle cx="${p.x}" cy="${p.y}" r="12" fill="rgba(0,0,0,0.001)" pointer-events="all" data-chart-value="${tooltipText}" data-anchor-x="${p.x}" data-anchor-y="${p.y}" style="cursor:pointer"></circle>`;
    svg += `<circle cx="${p.x}" cy="${p.y}" r="2.5" fill="${color}" pointer-events="none" />`;
  });

  // Засечки на границах календарных годов
  const minYear = Math.min(...pts.map(p => p.year));
  const maxYear = Math.max(...pts.map(p => p.year));
  for (let y = minYear; y <= maxYear + 1; y++) {
    const mi = y * 12; // январь года y
    const x = xPos(mi);
    if (x >= padL - 0.5 && x <= W - padR + 0.5) {
      svg += `<line x1="${x}" y1="${baseY}" x2="${x}" y2="${baseY + 6}" class="chart-tick" stroke-width="1" />`;
    }
  }

  // Годы — по центру каждого года
  const byYear = {};
  pts.forEach(p => {
    if (!byYear[p.year]) byYear[p.year] = [];
    byYear[p.year].push(p);
  });
  Object.keys(byYear).map(Number).sort((a, b) => a - b).forEach(year => {
    const arr = byYear[year];
    const firstX = Math.min(...arr.map(p => p.x));
    const lastX = Math.max(...arr.map(p => p.x));
    const cx = (firstX + lastX) / 2;
    svg += `<text x="${cx}" y="${H - 12}" class="chart-year-label" font-size="12" text-anchor="middle">${year}</text>`;
  });

  svg += '</svg>';
  container.innerHTML = svg;
}

function renderLegend(legendEl, allYears, activeYears) {
  if (!legendEl) return;
  if (!allYears.length) { legendEl.innerHTML = ''; return; }
  let html = '';
  allYears.forEach(year => {
    const color = yearColor(year);
    const active = activeYears.includes(year);
    html += `<div class="chart-legend-item ${active ? '' : 'disabled'}" onclick="toggleChartYear(${year})">
      <span class="chart-legend-color" style="background:${color};"></span>
      <span>${year}</span>
    </div>`;
  });
  legendEl.innerHTML = html;
}

export function renderExpensesChart() {
  const container = document.getElementById('expensesChartContainer');
  const legendEl = document.getElementById('expensesChartLegend');
  if (!container) return;

  document.querySelectorAll('.chart-tab').forEach(t => {
    t.classList.toggle('active', t.dataset.chart === chartMode);
  });

  ensureExpenses();

  if (chartMode === 'capital_rub' || chartMode === 'capital_expenses') {
    if (legendEl) legendEl.innerHTML = '';
    renderCapitalChart(container, chartMode);
    initChartClick();
    return;
  }

  const years = getYearsWithData();
  years.forEach(y => {
    if (!knownYears.has(y)) { knownYears.add(y); enabledYears.add(y); }
  });
  const activeYears = years.filter(y => enabledYears.has(y));

  if (activeYears.length === 0) {
    container.innerHTML = '<div class="chart-empty">Нет данных для отображения (все годы скрыты)</div>';
  } else if (chartMode === 'monthly') {
    renderBarChart(container, activeYears);
  } else {
    renderCumulativeChart(container, activeYears);
  }

  initChartClick();
  renderLegend(legendEl, years, activeYears);
}

export function switchExpensesChart(mode) {
  chartMode = mode;
  renderExpensesChart();
}

export function toggleChartYear(year) {
  if (enabledYears.has(year)) enabledYears.delete(year);
  else enabledYears.add(year);
  renderExpensesChart();
}

// ==== Экспорт в window (то, что вызывается из inline onclick) ====
if (typeof window !== 'undefined') {
  Object.assign(window, {
    switchExpensesChart,
    toggleChartYear
  });
}
