import { state, session, uid, getCategoryType } from './state.js';
import { render } from './render.js';
import { saveCloudData } from './firebase.js';
import { refreshPrices } from './moex.js';

export function typeName(type) {
  const names = {
    stock: 'Акции', bond: 'Облигации', currency_bond: 'Валютные облигации',
    linker: 'Линкеры', deposit: 'Вклады', cash: 'Кэш', currency: 'Валюта'
  };
  return names[type] || type;
}

export function openCategoryModal() {
  document.getElementById('categoryNameInput').value = '';
  document.getElementById('categoryTypeSelect').value = 'stock';
  document.getElementById('categoryModal').classList.add('active');
}
export function closeCategoryModal() {
  document.getElementById('categoryModal').classList.remove('active');
}
export function saveCategory() {
  const name = document.getElementById('categoryNameInput').value.trim();
  const type = document.getElementById('categoryTypeSelect').value;
  if (!name) return alert('Введите название');
  state.categories.push({ id: uid(), name, type });
  saveCloudData(true);
  closeCategoryModal();
  render();
}

let editingAssetId = null, currentCategoryId = null;

function getCurrentType() {
  const cat = state.categories.find(c => c.id === currentCategoryId);
  return getCategoryType(cat);
}

function updateAssetFormFields() {
  const type = getCurrentType();
  const depositFields = document.getElementById('depositFields');
  const tickerFields = document.getElementById('tickerFields');
  const currencyBondFields = document.getElementById('currencyBondFields');
  const tickerLabel = document.getElementById('tickerLabel');

  depositFields.classList.toggle('hidden', type !== 'deposit');
  tickerFields.classList.toggle('hidden', type === 'deposit');
  currencyBondFields.classList.toggle('hidden', type !== 'currency_bond');

  if (type === 'bond' || type === 'linker' || type === 'currency_bond') {
    tickerLabel.textContent = 'ISIN';
  } else if (type === 'stock' || type === 'cash') {
    tickerLabel.textContent = 'Тикер (если "1" — просто рубли)';
  }
}

export function openAddAsset(categoryId) {
  editingAssetId = null;
  currentCategoryId = categoryId;
  const cat = state.categories.find(c => c.id === categoryId);
  const type = getCategoryType(cat);

  document.getElementById('assetModalTitle').textContent = 'Новый актив';
  document.getElementById('assetCategoryHint').textContent = 'Класс: ' + (cat?.name || '') + ' · ' + typeName(type);
  document.getElementById('assetNameInput').value = '';
  document.getElementById('assetAmountInput').value = '';
  document.getElementById('assetTickerInput').value = '';
  document.getElementById('assetQtyInput').value = '';
  document.getElementById('assetBondCurrencySelect').value = 'USD';
  document.getElementById('assetFaceValueInput').value = '1000';

  updateAssetFormFields();
  document.getElementById('assetModal').classList.add('active');
}

export function openEditAsset(assetId) {
  const asset = state.assets.find(a => a.id === assetId);
  if (!asset) return;
  editingAssetId = assetId;
  currentCategoryId = asset.categoryId;
  const cat = state.categories.find(c => c.id === asset.categoryId);

  document.getElementById('assetModalTitle').textContent = 'Редактировать';
  document.getElementById('assetCategoryHint').textContent = 'Класс: ' + (cat?.name || '') + ' · ' + typeName(getCategoryType(cat));
  document.getElementById('assetNameInput').value = asset.name || '';
  document.getElementById('assetAmountInput').value = asset.amount ?? '';
  document.getElementById('assetTickerInput').value = asset.ticker || '';
  document.getElementById('assetQtyInput').value = asset.quantity ?? '';
  document.getElementById('assetBondCurrencySelect').value = asset.bondCurrency || 'USD';
  document.getElementById('assetFaceValueInput').value = asset.faceValue ?? 1000;

  updateAssetFormFields();
  document.getElementById('assetModal').classList.add('active');
}

export function closeAssetModal() {
  document.getElementById('assetModal').classList.remove('active');
}

export function saveAsset() {
  const type = getCurrentType();
  const name = document.getElementById('assetNameInput').value.trim();
  if (!name) return alert('Введите название');
  if (!currentCategoryId) return alert('Не выбран класс');

  const newAsset = { id: editingAssetId || uid(), categoryId: currentCategoryId, type, name };

  if (type === 'deposit') {
    const amount = parseFloat(document.getElementById('assetAmountInput').value);
    if (isNaN(amount) || amount < 0) return alert('Введите сумму вклада');
    newAsset.amount = amount;
  } else {
    const ticker = document.getElementById('assetTickerInput').value.trim().toUpperCase();
    const qty = parseFloat(document.getElementById('assetQtyInput').value);
    if (!ticker) return alert('Введите тикер/ISIN');
    if (isNaN(qty) || qty <= 0) return alert('Введите количество');
    newAsset.ticker = ticker;
    newAsset.quantity = qty;

    if (type === 'currency_bond') {
      newAsset.bondCurrency = document.getElementById('assetBondCurrencySelect').value;
      const fv = parseFloat(document.getElementById('assetFaceValueInput').value);
      newAsset.faceValue = isNaN(fv) || fv <= 0 ? 1000 : fv;
    }
  }

  if (editingAssetId) {
    const idx = state.assets.findIndex(a => a.id === editingAssetId);
    if (idx !== -1) state.assets[idx] = newAsset;
  } else state.assets.push(newAsset);

  saveCloudData(true);
  closeAssetModal();
  render();
  refreshPrices();
}

export function deleteAsset(assetId) {
  if (!confirm('Удалить актив?')) return;
  state.assets = state.assets.filter(a => a.id !== assetId);
  delete state.lastPrices[assetId];
  saveCloudData(true);
  render();
}

export function exportData() {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `finance-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}