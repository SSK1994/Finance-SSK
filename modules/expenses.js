import { state } from './state.js';
import { saveCloudData } from './firebase.js';

export const BANKS = [
  { id: 'sber', name: 'Сбер' },
  { id: 'vtb', name: 'ВТБ' },
  { id: 'alfa', name: 'Альфа' },
  { id: 'tbank', name: 'Т-банк' },
  { id: 'sber_olya', name: 'Сбер Оля' },
  { id: 'vtb_olya', name: 'ВТБ Оля' },
  { id: 'tbank_olya', name: 'Т-банк Оля' },
  { id: 'ozon', name: 'Ozon' },
  { id: 'ozon_olya', name: 'Ozon Оля' },
  { id: 'wb', name: 'WB' },
  { id: 'cash', name: 'Наличные' }
];

export const ACCOUNTS = [
  { id: 'acc_vtb_broker', name: 'ВТБ брокерский' },
  { id: 'acc_sber_iis', name: 'Сбер ИИС' },
  { id: 'acc_vtb_iis_olya', name: 'ВТБ ИИС Оля' },
  { id: 'acc_sber_broker_olya', name: 'Сбер брокерский Оля' },
  { id: 'acc_sber', name: 'Сбер' },
  { id: 'acc_vtb', name: 'ВТБ' },
  { id: 'acc_tbank', name: 'Т-банк' },
  { id: 'acc_alfa', name: 'Альфа-банк' },
  { id: 'acc_sber_olya', name: 'Сбер Оля' },
  { id: 'acc_vtb_olya', name: 'ВТБ Оля' },
  { id: 'acc_tbank_olya', name: 'Т-банк Оля' },
  { id: 'acc_cash', name: 'Наличные' }
];

export const EXPENSE_CATEGORIES = [
  { id: 'groceries', name: 'Супермаркеты' },
  { id: 'fastfood', name: 'Фастфуд' },
  { id: 'health', name: 'Здоровье' },
  { id: 'home', name: 'Для дома' },
  { id: 'clothes', name: 'Одежда' },
  { id: 'transport', name: 'Транспорт' },
  { id: 'utilities', name: 'Коммунальные' },
  { id: 'internet', name: 'Интернет' },
  { id: 'cashback', name: 'Кешбэк' },
  { id: 'cashback_taxi', name: 'Кэшбэк такси' },
  { id: 'one_time', name: 'Разовые', hasComment: true }
];

export const MONTH_NAMES = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

const MONTH_SHORT = ['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'];

const YEAR_COLORS = [
  '#EA4335', '#FBBC04', '#34A853', '#4285F4', '#A142F4', '#FF6D01',
  '#46BDC6', '#7CB342', '#F06292', '#BA68C8', '#FF8A65', '#90A4AE'
];

// ==== Helpers ====
function ensureExpenses() {
  if (!state.expenses) state.expenses = { months: [] };
  if (!state.expenses.months) state.expenses.months = [];
}

function monthKey(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function getMonth(id) {
  ensureExpenses();
  return state.expenses.months.find(m => m.id === id);
}

function ensureMonth(year, month) {
  ensureExpenses();
  const id = monthKey(year, month);
  let m = state.expenses.months.find(x => x.id === id);
  if (!m) {
    m = { id, year, month, banks: {}, accounts: {} };
    state.expenses.months.push(m);
  }
  if (!m.accounts) m.accounts = {};
  return m;
}

function ensureAllMonths() {
  let added = false;
  for (let y = 2021; y <= 2027; y++) {
    for (let m = 1; m <= 12; m++) {
      const id = monthKey(y, m);
      let existing = state.expenses.months.find(x => x.id === id);
      if (!existing) {
        state.expenses.months.push({ id, year: y, month: m, banks: {}, accounts: {} });
        added = true;
      } else if (!existing.accounts) {
        existing.accounts = {};
      }
    }
  }
  return added;
}

function aggregateMonth(month) {
  const result = {
    groceries: 0, fastfood: 0, health: 0, home: 0, clothes: 0,
    transport: 0, utilities: 0, internet: 0,
    cashback: 0, cashback_taxi: 0, one_time: 0
  };
  if (month.banks) {
    Object.values(month.banks).forEach(bank => {
      Object.keys(result).forEach(cat => {
        result[cat] += Number(bank[cat]) || 0;
      });
    });
  }
  return result;
}

function calcCapital(month) {
  if (!month || !month.accounts) return 0;
  return Object.values(month.accounts).reduce((s, v) => s + (Number(v) || 0), 0);
}

function calcSum(agg) {
  return agg.groceries + agg.fastfood + agg.health + agg.home + agg.clothes +
         agg.transport + agg.utilities + agg.internet -
         (agg.cashback + agg.cashback_taxi);
}

function calcLMT12(month) {
  ensureExpenses();
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const d = new Date(month.year, month.month - 1 - i, 1);
    const id = monthKey(d.getFullYear(), d.getMonth() + 1);
    const m = state.expenses.months.find(x => x.id === id);
    if (m) sum += calcSum(aggregateMonth(m));
  }
  return sum / 12;
}

function fmt(n) {
  if (!n) return '';
  return Math.round(n).toLocaleString('ru-RU');
}
function fmtAxis(n) {
  return Math.round(Number(n) || 0).toLocaleString('ru-RU') + ' ₽';
}
function fmtNum(n) {
  return Math.round(Number(n) || 0).toLocaleString('ru-RU');
}
function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}
function showModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('active');
}
function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('active');
}

// ==== Глобальный тултип ====
function getTooltip() {
  let t = document.getElementById('globalChartTooltip');
  if (!t) {
    t = document.createElement('div');
    t.id = 'globalChartTooltip';
    t.style.cssText = 'position:fixed; background:#2a3a6a; color:#fff; padding:8px 14px; border-radius:8px; font-size:13px; font-weight:600; pointer-events:none; display:none; z-index:9999; white-space:pre-line; max-width:320px; box-shadow:0 2px 10px rgba(0,0,0,0.5); line-height:1.5;';
    document.body.appendChild(t);
  }
  return t;
}

function showTooltipAt(text, clientX, clientY) {
  const t = getTooltip();
  t.textContent = text;
  t.style.display = 'block';
  const tw = t.offsetWidth;
  const th = t.offsetHeight;
  let left = clientX - tw / 2;
  let top = clientY - th - 8;
  if (left < 8) left = 8;
  if (left + tw > window.innerWidth - 8) left = window.innerWidth - tw - 8;
  if (top < 8) top = clientY + 12;
  if (top + th > window.innerHeight - 8) top = clientY - th - 8;
  t.style.left = left + 'px';
  t.style.top = top + 'px';
}

function hideTooltip() {
  const t = document.getElementById('globalChartTooltip');
  if (t) t.style.display = 'none';
}

document.addEventListener('click', (e) => {
  const isChartClick = e.target.closest('#expensesChartContainer') && e.target.closest('[data-chart-value]');
  const isCommentClick = e.target.closest('.one-time-cell') && e.target.closest('.one-time-cell').dataset.comment;
  if (!isChartClick && !isCommentClick) {
    hideTooltip();
  }
});

// ==== Формулы ====
function parseFormula(input) {
  if (input == null) return 0;
  let s = String(input).trim();
  if (s === '') return 0;
  s = s.replace(/,/g, '.').replace(/\s+/g, '');
  if (!/^[0-9+\-*/().]+$/.test(s)) return null;
  let pos = 0;

  function parseExpression() {
    let value = parseTerm();
    if (value === null) return null;
    while (pos < s.length && (s[pos] === '+' || s[pos] === '-')) {
      const op = s[pos++];
      const rhs = parseTerm();
      if (rhs === null) return null;
      value = op === '+' ? value + rhs : value - rhs;
    }
    return value;
  }
  function parseTerm() {
    let value = parseFactor();
    if (value === null) return null;
    while (pos < s.length && (s[pos] === '*' || s[pos] === '/')) {
      const op = s[pos++];
      const rhs = parseFactor();
      if (rhs === null) return null;
      if (op === '*') value *= rhs;
      else {
        if (rhs === 0) return null;
        value /= rhs;
      }
    }
    return value;
  }
  function parseFactor() {
    if (s[pos] === '+') { pos++; return parseFactor(); }
    if (s[pos] === '-') { pos++; const v = parseFactor(); return v === null ? null : -v; }
    if (s[pos] === '(') {
      pos++;
      const v = parseExpression();
      if (v === null) return null;
      if (s[pos] !== ')') return null;
      pos++;
      return v;
    }
    let start = pos;
    while (pos < s.length && /[0-9.]/.test(s[pos])) pos++;
    if (start === pos) return null;
    const num = parseFloat(s.slice(start, pos));
    return isFinite(num) ? num : null;
  }
  const result = parseExpression();
  if (result === null || pos !== s.length) return null;
  return result;
}

// ==== Years helpers ====
function getYearsWithData() {
  ensureExpenses();
  return [...new Set(state.expenses.months.map(m => m.year))].sort((a, b) => a - b);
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

// НОВОЕ: накопленные траты только до последнего месяца с ненулевой «Суммой»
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
  const idx = (((year - 2021) % YEAR_COLORS.length) + YEAR_COLORS.length) % YEAR_COLORS.length;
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

// НОВОЕ: шкала от минимума до максимума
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

// ==== Инициализация обработчика клика по графику ====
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
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#2a2a4a" stroke-width="1" />`;
    svg += `<text x="${padL - 8}" y="${y + 4}" fill="#888" font-size="11" text-anchor="end">${fmtAxis(val)}</text>`;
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
    svg += `<text x="${x}" y="${H - 15}" fill="#888" font-size="12" text-anchor="middle">${lbl}</text>`;
  });
  svg += '</svg>';
  container.innerHTML = svg;
}

// ==== Cumulative chart (только до последнего ненулевого месяца) ====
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
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#2a2a4a" stroke-width="1" />`;
    svg += `<text x="${padL - 8}" y="${y + 4}" fill="#888" font-size="11" text-anchor="end">${fmtAxis(val)}</text>`;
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
    svg += `<text x="${x}" y="${H - 15}" fill="#888" font-size="11.5" text-anchor="middle">${lbl}</text>`;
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
    const cap = calcCapital(m);
    if (cap === 0) return;
    let val = cap;
    if (mode === 'capital_expenses') {
      const lmt = calcLMT12(m);
      if (lmt === 0) return;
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
  const padL = 85, padR = 20, padT = 20, padB = 60;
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
    svg += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#2a2a4a" stroke-width="1" />`;
    svg += `<text x="${padL - 8}" y="${y + 4}" fill="#888" font-size="11" text-anchor="end">${label}</text>`;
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
    svg += `<circle cx="${p.x}" cy="${p.y}" r="12" fill="rgba(0,0,0,0.001)" pointer-events="all" data-chart-value="${valLabel}" data-anchor-x="${p.x}" data-anchor-y="${p.y}" style="cursor:pointer"></circle>`;
    svg += `<circle cx="${p.x}" cy="${p.y}" r="2.5" fill="${color}" pointer-events="none" />`;
  });

  // Подписи месяцев для каждой точки
  pts.forEach(p => {
    svg += `<text x="${p.x}" y="${H - 35}" fill="#888" font-size="10" text-anchor="middle">${MONTH_SHORT[p.month - 1]}</text>`;
  });

  // Годы — по центру каждого года
  const byYear = {};
  pts.forEach(p => {
    if (!byYear[p.year]) byYear[p.year] = [];
    byYear[p.year].push(p);
  });
  Object.keys(byYear).forEach(year => {
    const arr = byYear[year];
    const firstX = Math.min(...arr.map(p => p.x));
    const lastX = Math.max(...arr.map(p => p.x));
    const cx = (firstX + lastX) / 2;
    svg += `<text x="${cx}" y="${H - 12}" fill="#aaa" font-size="12" text-anchor="middle">${year}</text>`;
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

// ==== Tooltip комментариев к «Разовым» ====
function showCommentTooltipForCell(cell) {
  const text = cell.dataset.comment;
  if (!text) {
    hideTooltip();
    return;
  }
  const rect = cell.getBoundingClientRect();
  showTooltipAt(text, rect.left + rect.width / 2, rect.bottom + 8);
}

// ==== Render table ====
export function renderExpensesPage() {
  ensureExpenses();
  const addedMonths = ensureAllMonths();
  if (addedMonths && state.isLoaded) saveCloudData(true);

  const container = document.getElementById('expensesContainer');
  if (!container) return;
  container.innerHTML = '';

  const byYear = {};
  state.expenses.months.forEach(m => {
    if (!byYear[m.year]) byYear[m.year] = [];
    byYear[m.year].push(m);
  });
  const years = Object.keys(byYear).map(Number).sort((a, b) => a - b);

  let html = `
    <div class="expenses-table-wrap">
      <table class="expenses-table">
        <tbody>
  `;

  years.forEach(year => {
    html += `<tr class="year-row" data-year="${year}"><td colspan="15"><span class="year-toggle collapsed">▼</span> ${year}</td></tr>`;

    html += `
      <tr class="category-header-row" data-year="${year}" style="display:none">
        <th style="text-align:left">Период</th>
        <th>Супермаркеты</th>
        <th>Фастфуд</th>
        <th>Здоровье</th>
        <th>Для дома</th>
        <th>Одежда</th>
        <th>Транспорт</th>
        <th>Коммунальные</th>
        <th>Интернет</th>
        <th>Кешбэк</th>
        <th>Сумма</th>
        <th>LMT 12 мес.</th>
        <th>Разовые</th>
        <th>Капитал</th>
      </tr>
    `;

    const yearMonths = byYear[year].sort((a, b) => a.month - b.month);
    yearMonths.forEach(m => {
      const agg = aggregateMonth(m);
      const sum = calcSum(agg);
      const lmt = calcLMT12(m);
      const cap = calcCapital(m);

      const comments = [];
      Object.values(m.banks || {}).forEach(bankData => {
        const txt = (bankData.one_time_comment || '').trim();
        if (txt) comments.push(txt);
      });
      const commentText = comments.join('\n');
      const hasComment = comments.length > 0;
      const commentAttr = hasComment ? `data-comment="${escapeHtml(commentText)}"` : '';
      const commentClick = `onclick="event.stopPropagation(); showCommentTooltipForCell(this)"`;
      const oneTimeStyle = hasComment ? 'cursor:pointer; text-decoration: underline dotted;' : '';

      html += `
        <tr class="month-row" data-month-id="${m.id}" data-year="${year}" style="display:none">
          <td>${MONTH_NAMES[m.month - 1]}</td>
          <td>${fmt(agg.groceries)}</td>
          <td>${fmt(agg.fastfood)}</td>
          <td>${fmt(agg.health)}</td>
          <td>${fmt(agg.home)}</td>
          <td>${fmt(agg.clothes)}</td>
          <td>${fmt(agg.transport)}</td>
          <td>${fmt(agg.utilities)}</td>
          <td>${fmt(agg.internet)}</td>
          <td>${fmt(agg.cashback + agg.cashback_taxi)}</td>
          <td class="total-cell">${fmt(sum)}</td>
          <td>${fmt(lmt)}</td>
          <td class="one-time-cell" ${commentAttr} ${commentClick} style="${oneTimeStyle}">${fmt(agg.one_time)}</td>
          <td class="capital-cell">${fmt(cap)}</td>
        </tr>
      `;
    });
  });

  html += '</tbody></table></div>';
  container.innerHTML = html;

  container.querySelectorAll('.year-row').forEach(row => {
    row.addEventListener('click', () => {
      const year = row.dataset.year;
      const toggle = row.querySelector('.year-toggle');
      const wasCollapsed = toggle.classList.contains('collapsed');

      container.querySelectorAll('.year-row').forEach(yr => {
        yr.querySelector('.year-toggle').classList.add('collapsed');
        const yrYear = yr.dataset.year;
        container.querySelectorAll(`.month-row[data-year="${yrYear}"], .category-header-row[data-year="${yrYear}"]`).forEach(tr => {
          tr.style.display = 'none';
        });
      });

      if (wasCollapsed) {
        toggle.classList.remove('collapsed');
        container.querySelectorAll(`.month-row[data-year="${year}"], .category-header-row[data-year="${year}"]`).forEach(tr => {
          tr.style.display = '';
        });
      }
    });
  });

  container.querySelectorAll('.month-row').forEach(row => {
    row.addEventListener('click', () => openMonthDetail(row.dataset.monthId));
  });

  renderExpensesChart();
}

// ==== Month detail ====
let currentMonthId = null;

export function openMonthDetail(monthId) {
  const m = getMonth(monthId);
  if (!m) return;
  currentMonthId = monthId;
  document.getElementById('monthDetailTitle').textContent = `${MONTH_NAMES[m.month - 1]} ${m.year}`;

  const content = document.getElementById('monthDetailContent');
  const bankIds = Object.keys(m.banks || {});
  const capitalTotal = calcCapital(m);

  let html = '';

  // Строка «Капитал»
  html += `
    <div class="bank-entry capital-entry">
      <div class="bank-info" onclick="openAccountsFormForCurrentMonth()">
        <span class="bank-name">💰 Капитал (счета)</span>
        <span class="bank-total">${capitalTotal ? fmt(capitalTotal) + ' ₽' : '0 ₽'}</span>
      </div>
      ${capitalTotal ? `<button class="btn-icon delete-bank-btn" onclick="deleteCapital('${monthId}')" title="Очистить капитал">🗑️</button>` : ''}
    </div>
  `;

  if (bankIds.length === 0) {
    html += '<div class="empty-state" style="padding: 12px 0;">Траты не внесены</div>';
  } else {
    bankIds.forEach(bankId => {
      const bankData = m.banks[bankId];
      const bankName = BANKS.find(b => b.id === bankId)?.name || bankId;
      const bankSum = EXPENSE_CATEGORIES.reduce((s, c) => s + (Number(bankData[c.id]) || 0), 0);
      html += `
        <div class="bank-entry">
          <div class="bank-info" onclick="openBankForm('${monthId}', '${bankId}', true)">
            <span class="bank-name">${bankName}</span>
            <span class="bank-total">${fmt(bankSum)} ₽</span>
          </div>
          <button class="btn-icon delete-bank-btn" onclick="deleteBank('${monthId}', '${bankId}')" title="Удалить">🗑️</button>
        </div>
      `;
    });
  }

  content.innerHTML = html;
  showModal('monthDetailModal');
}

export function deleteCapital(monthId) {
  const m = getMonth(monthId);
  if (!m) return;
  if (!confirm('Очистить капитал за этот месяц?')) return;
  m.accounts = {};
  saveCloudData(true);
  renderExpensesPage();
  openMonthDetail(monthId);
}

export function deleteBank(monthId, bankId) {
  const m = getMonth(monthId);
  if (!m || !m.banks) return;
  const bankName = BANKS.find(b => b.id === bankId)?.name || bankId;
  if (!confirm(`Удалить данные банка "${bankName}"?`)) return;

  delete m.banks[bankId];
  saveCloudData(true);
  renderExpensesPage();
  openMonthDetail(monthId);
}

// ==== Bank picker ====
let pickerMonthId = null;
let pickerReturnToDetail = false;

export function openBankPickerForMonth(monthId, returnToDetail = false) {
  pickerMonthId = monthId;
  pickerReturnToDetail = returnToDetail;

  const content = document.getElementById('bankPickerContent');
  let html = '<div class="bank-grid">';
  BANKS.forEach(bank => {
    html += `<button class="bank-pick-btn" onclick="pickBankFromModal('${bank.id}')">${bank.name}</button>`;
  });
  html += '</div>';
  content.innerHTML = html;
  showModal('bankPickerModal');
}

export function openBankPickerForCurrentMonth() {
  if (!currentMonthId) return;
  openBankPickerForMonth(currentMonthId, true);
}

export function pickBankFromModal(bankId) {
  closeModal('bankPickerModal');
  if (!pickerMonthId) return;
  openBankForm(pickerMonthId, bankId, pickerReturnToDetail);
}

// ==== Accounts form ====
export function openAccountsFormForCurrentMonth() {
  if (!currentMonthId) return;
  const m = getMonth(currentMonthId);
  if (!m) return;

  const accountsData = m.accounts || {};

  let html = '';
  ACCOUNTS.forEach(acc => {
    const val = accountsData[acc.id];
    const displayVal = (val === undefined || val === null || val === 0 || val === '') ? '' : val;
    html += `
      <label>${acc.name}</label>
      <input type="text" inputmode="decimal" data-account="${acc.id}" value="${displayVal}" placeholder="0">
    `;
  });

  document.getElementById('accountsModalTitle').textContent = `Активы на счетах — ${MONTH_NAMES[m.month - 1]} ${m.year}`;
  document.getElementById('accountsModalContent').innerHTML = html;
  showModal('accountsModal');
}

export function saveAccountsForm() {
  if (!currentMonthId) return;
  const m = getMonth(currentMonthId);
  if (!m) return;

  const content = document.getElementById('accountsModalContent');
  const accounts = {};
  let hasError = false;

  content.querySelectorAll('input[data-account]').forEach(inp => {
    const accId = inp.dataset.account;
    const raw = inp.value;
    const val = parseFormula(raw);
    if (val === null) {
      const accName = ACCOUNTS.find(a => a.id === accId)?.name || accId;
      alert(`Некорректная сумма в поле "${accName}": ${raw}`);
      hasError = true;
      return;
    }
    if (val !== 0) accounts[accId] = val;
  });

  if (hasError) return;

  m.accounts = accounts;
  saveCloudData(true);
  closeModal('accountsModal');
  renderExpensesPage();
  openMonthDetail(currentMonthId);
}

// ==== Bank form ====
let editingMonthId = null;
let editingBankId = null;
let bankReturnToDetail = false;

export function openBankForm(monthId, bankId, returnToDetail = false) {
  const m = getMonth(monthId);
  if (!m) return;

  editingMonthId = monthId;
  editingBankId = bankId;
  bankReturnToDetail = returnToDetail;

  const bankData = m.banks?.[bankId] || {};
  const bankName = BANKS.find(b => b.id === bankId)?.name || bankId;
  const monthTitle = `${MONTH_NAMES[m.month - 1]} ${m.year}`;
  document.getElementById('bankFormTitle').textContent = `${bankName} — ${monthTitle}`;

  let html = '';
  EXPENSE_CATEGORIES.forEach(cat => {
    const val = bankData[cat.id];
    const displayVal = (val === undefined || val === null || val === 0 || val === '') ? '' : val;
    html += `
      <label>${cat.name}</label>
      <input type="text" inputmode="decimal" data-cat="${cat.id}" value="${displayVal}" placeholder="0">
    `;
    if (cat.hasComment) {
      html += `
        <label>Комментарий к разовым</label>
        <input type="text" data-comment="one_time" value="${escapeHtml(bankData.one_time_comment || '')}" placeholder="Например: Ремонт машины">
      `;
    }
  });
  document.getElementById('bankFormContent').innerHTML = html;
  showModal('bankFormModal');
}

export function saveBankForm() {
  if (!editingMonthId || !editingBankId) return;
  const m = getMonth(editingMonthId);
  if (!m) return;

  const form = document.getElementById('bankFormContent');
  const data = {};
  let hasError = false;

  form.querySelectorAll('input[data-cat]').forEach(inp => {
    const catId = inp.dataset.cat;
    const raw = inp.value;
    const val = parseFormula(raw);
    if (val === null) {
      const catName = EXPENSE_CATEGORIES.find(c => c.id === catId)?.name || catId;
      alert(`Некорректная формула в категории "${catName}": ${raw}`);
      hasError = true;
      return;
    }
    data[catId] = val;
  });

  if (hasError) return;

  form.querySelectorAll('input[data-comment]').forEach(inp => {
    data[inp.dataset.comment + '_comment'] = inp.value;
  });

  if (!m.banks) m.banks = {};
  m.banks[editingBankId] = data;

  saveCloudData(true);
  closeModal('bankFormModal');
  renderExpensesPage();

  const returnMonthId = editingMonthId;
  const returnToDetail = bankReturnToDetail;
  editingMonthId = null;
  editingBankId = null;
  bankReturnToDetail = false;

  if (returnToDetail) {
    openMonthDetail(returnMonthId);
  } else {
    closeModal('monthDetailModal');
  }
}

document.querySelectorAll('.modal-overlay').forEach(overlay => {
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) overlay.classList.remove('active');
  });
});

// ==== Экспорт в window ====
if (typeof window !== 'undefined') {
  Object.assign(window, {
    openMonthDetail,
    openBankForm,
    saveBankForm,
    deleteCapital,
    deleteBank,
    openBankPickerForMonth,
    openBankPickerForCurrentMonth,
    pickBankFromModal,
    closeModal,
    switchExpensesChart,
    toggleChartYear,
    showCommentTooltipForCell,
    openAccountsFormForCurrentMonth,
    saveAccountsForm
  });
}
