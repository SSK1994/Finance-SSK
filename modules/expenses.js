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

// Палитра в стиле Google Sheets (контрастная на тёмном фоне)
const YEAR_COLORS = [
  '#EA4335', // 2021 — красный
  '#FBBC04', // 2022 — жёлтый
  '#34A853', // 2023 — зелёный
  '#4285F4', // 2024 — синий
  '#A142F4', // 2025 — фиолетовый
  '#FF6D01', // 2026 — оранжевый
  '#46BDC6',
  '#7CB342',
  '#F06292',
  '#BA68C8',
  '#FF8A65',
  '#90A4AE'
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
    m = { id, year, month, banks: {} };
    state.expenses.months.push(m);
  }
  return m;
}

function ensureAllMonths() {
  let added = false;
  for (let y = 2021; y <= 2026; y++) {
    for (let m = 1; m <= 12; m++) {
      const id = monthKey(y, m);
      if (!state.expenses.months.find(x => x.id === id)) {
        state.expenses.months.push({ id, year: y, month: m, banks: {} });
        added = true;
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

// Безопасный парсер формул: + - * / ( )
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

function getYearCumulative(year) {
  const monthly = getYearMonthlyTotals(year);
  const cum = [];
  let s = 0;
  monthly.forEach(v => { s += v; cum.push(s); });
  return cum;
}

function yearColor(year) {
  const idx = (((year - 2021) % YEAR_COLORS.length) + YEAR_COLORS.length) % YEAR_COLORS.length;
  return YEAR_COLORS[idx];
}

// Красивая шкала Y с "круглыми" шагами (1, 2, 2.5, 5 × 10^n)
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

// ==== Chart state ====
let chartMode = 'monthly';
let enabledYears = new Set();
let knownYears = new Set();

// ==== Click tooltip for charts ====
function initChartTooltip() {
  const container = document.getElementById('expensesChartContainer');
  if (!container) return;
  if (container.dataset.tooltipInit === '1') return;
  container.dataset.tooltipInit = '1';
  container.style.position = 'relative';

  let tooltip = document.getElementById('chartClickTooltip');
  if (!tooltip) {
    tooltip = document.createElement('div');
    tooltip.id = 'chartClickTooltip';
    tooltip.style.cssText = 'position:absolute; background:#2a3a6a; color:#fff; padding:6px 12px; border-radius:6px; font-size:13px; font-weight:600; pointer-events:none; display:none; z-index:10; white-space:nowrap; box-shadow:0 2px 8px rgba(0,0,0,0.4);';
    container.appendChild(tooltip);
  }

  container.addEventListener('click', (e) => {
    const el = e.target.closest('[data-chart-value]');
    if (!el) {
      tooltip.style.display = 'none';
      return;
    }
    const val = el.dataset.chartValue;
    tooltip.textContent = val + ' ₽';
    tooltip.style.display = 'block';

    const contRect = container.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const x = elRect.left - contRect.left + elRect.width / 2;
    const y = elRect.top - contRect.top;

    const tw = tooltip.offsetWidth;
    const th = tooltip.offsetHeight;
    let left = x - tw / 2;
    let top = y - th - 8;
    if (left < 0) left = 0;
    if (left + tw > contRect.width) left = contRect.width - tw;
    if (top < 0) top = elRect.top - contRect.top + elRect.height + 8;

    tooltip.style.left = left + 'px';
    tooltip.style.top = top + 'px';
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
        const hitW = Math.min(8, Math.max(1, bw + 2));
        const hitX = x + bw / 2 - hitW / 2;
        svg += `<rect x="${hitX}" y="${padT}" width="${hitW}" height="${plotH}" fill="transparent" pointer-events="all" data-chart-value="${Math.round(val)}" style="cursor:pointer"></rect>`;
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

// ==== Cumulative chart (сглаживание Catmull-Rom как в Google Sheets) ====
function renderCumulativeChart(container, years) {
  const W = 800, H = 340;
  const padL = 75, padR = 20, padT = 20, padB = 45;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;

  const data = years.map(y => ({ year: y, values: getYearCumulative(y) }));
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

    // Сглаженная кривая Catmull-Rom -> Cubic Bezier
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

        // Ограничиваем, чтобы не уходить ниже 0 и выше макс. значения
        const minY = baseY - plotH;
        const maxY = baseY;
        cp1y = Math.max(minY, Math.min(maxY, cp1y));
        cp2y = Math.max(minY, Math.min(maxY, cp2y));

        path += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
      }
    }

    svg += `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" pointer-events="none" />`;

    pts.forEach((p) => {
      // Большая прозрачная зона для клика + маленькая аккуратная точка
      svg += `<circle cx="${p.x}" cy="${p.y}" r="10" fill="transparent" pointer-events="all" data-chart-value="${Math.round(p.v)}" style="cursor:pointer"></circle>`;
      svg += `<circle cx="${p.x}" cy="${p.y}" r="2.5" fill="${color}" pointer-events="none" />`;
    });
  });

  MONTH_NAMES.forEach((lbl, i) => {
    const x = xPos(i);
    svg += `<text x="${x}" y="${H - 15}" fill="#888" font-size="11.5" text-anchor="middle">${lbl}</text>`;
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

  initChartTooltip();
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

// ==== Comments modal ====
function showCommentsForMonth(monthId) {
  const m = getMonth(monthId);
  if (!m) return;
  const parts = [];
  Object.entries(m.banks || {}).forEach(([bankId, bankData]) => {
    const txt = (bankData.one_time_comment || '').trim();
    if (txt) {
      const bn = BANKS.find(b => b.id === bankId)?.name || bankId;
      parts.push(`<div style="padding: 10px 0; border-bottom: 1px solid #222;"><b>${bn}:</b> ${escapeHtml(txt)}</div>`);
    }
  });
  if (!parts.length) {
    parts.push('<div style="color: #888; padding: 12px 0;">Комментариев нет</div>');
  }

  let overlay = document.getElementById('commentModalOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'commentModalOverlay';
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal">
        <h3 id="commentModalTitle">Комментарии к разовым</h3>
        <div id="commentModalContent" style="max-height: 50vh; overflow-y: auto;"></div>
        <div class="modal-actions">
          <button class="btn" id="commentModalClose">Закрыть</button>
        </div>
      </div>
    `;
    document.body.appendChild(overlay);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) overlay.classList.remove('active');
    });
    overlay.querySelector('#commentModalClose').addEventListener('click', () => {
      overlay.classList.remove('active');
    });
  }
  overlay.querySelector('#commentModalTitle').textContent = `${MONTH_NAMES[m.month - 1]} ${m.year} — разовые траты`;
  overlay.querySelector('#commentModalContent').innerHTML = parts.join('');
  overlay.classList.add('active');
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
    html += `<tr class="year-row" data-year="${year}"><td colspan="14"><span class="year-toggle collapsed">▼</span> ${year}</td></tr>`;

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
        <th></th>
      </tr>
    `;

    const yearMonths = byYear[year].sort((a, b) => a.month - b.month);
    yearMonths.forEach(m => {
      const agg = aggregateMonth(m);
      const sum = calcSum(agg);
      const lmt = calcLMT12(m);

      let hasComment = false;
      Object.values(m.banks || {}).forEach(bankData => {
        if ((bankData.one_time_comment || '').trim()) hasComment = true;
      });

      const oneTimeStyle = hasComment ? 'cursor:pointer; text-decoration: underline dotted;' : '';
      const oneTimeClick = hasComment ? `onclick="event.stopPropagation(); showCommentsForMonth('${m.id}')"` : '';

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
          <td ${oneTimeClick} style="${oneTimeStyle}">${fmt(agg.one_time)}</td>
          <td><button class="btn-icon" onclick="event.stopPropagation(); openBankPickerForMonth('${m.id}')" title="Добавить банк">+</button></td>
        </tr>
      `;
    });
  });

  html += `<tr class="add-month-row"><td colspan="14"><button class="btn-plus-row" onclick="addNextMonth()" title="Добавить следующий месяц">+</button></td></tr>`;
  html += '</tbody></table></div>';
  container.innerHTML = html;

  // Аккордеон для годов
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

export function addNextMonth() {
  ensureExpenses();
  let max = null;
  state.expenses.months.forEach(m => {
    if (!max || m.year > max.year || (m.year === max.year && m.month > max.month)) {
      max = { year: m.year, month: m.month };
    }
  });
  let y, m;
  if (!max) { y = 2021; m = 1; }
  else {
    y = max.year;
    m = max.month + 1;
    if (m > 12) { m = 1; y++; }
  }
  ensureMonth(y, m);
  saveCloudData(true);
  renderExpensesPage();

  setTimeout(() => {
    const row = document.querySelector(`.year-row[data-year="${y}"]`);
    if (row) {
      const toggle = row.querySelector('.year-toggle');
      if (toggle && toggle.classList.contains('collapsed')) {
        row.click();
      }
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, 60);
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

  if (bankIds.length === 0) {
    content.innerHTML = '<div class="empty-state">Пока нет данных. Нажмите «Добавить банк».</div>';
  } else {
    let html = '';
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
    content.innerHTML = html;
  }

  showModal('monthDetailModal');
}

export function deleteCurrentMonth() {
  if (!currentMonthId) return;
  const m = getMonth(currentMonthId);
  if (!m) return;
  if (!confirm(`Удалить весь месяц ${MONTH_NAMES[m.month - 1]} ${m.year}?`)) return;

  state.expenses.months = state.expenses.months.filter(x => x.id !== currentMonthId);
  saveCloudData(true);
  closeModal('monthDetailModal');
  renderExpensesPage();
  currentMonthId = null;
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
    deleteCurrentMonth,
    deleteBank,
    openBankPickerForMonth,
    openBankPickerForCurrentMonth,
    pickBankFromModal,
    closeModal,
    addNextMonth,
    switchExpensesChart,
    toggleChartYear,
    showCommentsForMonth
  });
}
