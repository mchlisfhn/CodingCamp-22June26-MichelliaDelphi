/**
 * Expense & Budget Visualizer
 * Vanilla JS — LocalStorage — Chart.js
 * Features: custom categories, monthly summary, sort transactions
 */

// ─── Storage Keys ────────────────────────────────────────────────────────────
const STORAGE_KEY      = 'budget_visualizer_transactions';
const CATEGORIES_KEY   = 'budget_visualizer_categories';

// ─── Built-in categories ─────────────────────────────────────────────────────
const BUILTIN_CATEGORIES = [
  { name: 'Food',      icon: '🍔', color: '#f97316' },
  { name: 'Transport', icon: '🚗', color: '#3b82f6' },
  { name: 'Fun',       icon: '🎉', color: '#a855f7' },
];

// Palette for auto-assigning colors to new custom categories
const CUSTOM_COLOR_PALETTE = [
  '#10b981', '#f43f5e', '#0ea5e9', '#eab308',
  '#64748b', '#84cc16', '#ec4899', '#14b8a6',
];

// ─── State ───────────────────────────────────────────────────────────────────
let transactions   = loadTransactions();
let customCategories = loadCustomCategories();   // [{ name, icon, color }]
let sortMode       = 'date';                      // 'date' | 'amount-desc' | 'amount-asc' | 'category'
let chart          = null;

// ─── Derived helpers ──────────────────────────────────────────────────────────
function allCategories() {
  return [...BUILTIN_CATEGORIES, ...customCategories];
}

function getCategoryMeta(name) {
  return allCategories().find(c => c.name === name) || { name, icon: '📦', color: '#9ca3af' };
}

// ─── DOM References ──────────────────────────────────────────────────────────
const form               = document.getElementById('expenseForm');
const itemNameInput      = document.getElementById('itemName');
const amountInput        = document.getElementById('amount');
const categorySelect     = document.getElementById('category');
const nameError          = document.getElementById('nameError');
const amountError        = document.getElementById('amountError');
const categoryError      = document.getElementById('categoryError');
const totalBalance       = document.getElementById('totalBalance');
const transactionList    = document.getElementById('transactionList');
const emptyState         = document.getElementById('emptyState');
const clearAllBtn        = document.getElementById('clearAll');
const chartCanvas        = document.getElementById('spendingChart');
const chartEmpty         = document.getElementById('chartEmpty');
const sortSelect         = document.getElementById('sortSelect');
const toggleCustomCatBtn = document.getElementById('toggleCustomCat');
const customCatRow       = document.getElementById('customCatRow');
const customCatInput     = document.getElementById('customCatInput');
const addCustomCatBtn    = document.getElementById('addCustomCatBtn');
const customCatError     = document.getElementById('customCatError');
const toggleMonthlyBtn   = document.getElementById('toggleMonthlySummary');
const monthlyBody        = document.getElementById('monthlyBody');
const monthlyList        = document.getElementById('monthlyList');

// ─── Init ────────────────────────────────────────────────────────────────────
populateCategorySelect();
initChart();
render();

// ─── Event Listeners ─────────────────────────────────────────────────────────
form.addEventListener('submit', handleSubmit);
clearAllBtn.addEventListener('click', handleClearAll);
sortSelect.addEventListener('change', () => { sortMode = sortSelect.value; renderList(); });

// Custom category toggle
toggleCustomCatBtn.addEventListener('click', () => {
  const isOpen = customCatRow.style.display !== 'none';
  customCatRow.style.display = isOpen ? 'none' : 'block';
  toggleCustomCatBtn.textContent = isOpen ? '+ Add custom category' : '− Hide';
  if (!isOpen) customCatInput.focus();
});

// Add custom category
addCustomCatBtn.addEventListener('click', handleAddCustomCategory);
customCatInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); handleAddCustomCategory(); } });

// Monthly summary toggle
toggleMonthlyBtn.addEventListener('click', () => {
  const expanded = toggleMonthlyBtn.getAttribute('aria-expanded') === 'true';
  toggleMonthlyBtn.setAttribute('aria-expanded', String(!expanded));
  toggleMonthlyBtn.textContent = expanded ? 'Show ▾' : 'Hide ▴';
  monthlyBody.hidden = expanded;
  if (!expanded) renderMonthlySummary();
});

// Live error clearing
itemNameInput.addEventListener('input',   () => clearFieldError(itemNameInput, nameError));
amountInput.addEventListener('input',     () => clearFieldError(amountInput, amountError));
categorySelect.addEventListener('change', () => clearFieldError(categorySelect, categoryError));
customCatInput.addEventListener('input',  () => { customCatError.textContent = ''; });

// ─── Custom Categories ────────────────────────────────────────────────────────
function handleAddCustomCategory() {
  const name = customCatInput.value.trim();

  if (!name) {
    customCatError.textContent = 'Category name is required.';
    customCatInput.focus();
    return;
  }
  if (name.length < 2) {
    customCatError.textContent = 'Must be at least 2 characters.';
    customCatInput.focus();
    return;
  }
  if (allCategories().some(c => c.name.toLowerCase() === name.toLowerCase())) {
    customCatError.textContent = 'This category already exists.';
    customCatInput.focus();
    return;
  }

  const color = CUSTOM_COLOR_PALETTE[customCategories.length % CUSTOM_COLOR_PALETTE.length];
  const newCat = { name, icon: '📦', color };
  customCategories.push(newCat);
  saveCustomCategories();

  populateCategorySelect();

  // Auto-select the new category
  categorySelect.value = name;
  clearFieldError(categorySelect, categoryError);

  // Reset UI
  customCatInput.value = '';
  customCatError.textContent = '';
  customCatRow.style.display = 'none';
  toggleCustomCatBtn.textContent = '+ Add custom category';

  showToast(`Category "${name}" added!`);
}

function populateCategorySelect() {
  const current = categorySelect.value;
  // Keep the placeholder option, rebuild the rest
  categorySelect.innerHTML = '<option value="">-- Select category --</option>';
  allCategories().forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat.name;
    opt.textContent = `${cat.icon} ${cat.name}`;
    categorySelect.appendChild(opt);
  });
  // Restore selection if still valid
  if (current && allCategories().some(c => c.name === current)) {
    categorySelect.value = current;
  }
}

// ─── Form Handler ─────────────────────────────────────────────────────────────
function handleSubmit(e) {
  e.preventDefault();
  if (!validateForm()) return;

  const now = new Date();
  const transaction = {
    id:        generateId(),
    name:      itemNameInput.value.trim(),
    amount:    parseFloat(amountInput.value),
    category:  categorySelect.value,
    date:      now.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
    // ISO month key for monthly grouping e.g. "2026-06"
    monthKey:  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
    monthLabel: now.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
  };

  transactions.unshift(transaction);
  saveTransactions();
  render();

  form.reset();
  showToast(`"${transaction.name}" added!`);
}

function handleClearAll() {
  if (transactions.length === 0) return;
  if (!confirm('Clear all transactions? This cannot be undone.')) return;
  transactions = [];
  saveTransactions();
  render();
  showToast('All transactions cleared.');
}

// ─── Validation ───────────────────────────────────────────────────────────────
function validateForm() {
  let valid = true;

  const name = itemNameInput.value.trim();
  if (!name) {
    showFieldError(itemNameInput, nameError, 'Item name is required.');
    valid = false;
  } else if (name.length < 2) {
    showFieldError(itemNameInput, nameError, 'Name must be at least 2 characters.');
    valid = false;
  }

  const amount = parseFloat(amountInput.value);
  if (!amountInput.value || isNaN(amount)) {
    showFieldError(amountInput, amountError, 'Amount is required.');
    valid = false;
  } else if (amount <= 0) {
    showFieldError(amountInput, amountError, 'Amount must be greater than 0.');
    valid = false;
  } else if (!Number.isFinite(amount)) {
    showFieldError(amountInput, amountError, 'Enter a valid number.');
    valid = false;
  }

  if (!categorySelect.value) {
    showFieldError(categorySelect, categoryError, 'Please select a category.');
    valid = false;
  }

  return valid;
}

function showFieldError(input, errorEl, message) {
  input.classList.add('invalid');
  errorEl.textContent = message;
}

function clearFieldError(input, errorEl) {
  input.classList.remove('invalid');
  errorEl.textContent = '';
}

// ─── Render ───────────────────────────────────────────────────────────────────
function render() {
  renderBalance();
  renderList();
  renderChart();
  // If monthly panel is open, refresh it
  if (!monthlyBody.hidden) renderMonthlySummary();
}

function renderBalance() {
  const total = transactions.reduce((sum, t) => sum + t.amount, 0);
  totalBalance.textContent = formatRupiah(total);
}

// ─── Sort ─────────────────────────────────────────────────────────────────────
function getSortedTransactions() {
  const list = [...transactions];
  switch (sortMode) {
    case 'amount-desc':
      return list.sort((a, b) => b.amount - a.amount);
    case 'amount-asc':
      return list.sort((a, b) => a.amount - b.amount);
    case 'category':
      return list.sort((a, b) => a.category.localeCompare(b.category));
    case 'date':
    default:
      return list; // already stored newest-first
  }
}

// ─── Transaction List ─────────────────────────────────────────────────────────
function renderList() {
  if (transactions.length === 0) {
    transactionList.innerHTML = '';
    emptyState.style.display = 'block';
    transactionList.appendChild(emptyState);
    return;
  }

  emptyState.style.display = 'none';
  const sorted = getSortedTransactions();
  const fragment = document.createDocumentFragment();
  sorted.forEach(t => fragment.appendChild(createTransactionItem(t)));
  transactionList.innerHTML = '';
  transactionList.appendChild(fragment);
}

function createTransactionItem(transaction) {
  const meta = getCategoryMeta(transaction.category);
  const item = document.createElement('div');
  item.className = 'transaction-item';
  item.dataset.id = transaction.id;

  item.innerHTML = `
    <span class="cat-badge" style="background:${meta.color};" aria-label="Category: ${transaction.category}">
      ${escapeHtml(transaction.category)}
    </span>
    <div class="transaction-info">
      <div class="transaction-name" title="${escapeHtml(transaction.name)}">
        ${meta.icon} ${escapeHtml(transaction.name)}
      </div>
      <div class="transaction-date">${transaction.date}</div>
    </div>
    <span class="transaction-amount">${formatRupiah(transaction.amount)}</span>
    <button class="btn-delete" aria-label="Delete ${escapeHtml(transaction.name)}">✕</button>
  `;

  item.querySelector('.btn-delete').addEventListener('click', () => deleteTransaction(transaction.id));
  return item;
}

function deleteTransaction(id) {
  const index = transactions.findIndex(t => t.id === id);
  if (index === -1) return;
  const name = transactions[index].name;
  transactions.splice(index, 1);
  saveTransactions();
  render();
  showToast(`"${name}" deleted.`);
}

// ─── Monthly Summary ──────────────────────────────────────────────────────────
function renderMonthlySummary() {
  if (transactions.length === 0) {
    monthlyList.innerHTML = '<p class="empty-state" style="padding:1rem 0;">No transactions yet.</p>';
    return;
  }

  // Group by monthKey, preserve chronological order (earliest first)
  const grouped = {};
  [...transactions].reverse().forEach(t => {
    const key = t.monthKey || 'Unknown';
    if (!grouped[key]) grouped[key] = { label: t.monthLabel || key, total: 0, byCategory: {}, count: 0 };
    grouped[key].total += t.amount;
    grouped[key].count += 1;
    grouped[key].byCategory[t.category] = (grouped[key].byCategory[t.category] || 0) + t.amount;
  });

  // Render latest month first
  const keys = Object.keys(grouped).reverse();
  monthlyList.innerHTML = '';

  keys.forEach(key => {
    const g = grouped[key];
    const block = document.createElement('div');
    block.className = 'monthly-block';

    const catBreakdown = Object.entries(g.byCategory)
      .sort((a, b) => b[1] - a[1])
      .map(([cat, amt]) => {
        const m = getCategoryMeta(cat);
        return `<span class="monthly-cat-pill" style="background:${m.color}22; color:${m.color}; border:1px solid ${m.color}44;">
          ${m.icon} ${escapeHtml(cat)}: ${formatRupiah(amt)}
        </span>`;
      }).join('');

    block.innerHTML = `
      <div class="monthly-month-row">
        <span class="monthly-month-name">${escapeHtml(g.label)}</span>
        <span class="monthly-month-total">${formatRupiah(g.total)}</span>
      </div>
      <div class="monthly-meta">${g.count} transaction${g.count !== 1 ? 's' : ''}</div>
      <div class="monthly-cats">${catBreakdown}</div>
    `;

    monthlyList.appendChild(block);
  });
}

// ─── Chart ────────────────────────────────────────────────────────────────────
function initChart() {
  const ctx = chartCanvas.getContext('2d');
  chart = new Chart(ctx, {
    type: 'pie',
    data: {
      labels: [],
      datasets: [{
        data: [],
        backgroundColor: [],
        borderWidth: 2,
        borderColor: '#ffffff',
        hoverOffset: 8,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            padding: 16,
            font: { size: 12, weight: '600' },
            usePointStyle: true,
            pointStyleWidth: 10,
          }
        },
        tooltip: {
          callbacks: {
            label(context) {
              const total = context.dataset.data.reduce((a, b) => a + b, 0);
              const pct = total > 0 ? ((context.parsed / total) * 100).toFixed(1) : 0;
              return ` ${formatRupiah(context.parsed)} (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

function renderChart() {
  const totals = {};
  transactions.forEach(t => {
    totals[t.category] = (totals[t.category] || 0) + t.amount;
  });

  const categories = Object.keys(totals);

  if (categories.length === 0) {
    chartCanvas.style.display = 'none';
    chartEmpty.style.display = 'block';
    return;
  }

  chartCanvas.style.display = 'block';
  chartEmpty.style.display = 'none';

  chart.data.labels = categories.map(c => {
    const m = getCategoryMeta(c);
    return `${m.icon} ${c}`;
  });
  chart.data.datasets[0].data = categories.map(c => totals[c]);
  chart.data.datasets[0].backgroundColor = categories.map(c => getCategoryMeta(c).color);
  chart.update();
}

// ─── Storage ──────────────────────────────────────────────────────────────────
function loadTransactions() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function saveTransactions() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(transactions));
  } catch { showToast('Storage error. Data may not be saved.'); }
}

function loadCustomCategories() {
  try {
    const raw = localStorage.getItem(CATEGORIES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function saveCustomCategories() {
  try {
    localStorage.setItem(CATEGORIES_KEY, JSON.stringify(customCategories));
  } catch { showToast('Storage error. Category may not be saved.'); }
}

// ─── Utilities ────────────────────────────────────────────────────────────────
function generateId() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function formatRupiah(amount) {
  return 'Rp ' + Math.round(amount).toLocaleString('id-ID');
}

function escapeHtml(str) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
  return String(str).replace(/[&<>"']/g, m => map[m]);
}

let toastTimer = null;
function showToast(message) {
  let toast = document.querySelector('.toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
}
