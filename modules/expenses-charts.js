// expenses-charts.js — все графики и легенда для раздела «Траты»

import { state } from './state.js';
import {
  MONTH_SHORT,
  MONTH_NAMES,
  ensureExpenses,
  monthKey,
  getMonth,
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

const COLOR_PURPLE = '#A142F4';       // как 2026 год на «Тратах по месяцам»
const COLOR_BRIGHT_RED = '#FF3B30';   // «ярко красный» для роста трат > 10%
const COLOR_RED = '#F44336';
const COLOR_GREEN = '#4CAF50';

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
// (вкладка сейчас скрыта, код сохранён)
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
  const sign = v < 0 ? '−' : '';
  if (abs >= 1e6) return sign + (abs / 1e6).toFixed(1).replace('.0', '').replace('.', ',') + ' млн ₽';
  if (abs >= 1e3) return sign + (abs / 1e3).toFixed(0).replace('.0', '') + ' тыс ₽';
  return sign + Math.round(abs).toLocaleString('ru-RU') + ' ₽';
}

function formatMonthsAxis(v, step) {
  const abs = Math.abs(v);
  const sign = v < 0 ? '−' : '';
  if (abs >= 1e6) return sign + (abs / 1e6).toFixed(1).replace('.0', '').replace('.', ',') + ' млн мес.';
  if (step < 1) return sign + abs.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' мес.';
  return sign + Math.round(abs).toLocaleString('ru-RU') + ' мес.';
}

function formatPctAxis(v) {
  const s = v.toLocaleString('ru-RU', { maximumFractionDigits: 1 });
  return s.replace(/-/g, '−') + '%';
}

function fmtPctTooltip(v) {
  const sign = v > 0 ? '+' : (v < 0 ? '−' : '');
  const abs = Math.abs(v);
  return sign + abs.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + '%';
}

function fmtSignedRub(v) {
  const sign = v > 0 ? '+' : (v < 0 ? '−' : '');
  const abs = Math.abs(v);
  return sign + Math.round(abs).toLocaleString('ru-RU') + ' ₽';
}

function fmtSignedMonths(v) {
  const sign = v > 0 ? '+' : (v < 0 ? '−' : '');
  const abs = Math.abs(v);
  return sign + abs.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' мес.';
}

// ==== Chart state ====
let chartMode = 'monthly';
let enabledYears = new Set();
let knownYears = new Set();

let expensesUnit = 'rub';        // 'rub' | 'pct'
let capitalSub = 'rub';          // 'rub' | 'growth_rub_month' | 'growth_rub' | 'growth_pct'
let capitalMonthsSub = 'rub';    // 'rub' | 'growth_months' | 'growth_pct'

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

// ==== Bar chart (monthly, by years) ====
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

// ==== Cumulative chart (скрыт, код сохранён) ====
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

// ==== Data helpers ====
function getMonthByIndex(mi) {
  const year = Math.floor(mi / 12);
  const month = (mi % 12) + 1;
  return getMonth(monthKey(year, month));
}

function getSortedMonths() {
  ensureExpenses();
  return state.expenses.months.slice().sort((a, b) => (a.year - b.year) || (a.month - b.month));
}

function hasExpenses(m) {
  if (!m) return false;
  return calcSum(aggregateMonth(m)) > 0;
}

// LMT строго как в таблице: calcLMT12 (все 11 предыдущих месяцев ненулевые,
// среднее за 12 месяцев). Если LMT в таблице пустой — возвращает null.
function getTableLmt(m) {
  if (!m) return null;
  const v = calcLMT12(m);
  if (v == null || v <= 0) return null;
  return v;
}

function getExpensesRubPoints() {
  const points = [];
  getSortedMonths().forEach(m => {
    if (m.year < 2022) return;
    if (!hasExpenses(m)) return;
    const t = getTableLmt(m);
    if (t == null) return;
    points.push({ year: m.year, month: m.month, value: t, monthIndex: m.year * 12 + (m.month - 1) });
  });
  return points;
}

function getExpensesGrowthPoints() {
  const points = [];
  getSortedMonths().forEach(m => {
    if (m.year < 2022) return;
    if (!hasExpenses(m)) return;
    const mi = m.year * 12 + (m.month - 1);
    const t = getTableLmt(m);
    if (t == null) return;
    const pm = getMonthByIndex(mi - 12);
    const tPrev = getTableLmt(pm);
    if (tPrev == null) return;
    points.push({ year: m.year, month: m.month, value: (t / tPrev - 1) * 100, monthIndex: mi });
  });
  return points;
}

function getCapitalPoints() {
  const points = [];
  getSortedMonths().forEach(m => {
    if (m.year < 2022) return;
    const cap = calcCapital(m);
    if (!cap) return;
    points.push({ year: m.year, month: m.month, value: cap, monthIndex: m.year * 12 + (m.month - 1) });
  });
  return points;
}

// Рост капитала за месяц: K(t)-K(t-1)
function getCapitalGrowthRubMonthPoints() {
  const points = [];
  getSortedMonths().forEach(m => {
    if (m.year < 2022) return;
    const cap = calcCapital(m);
    if (!cap) return;
    const mi = m.year * 12 + (m.month - 1);
    const pm = getMonthByIndex(mi - 1);
    if (!pm) return;
    const capPrev = calcCapital(pm);
    if (!capPrev) return;
    points.push({ year: m.year, month: m.month, value: cap - capPrev, monthIndex: mi });
  });
  return points;
}

// Рост капитала в рублях за год: K(t)-K(t-12)
function getCapitalGrowthRubPoints() {
  const points = [];
  getSortedMonths().forEach(m => {
    if (m.year < 2022) return;
    const cap = calcCapital(m);
    if (!cap) return;
    const mi = m.year * 12 + (m.month - 1);
    const pm = getMonthByIndex(mi - 12);
    if (!pm) return;
    const capPrev = calcCapital(pm);
    if (!capPrev) return;
    points.push({ year: m.year, month: m.month, value: cap - capPrev, monthIndex: mi });
  });
  return points;
}

// Рост капитала в % за год: K(t)/K(t-12)-1
function getCapitalGrowthPctPoints() {
  const points = [];
  getSortedMonths().forEach(m => {
    if (m.year < 2022) return;
    const cap = calcCapital(m);
    if (!cap) return;
    const mi = m.year * 12 + (m.month - 1);
    const pm = getMonthByIndex(mi - 12);
    if (!pm) return;
    const capPrev = calcCapital(pm);
    if (!capPrev) return;
    points.push({ year: m.year, month: m.month, value: (cap / capPrev - 1) * 100, monthIndex: mi });
  });
  return points;
}

function getKmValue(m) {
  if (!m) return null;
  const cap = calcCapital(m);
  if (!cap) return null;
  const t = getTableLmt(m);
  if (t == null) return null;
  return cap / t;
}

function getCapitalMonthsPoints() {
  const points = [];
  getSortedMonths().forEach(m => {
    if (m.year < 2022) return;
    if (!hasExpenses(m)) return;
    const km = getKmValue(m);
    if (km == null) return;
    points.push({ year: m.year, month: m.month, value: km, monthIndex: m.year * 12 + (m.month - 1) });
  });
  return points;
}

// Рост Km в месяцах за год: Km(t)-Km(t-12)
function getKmGrowthMonthsPoints() {
  const points = [];
  getSortedMonths().forEach(m => {
    if (m.year < 2022) return;
    if (!hasExpenses(m)) return;
    const km = getKmValue(m);
    if (km == null) return;
    const mi = m.year * 12 + (m.month - 1);
    const pm = getMonthByIndex(mi - 12);
    if (!pm) return;
    const kmPrev = getKmValue(pm);
    if (kmPrev == null) return;
    points.push({ year: m.year, month: m.month, value: km - kmPrev, monthIndex: mi });
  });
  return points;
}

// Рост Km в % за год: Km(t)/Km(t-12)-1
function getKmGrowthPctPoints() {
  const points = [];
  getSortedMonths().forEach(m => {
    if (m.year < 2022) return;
    if (!hasExpenses(m)) return;
    const km = getKmValue(m);
    if (km == null) return;
    const mi = m.year * 12 + (m.month - 1);
    const pm = getMonthByIndex(mi - 12);
    if (!pm) return;
    const kmPrev = getKmValue(pm);
    if (kmPrev == null || kmPrev <= 0) return;
    points.push({ year: m.year, month: m.month, value: (km / kmPrev - 1) * 100, monthIndex: mi });
  });
  return points;
}

// ==== Year axis helper ====
function yearAxisSvg(pts, xPos, W, H, padL, padR, baseY) {
  if (!pts.length) return '';
  let out = '';
  const minYear = Math.min(...pts.map(p => p.year));
  const maxYear = Math.max(...pts.map(p => p.year));
  for (let y = minYear; y <= maxYear + 1; y++) {
    const mi = y * 12;
    const x = xPos(mi);
    if (x >= padL - 0.5 && x <= W - padR + 0.5) {
      out += `<line x1="${x}" y1="${baseY}" x2="${x}" y2="${baseY + 6}" class="chart-tick" stroke-width="1" />`;
    }
  }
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
    out += `<text x="${cx}" y="${H - 12}" class="chart-year-label" font-size="12" text-anchor="middle">${year}</text>`;
  });
  return out;
}

// ==== Generic line chart ====
function renderLineChart(container, points, opts) {
  const sorted = points.slice().sort((a, b) => a.monthIndex - b.monthIndex);
  if (sorted.length < 2) {
    container.innerHTML = '<div class="chart-empty">Недостаточно данных для отображения</div>';
    return;
  }

  const W = 800, H = 360;
  const padL = 85, padR = 20, padT = 20, padB = 45;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;

  let minVal = Infinity, maxVal = -Infinity;
  sorted.forEach(p => {
    if (p.value < minVal) minVal = p.value;
    if (p.value > maxVal) maxVal = p.value;
  });
  if (opts.includeZero) {
    minVal = Math.min(minVal, 0);
    maxVal = Math.max(maxVal, 0);
  }
  const { min: minRound, max: maxRound, step } = niceScaleRange(minVal, maxVal);

  const minMonth = sorted[0].monthIndex;
  const maxMonth = sorted[sorted.length - 1].monthIndex;
  const range = maxMonth - minMonth || 1;
  const xPos = (mi) => padL + ((mi - minMonth) / range) * plotW;
  const denom = (maxRound - minRound) || 1;
  const yScale = (val) => baseY - ((val - minRound) / denom) * plotH;
  const minY = baseY - plotH;
  const maxY = baseY;

  const pts = sorted.map(p => ({
    x: xPos(p.monthIndex),
    y: yScale(p.value),
    value: p.value,
    year: p.year,
    month: p.month,
    monthIndex: p.monthIndex
  }));

  let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;

  const ticks = Math.max(1, Math.round((maxRound - minRound) / step));
  for (let i = 0; i <= ticks; i++) {
    const val = minRound + step * i;
    const y = yScale(val);
    const label = opts.formatTick(val, step);
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" class="chart-grid-line" stroke-width="1" />`;
    svg += `<text x="${padL - 8}" y="${y + 4}" class="chart-axis-y" font-size="11" text-anchor="end">${label}</text>`;
  }

  if (opts.splitThreshold != null) {
    // Разбиваем кривую по порогу: цвет участка линии определяется тем,
    // выше или ниже порога он проходит (не цветом конечной точки).
    const yThresh = yScale(opts.splitThreshold);
    const classifyY = opts.classifyY;
    const N = 24;
    const poly = [{ x: pts[0].x, y: pts[0].y }];

    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      let cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      let cp2y = p2.y - (p3.y - p1.y) / 6;
      cp1y = Math.max(minY, Math.min(maxY, cp1y));
      cp2y = Math.max(minY, Math.min(maxY, cp2y));

      for (let k = 1; k <= N; k++) {
        const t = k / N;
        const mt = 1 - t;
        const x = mt*mt*mt*p1.x + 3*mt*mt*t*cp1x + 3*mt*t*t*cp2x + t*t*t*p2.x;
        const y = mt*mt*mt*p1.y + 3*mt*mt*t*cp1y + 3*mt*t*t*cp2y + t*t*t*p2.y;
        poly.push({ x, y });
      }
    }

    let currentColor = null;
    let currentPath = '';
    const flush = () => {
      if (currentPath && currentColor) {
        svg += `<path d="${currentPath}" fill="none" stroke="${currentColor}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" pointer-events="none" />`;
      }
      currentPath = '';
      currentColor = null;
    };
    const addSegment = (a, b, color) => {
      if (color !== currentColor) {
        flush();
        currentColor = color;
        currentPath = `M ${a.x} ${a.y}`;
      }
      currentPath += ` L ${b.x} ${b.y}`;
    };

    for (let i = 0; i < poly.length - 1; i++) {
      const A = poly[i];
      const B = poly[i + 1];
      const cA = classifyY(A.y, yThresh);
      const cB = classifyY(B.y, yThresh);
      if (cA === cB) {
        addSegment(A, B, cA);
      } else {
        const dy = B.y - A.y;
        let tCross = dy !== 0 ? (yThresh - A.y) / dy : 0.5;
        tCross = Math.max(0, Math.min(1, tCross));
        const C = { x: A.x + tCross * (B.x - A.x), y: yThresh };
        if (Math.hypot(C.x - A.x, C.y - A.y) > 1e-6) addSegment(A, C, cA);
        if (Math.hypot(B.x - C.x, B.y - C.y) > 1e-6) addSegment(C, B, cB);
      }
    }
    flush();
  } else {
    let path = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i - 1] || pts[i];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2] || p2;
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      let cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      let cp2y = p2.y - (p3.y - p1.y) / 6;
      cp1y = Math.max(minY, Math.min(maxY, cp1y));
      cp2y = Math.max(minY, Math.min(maxY, cp2y));
      path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }
    const color = opts.colorForValue ? opts.colorForValue(0) : COLOR_PURPLE;
    svg += `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" pointer-events="none" />`;
  }

  pts.forEach((p) => {
    const valLabel = opts.formatTooltip(p);
    const monthLabel = MONTH_NAMES[p.month - 1] + ' ' + p.year;
    const tooltipText = monthLabel + '\n' + valLabel;
    const pointColor = opts.colorForPoint ? opts.colorForPoint(p.value) : COLOR_PURPLE;
    svg += `<circle cx="${p.x}" cy="${p.y}" r="12" fill="rgba(0,0,0,0.001)" pointer-events="all" data-chart-value="${tooltipText}" data-anchor-x="${p.x}" data-anchor-y="${p.y}" style="cursor:pointer"></circle>`;
    svg += `<circle cx="${p.x}" cy="${p.y}" r="2.5" fill="${pointColor}" pointer-events="none" />`;
  });

  svg += yearAxisSvg(pts, xPos, W, H, padL, padR, baseY);
  svg += '</svg>';
  container.innerHTML = svg;
}

// ==== Generic bars chart (one bar per month, baseline 0) ====
function renderBarsChart(container, points, opts) {
  const sorted = points.slice().sort((a, b) => a.monthIndex - b.monthIndex);
  if (sorted.length < 2) {
    container.innerHTML = '<div class="chart-empty">Недостаточно данных для отображения</div>';
    return;
  }

  const W = 800, H = 360;
  const padL = 85, padR = 20, padT = 20, padB = 45;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;

  let minVal = Infinity, maxVal = -Infinity;
  sorted.forEach(p => {
    if (p.value < minVal) minVal = p.value;
    if (p.value > maxVal) maxVal = p.value;
  });
  minVal = Math.min(minVal, 0);
  maxVal = Math.max(maxVal, 0);
  const { min: minRound, max: maxRound, step } = niceScaleRange(minVal, maxVal);

  const minMonth = sorted[0].monthIndex;
  const maxMonth = sorted[sorted.length - 1].monthIndex;
  const range = maxMonth - minMonth || 1;
  const xPos = (mi) => padL + ((mi - minMonth) / range) * plotW;
  const denom = (maxRound - minRound) || 1;
  const yScale = (val) => baseY - ((val - minRound) / denom) * plotH;

  const pts = sorted.map(p => ({
    x: xPos(p.monthIndex),
    y: yScale(p.value),
    value: p.value,
    year: p.year,
    month: p.month,
    monthIndex: p.monthIndex
  }));

  const pxPerMonth = plotW / range;
  const barW = Math.max(3, Math.min(24, pxPerMonth * 0.6));
  const yZero = yScale(0);

  let svg = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;

  const ticks = Math.max(1, Math.round((maxRound - minRound) / step));
  for (let i = 0; i <= ticks; i++) {
    const val = minRound + step * i;
    const y = yScale(val);
    const label = opts.formatTick(val, step);
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" class="chart-grid-line" stroke-width="1" />`;
    svg += `<text x="${padL - 8}" y="${y + 4}" class="chart-axis-y" font-size="11" text-anchor="end">${label}</text>`;
  }

  pts.forEach(p => {
    const color = opts.colorForValue(p.value);
    const top = Math.min(p.y, yZero);
    const h = Math.abs(p.y - yZero);
    if (Math.abs(p.value) > 1e-9) {
      svg += `<rect x="${p.x - barW / 2}" y="${top}" width="${barW}" height="${Math.max(0.5, h)}" fill="${color}" rx="2" pointer-events="none"></rect>`;
    }
    const valLabel = opts.formatTooltip(p);
    const monthLabel = MONTH_NAMES[p.month - 1] + ' ' + p.year;
    const tooltipText = monthLabel + '\n' + valLabel;
    const hitW = Math.max(barW + 6, 14);
    svg += `<rect x="${p.x - hitW / 2}" y="${padT}" width="${hitW}" height="${plotH}" fill="rgba(0,0,0,0.001)" pointer-events="all" data-chart-value="${tooltipText}" data-anchor-x="${p.x}" data-anchor-y="${top}" style="cursor:pointer"></rect>`;
  });

  svg += yearAxisSvg(pts, xPos, W, H, padL, padR, baseY);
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

function renderSubtoggle() {
  const el = document.getElementById('expensesChartSubtoggle');
  if (!el) return;
  let html = '';
  if (chartMode === 'expenses_lmt') {
    html += `<button class="chart-tab ${expensesUnit === 'rub' ? 'active' : ''}" onclick="setChartSubmode('expenses_rub')">В рублях</button>`;
    html += `<button class="chart-tab ${expensesUnit === 'pct' ? 'active' : ''}" onclick="setChartSubmode('expenses_pct')">Рост в % за год</button>`;
  } else if (chartMode === 'capital') {
    html += `<button class="chart-tab ${capitalSub === 'rub' ? 'active' : ''}" onclick="setChartSubmode('capital_rub')">В рублях</button>`;
    html += `<button class="chart-tab ${capitalSub === 'growth_rub_month' ? 'active' : ''}" onclick="setChartSubmode('capital_growth_rub_month')">Рост в ₽ за месяц</button>`;
    html += `<button class="chart-tab ${capitalSub === 'growth_rub' ? 'active' : ''}" onclick="setChartSubmode('capital_growth_rub')">Рост в ₽ за год</button>`;
    html += `<button class="chart-tab ${capitalSub === 'growth_pct' ? 'active' : ''}" onclick="setChartSubmode('capital_growth_pct')">Рост в % за год</button>`;
  } else if (chartMode === 'capital_months') {
    html += `<button class="chart-tab ${capitalMonthsSub === 'rub' ? 'active' : ''}" onclick="setChartSubmode('capital_months_rub')">В мес. тратах</button>`;
    html += `<button class="chart-tab ${capitalMonthsSub === 'growth_months' ? 'active' : ''}" onclick="setChartSubmode('capital_months_growth_months')">Рост в мес. тратах за год</button>`;
    html += `<button class="chart-tab ${capitalMonthsSub === 'growth_pct' ? 'active' : ''}" onclick="setChartSubmode('capital_months_growth_pct')">Рост в % за год</button>`;
  }
  el.innerHTML = html;
  el.style.display = html ? '' : 'none';
}

export function renderExpensesChart() {
  const container = document.getElementById('expensesChartContainer');
  const legendEl = document.getElementById('expensesChartLegend');
  if (!container) return;

  document.querySelectorAll('.chart-tab[data-chart]').forEach(t => {
    t.classList.toggle('active', t.dataset.chart === chartMode);
  });
  renderSubtoggle();

  ensureExpenses();

  if (chartMode === 'monthly' || chartMode === 'cumulative') {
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
    return;
  }

  if (legendEl) legendEl.innerHTML = '';

  if (chartMode === 'expenses_lmt') {
    if (expensesUnit === 'rub') {
      renderLineChart(container, getExpensesRubPoints(), {
        includeZero: false,
        colorForValue: () => COLOR_PURPLE,
        colorForPoint: () => COLOR_PURPLE,
        formatTick: (v) => formatMoneyAxis(v),
        formatTooltip: (p) => fmtNum(p.value) + ' ₽'
      });
    } else {
      // > 10% — красный, <= 10% — зелёный
      renderLineChart(container, getExpensesGrowthPoints(), {
        includeZero: true,
        splitThreshold: 10,
        classifyY: (y, yt) => y < yt ? COLOR_BRIGHT_RED : COLOR_GREEN,
        colorForPoint: (v) => v > 10 ? COLOR_BRIGHT_RED : COLOR_GREEN,
        formatTick: (v) => formatPctAxis(v),
        formatTooltip: (p) => fmtPctTooltip(p.value)
      });
    }
  } else if (chartMode === 'capital') {
    if (capitalSub === 'rub') {
      renderLineChart(container, getCapitalPoints(), {
        includeZero: false,
        colorForValue: () => COLOR_PURPLE,
        colorForPoint: () => COLOR_PURPLE,
        formatTick: (v) => formatMoneyAxis(v),
        formatTooltip: (p) => fmtNum(p.value) + ' ₽'
      });
    } else if (capitalSub === 'growth_rub_month') {
      renderBarsChart(container, getCapitalGrowthRubMonthPoints(), {
        colorForValue: (v) => v >= 0 ? COLOR_GREEN : COLOR_RED,
        formatTick: (v) => formatMoneyAxis(v),
        formatTooltip: (p) => fmtSignedRub(p.value)
      });
    } else if (capitalSub === 'growth_rub') {
      renderBarsChart(container, getCapitalGrowthRubPoints(), {
        colorForValue: (v) => v >= 0 ? COLOR_GREEN : COLOR_RED,
        formatTick: (v) => formatMoneyAxis(v),
        formatTooltip: (p) => fmtSignedRub(p.value)
      });
    } else {
      renderLineChart(container, getCapitalGrowthPctPoints(), {
        includeZero: true,
        splitThreshold: 0,
        classifyY: (y, yt) => y <= yt ? COLOR_GREEN : COLOR_RED,
        colorForPoint: (v) => v >= 0 ? COLOR_GREEN : COLOR_RED,
        formatTick: (v) => formatPctAxis(v),
        formatTooltip: (p) => fmtPctTooltip(p.value)
      });
    }
  } else if (chartMode === 'capital_months') {
    if (capitalMonthsSub === 'rub') {
      renderLineChart(container, getCapitalMonthsPoints(), {
        includeZero: false,
        colorForValue: () => COLOR_PURPLE,
        colorForPoint: () => COLOR_PURPLE,
        formatTick: (v, step) => formatMonthsAxis(v, step),
        formatTooltip: (p) => (Math.round(p.value * 10) / 10).toLocaleString('ru-RU') + ' мес.'
      });
    } else if (capitalMonthsSub === 'growth_months') {
      renderBarsChart(container, getKmGrowthMonthsPoints(), {
        colorForValue: (v) => v >= 0 ? COLOR_GREEN : COLOR_RED,
        formatTick: (v, step) => formatMonthsAxis(v, step),
        formatTooltip: (p) => fmtSignedMonths(p.value)
      });
    } else {
      renderLineChart(container, getKmGrowthPctPoints(), {
        includeZero: true,
        splitThreshold: 0,
        classifyY: (y, yt) => y <= yt ? COLOR_GREEN : COLOR_RED,
        colorForPoint: (v) => v >= 0 ? COLOR_GREEN : COLOR_RED,
        formatTick: (v) => formatPctAxis(v),
        formatTooltip: (p) => fmtPctTooltip(p.value)
      });
    }
  }

  initChartClick();
}

export function switchExpensesChart(mode) {
  if (mode === 'capital_rub') { chartMode = 'capital'; capitalSub = 'rub'; }
  else if (mode === 'capital_expenses') { chartMode = 'capital_months'; capitalMonthsSub = 'rub'; }
  else if (mode === 'capital_growth') { chartMode = 'capital'; capitalSub = 'growth_pct'; }
  else chartMode = mode;
  renderExpensesChart();
}

export function setChartSubmode(key) {
  if (key === 'expenses_rub') expensesUnit = 'rub';
  else if (key === 'expenses_pct') expensesUnit = 'pct';
  else if (key === 'capital_rub') capitalSub = 'rub';
  else if (key === 'capital_growth_rub_month') capitalSub = 'growth_rub_month';
  else if (key === 'capital_growth_rub') capitalSub = 'growth_rub';
  else if (key === 'capital_growth_pct') capitalSub = 'growth_pct';
  else if (key === 'capital_months_rub') capitalMonthsSub = 'rub';
  else if (key === 'capital_months_growth_months') capitalMonthsSub = 'growth_months';
  else if (key === 'capital_months_growth_pct') capitalMonthsSub = 'growth_pct';
  renderExpensesChart();
}

export function toggleChartYear(year) {
  if (enabledYears.has(year)) enabledYears.delete(year);
  else enabledYears.add(year);
  renderExpensesChart();
}

// ==== Экспорт в window ====
if (typeof window !== 'undefined') {
  Object.assign(window, {
    switchExpensesChart,
    setChartSubmode,
    toggleChartYear
  });
}
