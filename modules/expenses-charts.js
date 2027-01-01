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
  const pow = Math.pow(10, Math.floor(Math.log10(
