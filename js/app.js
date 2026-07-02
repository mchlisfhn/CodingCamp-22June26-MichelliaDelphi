/**
 * Expense & Budget Visualizer
 * Vanilla JS · LocalStorage · Chart.js
 * ─────────────────────────────────────────────
 * Features: add/delete expenses, custom categories,
 *   monthly summary, sort, dark mode, budget tracking,
 *   savings rate, sticky nav, mobile menu, modal.
 */

'use strict';

// ═══════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════
const KEY_TX         = 'budget_visualizer_transactions';
const KEY_CATS       = 'budget_visualizer_categories';
const KEY_THEME      = 'budget_visualizer_theme';
const KEY_BUDGET     = 'budget_visualizer_budget';

const BUILTIN_CATS = [
  { name: 'Food',      icon: '🍔', color: '#f97316' },
  { name: 'Transport', icon: '🚗', color: '#3b82f6' },
  { name: 'Fun',       icon: '🎉', color: '#a855f7' },
];

const PALETTE = [
  '#10b981','#f43f5e','#0ea5e9','#eab308',
  '#64748b','#84cc16','#ec4899','#14b8a6',
];

// ═══════════════════════════════════════════════
// STATE
// ═══════════════════════════════════════════════
let transactions    = load(KEY_TX, []);
let customCats      = load(KEY_CATS, []);
let monthlyBudget   = load(KEY_BUDGET, 0);
let sortMode        = 'date';
let chart           = null;

// ═══════════════════════════════════════════════
// HELPERS — categories
// ═══════════════════════════════════════════════
const allCats    = () => [...BUILTIN_CATS, ...customCats];
const getCatMeta = name => allCats().find(c => c.name === name) ?? { name, icon: '📦', color: '#9ca3af' };

// ═══════════════════════════════════════════════
// HELPERS — storage
// ═══════════════════════════════════════════════
function load(key, fallback) {
  try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
  catch { return fallback; }
}

function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { showToast('Storage error — data may not be saved.'); }
}

// ═══════════════════════════════════════════════
// HELPERS — DOM / formatting
// ═══════════════════════════════════════════════
const $  = id => document.getElementById(id);
const uid = () => crypto.randomUUID ? crypto.randomUUID()
                : Date.now().toString(36) + Math.random().toString(36).slice(2);

function formatRp(n) {
  return 'Rp\u00a0' + Math.round(n).toLocaleString('id-ID');
}

function escHtml(str) {
  return String(str).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;' }[c]));
}

// ═══════════════════════════════════════════════
// DARK MODE
// ═══════════════════════════════════════════════
const themeToggle = $('themeToggle');

function applyTheme(dark) {
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  themeToggle.querySelector('.theme-icon').textContent = dark ? '☀️' : '🌙';
  themeToggle.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  if (chart) updateChartTheme(dark);
}

function initTheme() {
  const stored = localStorage.getItem(KEY_THEME);
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const dark = stored !== null ? stored === 'dark' : prefersDark;
  applyTheme(dark);
}

themeToggle.addEventListener('click', () => {
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  save(KEY_THEME, isDark ? 'light' : 'dark');
  applyTheme(!isDark);
});

// ═══════════════════════════════════════════════
// NAVBAR — hamburger + active links
// ═══════════════════════════════════════════════
const hamburger  = $('hamburger');
const mobileMenu = $('mobileMenu');

hamburger.addEventListener('click', () => {
  const open = hamburger.getAttribute('aria-expanded') === 'true';
  hamburger.setAttribute('aria-expanded', String(!open));
  mobileMenu.hidden = open;
});

// Close mobile menu when a link is clicked
mobileMenu.querySelectorAll('.mobile-nav-link').forEach(link => {
  link.addEventListener('click', () => {
    hamburger.setAttribute('aria-expanded', 'false');
    mobileMenu.hidden = true;
  });
});

// Close on outside click
document.addEventListener('click', e => {
  if (!hamburger.contains(e.target) && !mobileMenu.contains(e.target)) {
    hamburger.setAttribute('aria-expanded', 'false');
    mobileMenu.hidden = true;
  }
});

// Active nav link on scroll
const navLinks = document.querySelectorAll('.nav-link');
const sections = ['section-dashboard','section-add','section-monthly','section-analytics'];

const observer = new IntersectionObserver(entries => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      const id = entry.target.id;
      navLinks.forEach(l => {
        l.classList.toggle('active', l.getAttribute('href') === '#' + id);
      });
    }
  });
}, { rootMargin: '-40% 0px -55% 0px' });

sections.forEach(id => { const el = $(id); if (el) observer.observe(el); });

// ═══════════════════════════════════════════════
// BUDGET MODAL
// ═══════════════════════════════════════════════
const budgetModal     = $('budgetModal');
const budgetInput     = $('budgetInput');
const editBudgetBtn   = $('editBudgetBtn');
const closeBudgetBtn  = $('closeBudgetModal');
const cancelBudgetBtn = $('cancelBudgetModal');
const saveBudgetBtn   = $('saveBudgetBtn');

function openBudgetModal() {
  budgetInput.value = monthlyBudget || '';
  budgetModal.removeAttribute('hidden');
  setTimeout(() => budgetInput.focus(), 50);
}

function closeBudgetModal() {
  budgetModal.setAttribute('hidden', '');
}

editBudgetBtn.addEventListener('click',   openBudgetModal);
closeBudgetBtn.addEventListener('click',  closeBudgetModal);
cancelBudgetBtn.addEventListener('click', closeBudgetModal);

budgetModal.addEventListener('click', e => {
  if (e.target === budgetModal) closeBudgetModal();
});

// Close on Escape
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !budgetModal.hidden) closeBudgetModal();
});

saveBudgetBtn.addEventListener('click', () => {
  const val = parseFloat(budgetInput.value);
  monthlyBudget = (!isNaN(val) && val >= 0) ? val : 0;
  save(KEY_BUDGET, monthlyBudget);
  closeBudgetModal();
  renderSummaryCards();
  showToast(monthlyBudget > 0 ? `Budget set to ${formatRp(monthlyBudget)}` : 'Budget cleared.');
});

// Also save on Enter
budgetInput.addEventListener('keydown', e => {
  if (e.key === 'Enter') saveBudgetBtn.click();
});

// ═══════════════════════════════════════════════
// FORM
// ═══════════════════════════════════════════════
const form            = $('expenseForm');
const itemNameInput   = $('itemName');
const amountInput     = $('amount');
const categorySelect  = $('category');
const nameError       = $('nameError');
const amountError     = $('amountError');
const categoryError   = $('categoryError');

form.addEventListener('submit', e => {
  e.preventDefault();
  if (!validateForm()) return;

  const now = new Date();
  const tx = {
    id:         uid(),
    name:       itemNameInput.value.trim(),
    amount:     parseFloat(amountInput.value),
    category:   categorySelect.value,
    date:       now.toLocaleDateString('en-GB', { day:'2-digit', month:'short', year:'numeric' }),
    monthKey:   `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`,
    monthLabel: now.toLocaleDateString('en-GB', { month:'long', year:'numeric' }),
  };

  transactions.unshift(tx);
  save(KEY_TX, transactions);
  render();
  form.reset();
  showToast(`"${tx.name}" added!`);
});

// Live-clear errors
itemNameInput.addEventListener('input',   () => clearErr(itemNameInput,  nameError));
amountInput.addEventListener('input',     () => clearErr(amountInput,    amountError));
categorySelect.addEventListener('change', () => clearErr(categorySelect, categoryError));

function validateForm() {
  let ok = true;
  const name = itemNameInput.value.trim();
  if (!name)              { setErr(itemNameInput, nameError, 'Item name is required.'); ok = false; }
  else if (name.length<2) { setErr(itemNameInput, nameError, 'Name must be at least 2 characters.'); ok = false; }

  const amt = parseFloat(amountInput.value);
  if (!amountInput.value || isNaN(amt)) { setErr(amountInput, amountError, 'Amount is required.'); ok = false; }
  else if (amt <= 0)                    { setErr(amountInput, amountError, 'Amount must be greater than 0.'); ok = false; }

  if (!categorySelect.value) { setErr(categorySelect, categoryError, 'Please select a category.'); ok = false; }
  return ok;
}

function setErr(input, el, msg)  { input.classList.add('invalid');    el.textContent = msg; }
function clearErr(input, el)     { input.classList.remove('invalid'); el.textContent = ''; }

// ═══════════════════════════════════════════════
// CUSTOM CATEGORIES
// ═══════════════════════════════════════════════
const toggleCustomCatBtn = $('toggleCustomCat');
const customCatRow       = $('customCatRow');
const customCatInput     = $('customCatInput');
const addCustomCatBtn    = $('addCustomCatBtn');
const customCatError     = $('customCatError');

toggleCustomCatBtn.addEventListener('click', () => {
  const open = customCatRow.style.display !== 'none';
  customCatRow.style.display = open ? 'none' : 'block';
  toggleCustomCatBtn.textContent = open ? '+ Add custom category' : '− Hide';
  toggleCustomCatBtn.setAttribute('aria-expanded', String(!open));
  if (!open) customCatInput.focus();
});

addCustomCatBtn.addEventListener('click', addCustomCat);
customCatInput.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addCustomCat(); } });
customCatInput.addEventListener('input',   () => { customCatError.textContent = ''; });

function addCustomCat() {
  const name = customCatInput.value.trim();
  if (!name)              { customCatError.textContent = 'Category name is required.'; customCatInput.focus(); return; }
  if (name.length < 2)    { customCatError.textContent = 'Must be at least 2 characters.'; customCatInput.focus(); return; }
  if (allCats().some(c => c.name.toLowerCase() === name.toLowerCase())) {
    customCatError.textContent = 'Category already exists.'; customCatInput.focus(); return;
  }

  const color = PALETTE[customCats.length % PALETTE.length];
  customCats.push({ name, icon: '📦', color });
  save(KEY_CATS, customCats);
  populateCategorySelect();
  categorySelect.value = name;
  clearErr(categorySelect, categoryError);

  customCatInput.value = '';
  customCatError.textContent = '';
  customCatRow.style.display = 'none';
  toggleCustomCatBtn.textContent = '+ Add custom category';
  toggleCustomCatBtn.setAttribute('aria-expanded', 'false');
  showToast(`Category "${name}" added!`);
}

function populateCategorySelect() {
  const current = categorySelect.value;
  categorySelect.innerHTML = '<option value="">— Select a category —</option>';
  allCats().forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat.name;
    opt.textContent = `${cat.icon} ${cat.name}`;
    categorySelect.appendChild(opt);
  });
  if (current && allCats().some(c => c.name === current)) categorySelect.value = current;
}

// ═══════════════════════════════════════════════
// SORT
// ═══════════════════════════════════════════════
const sortSelect = $('sortSelect');
sortSelect.addEventListener('change', () => { sortMode = sortSelect.value; renderList(); });

function getSorted() {
  const list = [...transactions];
  switch (sortMode) {
    case 'amount-desc': return list.sort((a,b) => b.amount - a.amount);
    case 'amount-asc':  return list.sort((a,b) => a.amount - b.amount);
    case 'category':    return list.sort((a,b) => a.category.localeCompare(b.category));
    default:            return list;   // date: newest-first (insertion order)
  }
}

// ═══════════════════════════════════════════════
// CLEAR ALL
// ═══════════════════════════════════════════════
$('clearAll').addEventListener('click', () => {
  if (!transactions.length) return;
  if (!confirm('Clear all transactions? This cannot be undone.')) return;
  transactions = [];
  save(KEY_TX, transactions);
  render();
  showToast('All transactions cleared.');
});

// ═══════════════════════════════════════════════
// RENDER — orchestrator
// ═══════════════════════════════════════════════
function render() {
  renderSummaryCards();
  renderList();
  renderChart();
  if (!$('monthlyBody').hasAttribute('hidden')) renderMonthlySummary();
}

// ═══════════════════════════════════════════════
// RENDER — summary cards
// ═══════════════════════════════════════════════
function renderSummaryCards() {
  const totalExpenses = transactions.reduce((s, t) => s + t.amount, 0);

  // Total expenses
  animateNumber($('totalBalance'), totalExpenses, formatRp);

  // Budget display
  $('budgetDisplay').textContent = monthlyBudget > 0 ? formatRp(monthlyBudget) : 'Not set';
  // Remaining budget & progress bar
  const remaining    = monthlyBudget > 0 ? monthlyBudget - totalExpenses : 0;
  const remainingEl  = $('remainingBudget');
  const budgetBar    = $('budgetBar');

  if (monthlyBudget > 0) {
    remainingEl.textContent = formatRp(Math.max(remaining, 0));
    remainingEl.style.color = remaining < 0 ? 'var(--clr-danger)' : '';
    const pct = Math.min((totalExpenses / monthlyBudget) * 100, 100);
    budgetBar.style.width = pct + '%';
    budgetBar.setAttribute('aria-valuenow', Math.round(pct));
    budgetBar.classList.toggle('over', remaining < 0);
  } else {
    remainingEl.textContent = '—';
    budgetBar.style.width = '0%';
    budgetBar.classList.remove('over');
  }

  // Savings rate
  const savingsEl  = $('savingsRate');
  const savingsSub = $('savingsSub');
  if (monthlyBudget > 0) {
    const rate = Math.max(0, ((monthlyBudget - totalExpenses) / monthlyBudget) * 100);
    savingsEl.textContent = rate.toFixed(1) + '%';
    savingsEl.style.color = rate >= 20 ? 'var(--clr-success)' : rate >= 10 ? 'var(--clr-warning)' : 'var(--clr-danger)';
    savingsSub.textContent = rate >= 20 ? '✅ Great savings!' : rate >= 10 ? '⚠️ Getting tight' : '🔴 Over budget risk';
  } else {
    savingsEl.textContent = '—';
    savingsEl.style.color = '';
    savingsSub.textContent = 'Set a budget to track savings';
  }

  // Trend: compare this month vs last month
  const expenseTrend = $('expenseTrend');
  const now = new Date();
  const thisMonthKey = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;
  const lastDate     = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastMonthKey = `${lastDate.getFullYear()}-${String(lastDate.getMonth()+1).padStart(2,'0')}`;
  const thisMonth    = transactions.filter(t => t.monthKey === thisMonthKey).reduce((s,t) => s+t.amount, 0);
  const lastMonth    = transactions.filter(t => t.monthKey === lastMonthKey).reduce((s,t) => s+t.amount, 0);

  if (lastMonth > 0) {
    const diff = ((thisMonth - lastMonth) / lastMonth) * 100;  // keep as number
    const diffStr = Math.abs(diff).toFixed(1);
    expenseTrend.textContent = diff > 0 ? `▲ ${diffStr}% vs last month` : `▼ ${diffStr}% vs last month`;
    expenseTrend.style.color = diff > 0 ? 'var(--clr-danger)' : 'var(--clr-success)';
  } else {
    expenseTrend.textContent = transactions.length ? 'First month of data' : '';
  }
}

// Smooth number counter animation
function animateNumber(el, target, formatter) {
  const start    = parseFloat(el.dataset.current || 0);
  const duration = 500;
  const startTs  = performance.now();
  el.dataset.current = target;

  function step(ts) {
    const elapsed  = ts - startTs;
    const progress = Math.min(elapsed / duration, 1);
    const ease     = 1 - Math.pow(1 - progress, 3); // cubic ease-out
    el.textContent = formatter(start + (target - start) * ease);
    if (progress < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}

// ═══════════════════════════════════════════════
// RENDER — transaction list
// ═══════════════════════════════════════════════
const transactionList = $('transactionList');
const emptyState      = $('emptyState');

function renderList() {
  if (!transactions.length) {
    transactionList.innerHTML = '';
    emptyState.style.display = 'block';
    transactionList.appendChild(emptyState);
    return;
  }
  emptyState.style.display = 'none';
  const frag = document.createDocumentFragment();
  getSorted().forEach(t => frag.appendChild(makeTxItem(t)));
  transactionList.innerHTML = '';
  transactionList.appendChild(frag);
}

function makeTxItem(tx) {
  const meta = getCatMeta(tx.category);
  const el   = document.createElement('div');
  el.className = 'transaction-item';
  el.setAttribute('role', 'listitem');
  el.dataset.id = tx.id;

  el.innerHTML = `
    <span class="cat-badge" style="background:${meta.color};" aria-label="Category: ${escHtml(tx.category)}">
      ${escHtml(tx.category)}
    </span>
    <div class="transaction-info">
      <div class="transaction-name" title="${escHtml(tx.name)}">${meta.icon} ${escHtml(tx.name)}</div>
      <div class="transaction-date">${tx.date}</div>
    </div>
    <span class="transaction-amount">${formatRp(tx.amount)}</span>
    <button class="btn-delete" aria-label="Delete ${escHtml(tx.name)}">✕</button>
  `;

  el.querySelector('.btn-delete').addEventListener('click', () => deleteTx(tx.id));
  return el;
}

function deleteTx(id) {
  const i = transactions.findIndex(t => t.id === id);
  if (i === -1) return;
  const name = transactions[i].name;
  transactions.splice(i, 1);
  save(KEY_TX, transactions);
  render();
  showToast(`"${name}" deleted.`);
}

// ═══════════════════════════════════════════════
// RENDER — monthly summary
// ═══════════════════════════════════════════════
const toggleMonthlyBtn = $('toggleMonthlySummary');
const monthlyBody      = $('monthlyBody');
const monthlyListEl    = $('monthlyList');

toggleMonthlyBtn.addEventListener('click', () => {
  const open = toggleMonthlyBtn.getAttribute('aria-expanded') === 'true';
  toggleMonthlyBtn.setAttribute('aria-expanded', String(!open));
  toggleMonthlyBtn.textContent = open ? 'Show' : 'Hide';
  if (open) {
    monthlyBody.setAttribute('hidden', '');
  } else {
    monthlyBody.removeAttribute('hidden');
    renderMonthlySummary();
  }
});

function renderMonthlySummary() {
  if (!transactions.length) {
    monthlyListEl.innerHTML = '<p class="empty-state" style="padding:1rem 0;">No transactions yet.</p>';
    return;
  }

  const grouped = {};
  [...transactions].reverse().forEach(t => {
    const key = t.monthKey || 'Unknown';
    if (!grouped[key]) grouped[key] = { label: t.monthLabel || key, total: 0, byCategory: {}, count: 0 };
    grouped[key].total += t.amount;
    grouped[key].count++;
    grouped[key].byCategory[t.category] = (grouped[key].byCategory[t.category] || 0) + t.amount;
  });

  monthlyListEl.innerHTML = '';
  Object.keys(grouped).reverse().forEach(key => {
    const g     = grouped[key];
    const block = document.createElement('div');
    block.className = 'monthly-block';

    const pills = Object.entries(g.byCategory)
      .sort((a,b) => b[1]-a[1])
      .map(([cat, amt]) => {
        const m = getCatMeta(cat);
        return `<span class="monthly-cat-pill"
          style="background:${m.color}22;color:${m.color};border:1px solid ${m.color}44;">
          ${m.icon} ${escHtml(cat)}: ${formatRp(amt)}
        </span>`;
      }).join('');

    block.innerHTML = `
      <div class="monthly-month-row">
        <span class="monthly-month-name">${escHtml(g.label)}</span>
        <span class="monthly-month-total">${formatRp(g.total)}</span>
      </div>
      <div class="monthly-meta">${g.count} transaction${g.count !== 1 ? 's' : ''}</div>
      <div class="monthly-cats">${pills}</div>
    `;
    monthlyListEl.appendChild(block);
  });
}

// ═══════════════════════════════════════════════
// CHART
// ═══════════════════════════════════════════════
const chartCanvas = $('spendingChart');
const chartEmpty  = $('chartEmpty');

function isDark() {
  return document.documentElement.getAttribute('data-theme') === 'dark';
}

function chartColors() {
  return isDark()
    ? { legend: '#94a3b8', tooltip_bg: '#1e293b', tooltip_border: '#334155' }
    : { legend: '#64748b', tooltip_bg: '#ffffff', tooltip_border: '#e2e8f0' };
}

function initChart() {
  const ctx = chartCanvas.getContext('2d');
  const cc  = chartColors();

  chart = new Chart(ctx, {
    type: 'doughnut',
    data: { labels: [], datasets: [{ data: [], backgroundColor: [],
      borderWidth: 3, borderColor: isDark() ? '#1e293b' : '#ffffff',
      hoverOffset: 12, hoverBorderWidth: 3 }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      cutout: '62%',
      animation: { animateScale: true, animateRotate: true, duration: 600, easing: 'easeInOutQuart' },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            padding: 18, color: cc.legend,
            font: { size: 12, weight: '600', family: 'Inter, sans-serif' },
            usePointStyle: true, pointStyleWidth: 10,
          }
        },
        tooltip: {
          backgroundColor: cc.tooltip_bg,
          borderColor:     cc.tooltip_border,
          borderWidth:     1,
          titleColor:      isDark() ? '#f1f5f9' : '#0f172a',
          bodyColor:       isDark() ? '#94a3b8' : '#64748b',
          padding:         12,
          cornerRadius:    10,
          callbacks: {
            label(ctx) {
              const total = ctx.dataset.data.reduce((a,b) => a+b, 0);
              const pct   = total > 0 ? ((ctx.parsed / total) * 100).toFixed(1) : 0;
              return `  ${formatRp(ctx.parsed)}  (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

function updateChartTheme(dark) {
  if (!chart) return;
  const cc = chartColors();
  chart.options.plugins.legend.labels.color = cc.legend;
  chart.options.plugins.tooltip.backgroundColor = cc.tooltip_bg;
  chart.options.plugins.tooltip.borderColor     = cc.tooltip_border;
  chart.options.plugins.tooltip.titleColor = dark ? '#f1f5f9' : '#0f172a';
  chart.options.plugins.tooltip.bodyColor  = dark ? '#94a3b8' : '#64748b';
  chart.data.datasets[0].borderColor = dark ? '#1e293b' : '#ffffff';
  chart.update('none');
}

function renderChart() {
  const totals = {};
  transactions.forEach(t => { totals[t.category] = (totals[t.category] || 0) + t.amount; });
  const cats = Object.keys(totals);

  if (!cats.length) {
    chartCanvas.style.display = 'none';
    chartEmpty.style.display  = 'block';
    return;
  }

  chartCanvas.style.display = 'block';
  chartEmpty.style.display  = 'none';

  chart.data.labels                       = cats.map(c => `${getCatMeta(c).icon} ${c}`);
  chart.data.datasets[0].data             = cats.map(c => totals[c]);
  chart.data.datasets[0].backgroundColor  = cats.map(c => getCatMeta(c).color);
  chart.update();
}

// ═══════════════════════════════════════════════
// TOAST
// ═══════════════════════════════════════════════
let toastTimer = null;

function showToast(msg) {
  let toast = document.querySelector('.toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
}

// ═══════════════════════════════════════════════
// INIT
// ═══════════════════════════════════════════════
initTheme();
populateCategorySelect();
initChart();
render();
