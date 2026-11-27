/* ==========================================================
   Pocket Saver - Personal Finance Tracker Logic
   ========================================================== */

'use strict';

const STORAGE_KEY = 'pocket_saver_data_v1';

const EXPENSE_CATEGORIES = [
  'Makanan & Minuman',
  'Transportasi',
  'Belanja',
  'Tagihan & Utilitas',
  'Hiburan',
  'Kesehatan',
  'Pendidikan',
  'Lainnya',
];

const INCOME_CATEGORIES = [
  'Gaji / Bonus',
  'Freelance',
  'Hadiah',
  'Investasi',
  'Lainnya',
];

const CHART_COLORS = [
  '#0f766e',
  '#0284c7',
  '#d97706',
  '#dc2626',
  '#7c3aed',
  '#059669',
  '#db2777',
  '#475569',
];

// State utama aplikasi
let appState = loadState();
let activeChartMode = 'daily';
let categoryChartInstance = null;
let trendChartInstance = null;
let toastTimer = null;

// ==========================================================
// Utilitas Tanggal & Format
// ==========================================================

function toLocalDateString(dateObj) {
  const year = dateObj.getFullYear();
  const month = String(dateObj.getMonth() + 1).padStart(2, '0');
  const day = String(dateObj.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function parseLocalDate(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(dateStr, deltaDays) {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return toLocalDateString(d);
}

function diffDaysInclusive(startStr, endStr) {
  const start = parseLocalDate(startStr);
  const end = parseLocalDate(endStr);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.floor((end - start) / msPerDay) + 1;
}

function getCurrentWeekRange(todayStr) {
  const today = parseLocalDate(todayStr);
  const dayOfWeek = today.getDay(); // 0 = Minggu, 1 = Senin, ...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = addDays(todayStr, diffToMonday);
  const sunday = addDays(monday, 6);
  return { start: monday, end: sunday };
}

function formatRupiah(amount) {
  const prefix = amount < 0 ? '-Rp ' : 'Rp ';
  return prefix + new Intl.NumberFormat('id-ID').format(Math.abs(Math.round(amount)));
}

function formatDisplayDate(dateStr) {
  return parseLocalDate(dateStr).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function formatShortDate(dateStr) {
  return parseLocalDate(dateStr).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
  });
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function generateId() {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  return `tx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

// ==========================================================
// Penyimpanan LocalStorage
// ==========================================================

function createDefaultState() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const firstDay = toLocalDateString(new Date(year, month, 1));
  const lastDay = toLocalDateString(new Date(year, month + 1, 0));
  const monthLabel = now.toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });

  return {
    budget: {
      name: `Anggaran ${monthLabel}`,
      amount: 3000000,
      startDate: firstDay,
      endDate: lastDay,
    },
    transactions: [],
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    if (isValidState(parsed)) {
      return parsed;
    }
  } catch (err) {
    console.error('Gagal membaca LocalStorage:', err);
  }
  return createDefaultState();
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch (err) {
    console.error('Gagal menyimpan ke LocalStorage:', err);
    showToast('Gagal menyimpan data ke browser.');
  }
}

function isValidState(data) {
  if (!data || typeof data !== 'object') return false;
  const { budget, transactions } = data;
  if (!budget || typeof budget !== 'object') return false;
  if (
    typeof budget.name !== 'string' ||
    typeof budget.amount !== 'number' ||
    !Number.isFinite(budget.amount) ||
    budget.amount < 0 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(budget.startDate) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(budget.endDate)
  ) {
    return false;
  }
  if (!Array.isArray(transactions)) return false;

  return transactions.every(
    (tx) =>
      tx &&
      typeof tx.id === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(tx.date) &&
      (tx.type === 'expense' || tx.type === 'income') &&
      typeof tx.category === 'string' &&
      typeof tx.description === 'string' &&
      typeof tx.amount === 'number' &&
      Number.isFinite(tx.amount) &&
      tx.amount > 0
  );
}

// ==========================================================
// Perhitungan Keuangan & Render Dashboard
// ==========================================================

function getActivePeriodTransactions() {
  const { startDate, endDate } = appState.budget;
  return appState.transactions.filter(
    (tx) => tx.date >= startDate && tx.date <= endDate
  );
}

function renderDashboard() {
  const { budget } = appState;
  const todayStr = toLocalDateString(new Date());
  const weekRange = getCurrentWeekRange(todayStr);
  const periodTx = getActivePeriodTransactions();

  let totalExpense = 0;
  let totalIncome = 0;

  periodTx.forEach((tx) => {
    if (tx.type === 'expense') totalExpense += tx.amount;
    else totalIncome += tx.amount;
  });

  const todayExpense = appState.transactions
    .filter((tx) => tx.type === 'expense' && tx.date === todayStr)
    .reduce((sum, tx) => sum + tx.amount, 0);

  const weekExpense = appState.transactions
    .filter(
      (tx) =>
        tx.type === 'expense' &&
        tx.date >= weekRange.start &&
        tx.date <= weekRange.end
    )
    .reduce((sum, tx) => sum + tx.amount, 0);

  const totalFunds = budget.amount + totalIncome;
  const remainingBudget = totalFunds - totalExpense;
  const usedPercent =
    totalFunds > 0 ? (totalExpense / totalFunds) * 100 : totalExpense > 0 ? 100 : 0;

  // Render header periode
  document.getElementById('active-period-label').textContent = budget.name;
  document.getElementById('active-period-dates').textContent = `${formatDisplayDate(
    budget.startDate
  )} – ${formatDisplayDate(budget.endDate)}`;

  // Render summary cards
  document.getElementById('stat-total-budget').textContent = formatRupiah(budget.amount);
  document.getElementById('stat-budget-detail').textContent =
    totalIncome > 0
      ? `Total dana dengan pemasukan: ${formatRupiah(totalFunds)}`
      : 'Anggaran dasar periode aktif';

  document.getElementById('stat-total-income').textContent = formatRupiah(totalIncome);
  document.getElementById('stat-total-expense').textContent = formatRupiah(totalExpense);
  document.getElementById('stat-expense-percent-hint').textContent = `${usedPercent.toFixed(
    1
  )}% dari total dana terpakai`;

  const remainingEl = document.getElementById('stat-remaining-budget');
  remainingEl.textContent = formatRupiah(remainingBudget);
  remainingEl.classList.toggle('text-expense', remainingBudget < 0);
  remainingEl.classList.toggle('text-income', remainingBudget > 0);

  // Hitung sisa aman harian & evaluasi rencana keuangan
  const totalPeriodDays = Math.max(1, diffDaysInclusive(budget.startDate, budget.endDate));
  const dailyAllowanceEl = document.getElementById('stat-daily-allowance');
  const planEvalEl = document.getElementById('plan-evaluation-text');

  if (todayStr > budget.endDate) {
    dailyAllowanceEl.textContent = 'Periode anggaran telah berakhir';
    planEvalEl.textContent =
      remainingBudget >= 0
        ? `Periode selesai dengan sisa ${formatRupiah(remainingBudget)}.`
        : `Periode selesai melebihi anggaran sebesar ${formatRupiah(Math.abs(remainingBudget))}.`;
  } else {
    const effectiveStart = todayStr > budget.startDate ? todayStr : budget.startDate;
    const remainingDays = Math.max(1, diffDaysInclusive(effectiveStart, budget.endDate));
    const safeDaily = remainingBudget > 0 ? Math.floor(remainingBudget / remainingDays) : 0;
    dailyAllowanceEl.textContent = `Sisa aman harian: ${formatRupiah(safeDaily)}/hari (${remainingDays} hari lagi)`;

    const elapsedDays =
      todayStr < budget.startDate
        ? 0
        : Math.min(totalPeriodDays, diffDaysInclusive(budget.startDate, todayStr));
    const idealBudgetRatio = elapsedDays > 0 ? (elapsedDays / totalPeriodDays) * 100 : 0;

    if (elapsedDays === 0) {
      planEvalEl.textContent = 'Periode anggaran belum dimulai.';
    } else if (usedPercent > 100) {
      planEvalEl.textContent = 'Pengeluaran sudah melewati rencana total dana periode ini.';
    } else if (usedPercent > idealBudgetRatio + 10) {
      planEvalEl.textContent = `Laju pengeluaran lebih cepat dari rencana (${usedPercent.toFixed(
        0
      )}% terpakai di hari ke-${elapsedDays} dari ${totalPeriodDays}).`;
    } else {
      planEvalEl.textContent = `Sesuai rencana keuangan (${usedPercent.toFixed(
        0
      )}% terpakai di hari ke-${elapsedDays} dari ${totalPeriodDays}).`;
    }
  }

  // Render progress bar & indikator status
  const clampedWidth = Math.min(100, Math.max(0, usedPercent));
  const progressFill = document.getElementById('budget-progress-fill');
  const progressTrack = document.getElementById('budget-progress-track');
  const statusIndicator = document.getElementById('budget-status-indicator');
  const statusText = document.getElementById('budget-status-text');

  document.getElementById('stat-used-percentage').textContent = `${usedPercent.toFixed(1)}%`;
  document.getElementById('progress-spent-label').textContent = `Terpakai: ${formatRupiah(
    totalExpense
  )}`;
  document.getElementById('progress-limit-label').textContent = `Total Dana: ${formatRupiah(
    totalFunds
  )}`;

  progressFill.style.width = `${clampedWidth}%`;
  progressTrack.setAttribute('aria-valuenow', usedPercent.toFixed(1));

  progressFill.classList.remove('warning', 'danger');
  statusIndicator.classList.remove('warning', 'danger');

  if (usedPercent > 100) {
    progressFill.classList.add('danger');
    statusIndicator.classList.add('danger');
    statusText.textContent = 'Anggaran terlampaui!';
  } else if (usedPercent >= 80) {
    progressFill.classList.add('warning');
    statusIndicator.classList.add('warning');
    statusText.textContent = 'Hampir mencapai batas anggaran';
  } else {
    statusText.textContent = 'Anggaran masih aman';
  }

  // Render ringkasan hari ini & minggu ini
  document.getElementById('today-date-label').textContent = formatDisplayDate(todayStr);
  document.getElementById('week-range-label').textContent = `${formatShortDate(
    weekRange.start
  )} – ${formatShortDate(weekRange.end)}`;
  document.getElementById('stat-today-expense').textContent = formatRupiah(todayExpense);
  document.getElementById('stat-week-expense').textContent = formatRupiah(weekExpense);
}

// ==========================================================
// Visualisasi Chart.js
// ==========================================================

function renderCharts() {
  if (typeof Chart === 'undefined') {
    document.getElementById('category-chart-empty').textContent =
      'Chart.js tidak dapat dimuat (periksa koneksi internet untuk CDN).';
    document.getElementById('category-chart-empty').classList.remove('hidden');
    document.getElementById('trend-chart-empty').textContent =
      'Chart.js tidak dapat dimuat (periksa koneksi internet untuk CDN).';
    document.getElementById('trend-chart-empty').classList.remove('hidden');
    return;
  }

  renderCategoryChart();
  renderTrendChart();
}

function renderCategoryChart() {
  const canvas = document.getElementById('category-chart');
  const emptyMsg = document.getElementById('category-chart-empty');
  const expenses = getActivePeriodTransactions().filter((tx) => tx.type === 'expense');

  const categoryTotals = {};
  expenses.forEach((tx) => {
    categoryTotals[tx.category] = (categoryTotals[tx.category] || 0) + tx.amount;
  });

  const entries = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);

  if (categoryChartInstance) {
    categoryChartInstance.destroy();
    categoryChartInstance = null;
  }

  if (entries.length === 0) {
    canvas.classList.add('hidden');
    emptyMsg.classList.remove('hidden');
    return;
  }

  canvas.classList.remove('hidden');
  emptyMsg.classList.add('hidden');

  categoryChartInstance = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: entries.map(([cat]) => cat),
      datasets: [
        {
          data: entries.map(([, val]) => val),
          backgroundColor: entries.map((_, idx) => CHART_COLORS[idx % CHART_COLORS.length]),
          borderWidth: 2,
          borderColor: '#ffffff',
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom',
          labels: { boxWidth: 12, padding: 14 },
        },
        tooltip: {
          callbacks: {
            label: (ctx) => `${ctx.label}: ${formatRupiah(ctx.parsed)}`,
          },
        },
      },
    },
  });
}

function renderTrendChart() {
  const canvas = document.getElementById('trend-chart');
  const emptyMsg = document.getElementById('trend-chart-empty');

  const { labels, values } =
    activeChartMode === 'daily' ? getLast7DaysData() : getWeeklyPeriodData();

  if (trendChartInstance) {
    trendChartInstance.destroy();
    trendChartInstance = null;
  }

  const hasData = values.some((v) => v > 0);
  if (!hasData) {
    canvas.classList.add('hidden');
    emptyMsg.classList.remove('hidden');
    return;
  }

  canvas.classList.remove('hidden');
  emptyMsg.classList.add('hidden');

  trendChartInstance = new Chart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Pengeluaran',
          data: values,
          backgroundColor: '#0f766e',
          borderRadius: 6,
          maxBarThickness: 42,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => `Pengeluaran: ${formatRupiah(ctx.parsed.y)}`,
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (val) =>
              val >= 1000000
                ? `Rp ${(val / 1000000).toFixed(1)}jt`
                : val >= 1000
                ? `Rp ${Math.round(val / 1000)}rb`
                : `Rp ${val}`,
          },
        },
      },
    },
  });
}

function getLast7DaysData() {
  const todayStr = toLocalDateString(new Date());
  const labels = [];
  const values = [];

  for (let i = 6; i >= 0; i--) {
    const dateStr = addDays(todayStr, -i);
    const total = appState.transactions
      .filter((tx) => tx.type === 'expense' && tx.date === dateStr)
      .reduce((sum, tx) => sum + tx.amount, 0);
    labels.push(formatShortDate(dateStr));
    values.push(total);
  }
  return { labels, values };
}

function getWeeklyPeriodData() {
  const { startDate, endDate } = appState.budget;
  const expenses = getActivePeriodTransactions().filter((tx) => tx.type === 'expense');

  const labels = [];
  const values = [];
  let cursor = startDate;
  let weekNum = 1;

  while (cursor <= endDate) {
    const weekEndCandidate = addDays(cursor, 6);
    const weekEnd = weekEndCandidate > endDate ? endDate : weekEndCandidate;
    const total = expenses
      .filter((tx) => tx.date >= cursor && tx.date <= weekEnd)
      .reduce((sum, tx) => sum + tx.amount, 0);

    labels.push(`Mg ${weekNum} (${formatShortDate(cursor)})`);
    values.push(total);

    cursor = addDays(weekEnd, 1);
    weekNum++;
  }
  return { labels, values };
}

// ==========================================================
// Manajemen Transaksi (CRUD & Filter)
// ==========================================================

function populateCategorySelect(type, selectedCategory = null) {
  const select = document.getElementById('tx-category');
  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  select.innerHTML = categories
    .map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`)
    .join('');

  if (selectedCategory && categories.includes(selectedCategory)) {
    select.value = selectedCategory;
  }
}

function populateFilterCategories() {
  const filterCat = document.getElementById('filter-category');
  const currentValue = filterCat.value;
  const allCats = Array.from(new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES]));

  filterCat.innerHTML =
    '<option value="all">Semua Kategori</option>' +
    allCats
      .map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`)
      .join('');

  if (allCats.includes(currentValue)) {
    filterCat.value = currentValue;
  }
}

function getSelectedTxType() {
  const checked = document.querySelector('input[name="tx-type"]:checked');
  return checked ? checked.value : 'expense';
}

function setSelectedTxType(type) {
  const radio = document.querySelector(`input[name="tx-type"][value="${type}"]`);
  if (radio) radio.checked = true;
}

function resetTransactionForm() {
  document.getElementById('tx-id').value = '';
  setSelectedTxType('expense');
  populateCategorySelect('expense');
  document.getElementById('tx-date').value = toLocalDateString(new Date());
  document.getElementById('tx-amount').value = '';
  document.getElementById('tx-description').value = '';
  document.getElementById('tx-form-error').classList.add('hidden');

  document.getElementById('form-title').textContent = 'Catat Transaksi Baru';
  document.getElementById('edit-mode-badge').classList.add('hidden');
  document.getElementById('btn-submit-tx').textContent = 'Simpan Transaksi';
  document.getElementById('btn-cancel-edit').classList.add('hidden');
}

function startEditTransaction(id) {
  const tx = appState.transactions.find((item) => item.id === id);
  if (!tx) return;

  document.getElementById('tx-id').value = tx.id;
  setSelectedTxType(tx.type);
  populateCategorySelect(tx.type, tx.category);
  document.getElementById('tx-date').value = tx.date;
  document.getElementById('tx-amount').value = tx.amount;
  document.getElementById('tx-description').value = tx.description;
  document.getElementById('tx-form-error').classList.add('hidden');

  document.getElementById('form-title').textContent = 'Edit Transaksi';
  document.getElementById('edit-mode-badge').classList.remove('hidden');
  document.getElementById('btn-submit-tx').textContent = 'Simpan Perubahan';
  document.getElementById('btn-cancel-edit').classList.remove('hidden');

  document.querySelector('.form-card').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function deleteTransaction(id) {
  const tx = appState.transactions.find((item) => item.id === id);
  if (!tx) return;

  const confirmed = window.confirm(
    `Hapus transaksi "${tx.description}" (${formatRupiah(tx.amount)})?`
  );
  if (!confirmed) return;

  appState.transactions = appState.transactions.filter((item) => item.id !== id);
  if (document.getElementById('tx-id').value === id) {
    resetTransactionForm();
  }
  saveState();
  renderAll();
  showToast('Transaksi berhasil dihapus.');
}

function handleTransactionSubmit(event) {
  event.preventDefault();

  const errorEl = document.getElementById('tx-form-error');
  const id = document.getElementById('tx-id').value.trim();
  const type = getSelectedTxType();
  const date = document.getElementById('tx-date').value;
  const amount = Number(document.getElementById('tx-amount').value);
  const category = document.getElementById('tx-category').value;
  const description = document.getElementById('tx-description').value.trim();

  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return showFormError(errorEl, 'Pilih tanggal transaksi yang valid.');
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return showFormError(errorEl, 'Nominal harus lebih besar dari Rp 0.');
  }
  if (!description) {
    return showFormError(errorEl, 'Catatan atau deskripsi transaksi wajib diisi.');
  }

  errorEl.classList.add('hidden');

  if (id) {
    const idx = appState.transactions.findIndex((item) => item.id === id);
    if (idx !== -1) {
      appState.transactions[idx] = { id, date, type, category, description, amount };
      showToast('Perubahan transaksi disimpan.');
    }
  } else {
    appState.transactions.push({
      id: generateId(),
      date,
      type,
      category,
      description,
      amount,
    });
    showToast('Transaksi baru ditambahkan.');
  }

  saveState();
  resetTransactionForm();
  renderAll();
}

function renderTransactionList() {
  const search = document.getElementById('filter-search').value.trim().toLowerCase();
  const scope = document.getElementById('filter-scope').value;
  const typeFilter = document.getElementById('filter-type').value;
  const categoryFilter = document.getElementById('filter-category').value;
  const { startDate, endDate } = appState.budget;

  const filtered = appState.transactions
    .filter((tx) => {
      if (scope === 'active' && (tx.date < startDate || tx.date > endDate)) return false;
      if (typeFilter !== 'all' && tx.type !== typeFilter) return false;
      if (categoryFilter !== 'all' && tx.category !== categoryFilter) return false;
      if (
        search &&
        !tx.description.toLowerCase().includes(search) &&
        !tx.category.toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const tbody = document.getElementById('tx-table-body');
  const emptyState = document.getElementById('tx-empty-state');
  document.getElementById('tx-count-label').textContent = `${filtered.length} transaksi ditampilkan`;

  if (filtered.length === 0) {
    tbody.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');
  tbody.innerHTML = filtered
    .map((tx) => {
      const isExpense = tx.type === 'expense';
      const sign = isExpense ? '-' : '+';
      const amountClass = isExpense ? 'text-expense' : 'text-income';

      return `
        <tr>
          <td>${escapeHtml(formatDisplayDate(tx.date))}</td>
          <td>
            <span class="tx-desc">${escapeHtml(tx.description)}</span>
            <span class="tx-cat-badge">${escapeHtml(tx.category)}</span>
          </td>
          <td class="text-right tx-amount ${amountClass}">
            ${sign} ${escapeHtml(formatRupiah(tx.amount))}
          </td>
          <td class="text-right">
            <div class="tx-actions">
              <button type="button" class="btn-icon" data-action="edit" data-id="${escapeHtml(
                tx.id
              )}">Edit</button>
              <button type="button" class="btn-icon delete" data-action="delete" data-id="${escapeHtml(
                tx.id
              )}">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

// ==========================================================
// Modal Pengaturan Budget & Periode
// ==========================================================

function openBudgetModal() {
  const { budget } = appState;
  document.getElementById('budget-period-name').value = budget.name;
  document.getElementById('budget-amount').value = budget.amount;
  document.getElementById('budget-start-date').value = budget.startDate;
  document.getElementById('budget-end-date').value = budget.endDate;
  document.getElementById('budget-form-error').classList.add('hidden');
  document.getElementById('budget-modal').classList.remove('hidden');
}

function closeBudgetModal() {
  document.getElementById('budget-modal').classList.add('hidden');
}

function handleBudgetSubmit(event) {
  event.preventDefault();
  const errorEl = document.getElementById('budget-form-error');
  const name = document.getElementById('budget-period-name').value.trim();
  const amount = Number(document.getElementById('budget-amount').value);
  const startDate = document.getElementById('budget-start-date').value;
  const endDate = document.getElementById('budget-end-date').value;

  if (!name) {
    return showFormError(errorEl, 'Nama periode wajib diisi.');
  }
  if (!Number.isFinite(amount) || amount < 0) {
    return showFormError(errorEl, 'Jumlah anggaran tidak boleh kurang dari nol.');
  }
  if (!startDate || !endDate || startDate > endDate) {
    return showFormError(
      errorEl,
      'Tanggal mulai harus lebih awal atau sama dengan tanggal selesai.'
    );
  }

  appState.budget = { name, amount, startDate, endDate };
  saveState();
  closeBudgetModal();
  renderAll();
  showToast('Pengaturan anggaran dan periode diperbarui.');
}

// ==========================================================
// Backup, Restore, Sample Data & Reset
// ==========================================================

function exportJsonBackup() {
  const payload = {
    app: 'Pocket Saver',
    version: 1,
    exportedAt: new Date().toISOString(),
    data: appState,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `cadangan-keuangan-${toLocalDateString(new Date())}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  showToast('Salinan data berhasil disimpan.');
}

function handleImportJson(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const candidate = parsed && parsed.data ? parsed.data : parsed;

      if (!isValidState(candidate)) {
        window.alert('File ini tidak cocok atau rusak. Pilih file cadangan Pocket Saver.');
        return;
      }

      const confirmed = window.confirm(
        `Pulihkan ${candidate.transactions.length} transaksi untuk periode "${candidate.budget.name}"? Data saat ini akan diganti.`
      );
      if (!confirmed) return;

      appState = candidate;
      saveState();
      resetTransactionForm();
      renderAll();
      showToast('Data berhasil dipulihkan.');
    } catch (err) {
      window.alert('File tidak bisa dibuka. Pastikan file cadangan tidak rusak.');
    }
  };
  reader.readAsText(file);
}

function loadSampleData() {
  if (appState.transactions.length > 0) {
    const confirmed = window.confirm(
      'Mengisi data contoh akan menggantikan data transaksi Anda saat ini. Lanjutkan?'
    );
    if (!confirmed) return;
  }

  const today = toLocalDateString(new Date());
  const { startDate, endDate } = appState.budget;
  const clampToPeriod = (d) => (d < startDate ? startDate : d > endDate ? endDate : d);

  appState.transactions = [
    {
      id: generateId(),
      date: clampToPeriod(today),
      type: 'expense',
      category: 'Makanan & Minuman',
      description: 'Makan siang & kopi',
      amount: 45000,
    },
    {
      id: generateId(),
      date: clampToPeriod(addDays(today, -1)),
      type: 'expense',
      category: 'Transportasi',
      description: 'Isi bensin motor',
      amount: 35000,
    },
    {
      id: generateId(),
      date: clampToPeriod(addDays(today, -2)),
      type: 'expense',
      category: 'Tagihan & Utilitas',
      description: 'Token listrik bulanan',
      amount: 250000,
    },
    {
      id: generateId(),
      date: clampToPeriod(addDays(today, -3)),
      type: 'income',
      category: 'Freelance',
      description: 'Proyek desain kecil',
      amount: 500000,
    },
    {
      id: generateId(),
      date: clampToPeriod(addDays(today, -4)),
      type: 'expense',
      category: 'Belanja',
      description: 'Kebutuhan bulanan rumah',
      amount: 420000,
    },
    {
      id: generateId(),
      date: clampToPeriod(addDays(today, -5)),
      type: 'expense',
      category: 'Hiburan',
      description: 'Langganan streaming & nonton',
      amount: 120000,
    },
  ];

  saveState();
  resetTransactionForm();
  renderAll();
  showToast('Data contoh berhasil dimuat.');
}

function resetAllData() {
  const confirmed = window.confirm(
    'Semua catatan transaksi dan pengaturan budget akan dihapus. Yakin ingin reset?'
  );
  if (!confirmed) return;

  appState = createDefaultState();
  saveState();
  resetTransactionForm();
  renderAll();
  showToast('Semua data telah direset.');
}

// ==========================================================
// Helper UI & Event Binding
// ==========================================================

function showFormError(el, message) {
  el.textContent = message;
  el.classList.remove('hidden');
}

function showToast(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 3000);
}

function renderAll() {
  renderDashboard();
  renderTransactionList();
  renderCharts();
}

function initApp() {
  populateCategorySelect('expense');
  populateFilterCategories();
  resetTransactionForm();
  renderAll();

  // Pergantian tipe transaksi pada form
  document.querySelectorAll('input[name="tx-type"]').forEach((radio) => {
    radio.addEventListener('change', (e) => {
      populateCategorySelect(e.target.value);
    });
  });

  // Submit & batal edit transaksi
  document
    .getElementById('transaction-form')
    .addEventListener('submit', handleTransactionSubmit);
  document
    .getElementById('btn-cancel-edit')
    .addEventListener('click', resetTransactionForm);

  // Delegasi klik edit & hapus pada tabel transaksi
  document.getElementById('tx-table-body').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === 'edit') startEditTransaction(id);
    if (action === 'delete') deleteTransaction(id);
  });

  // Filter daftar transaksi
  ['filter-search', 'filter-scope', 'filter-type', 'filter-category'].forEach((id) => {
    const eventName = id === 'filter-search' ? 'input' : 'change';
    document.getElementById(id).addEventListener(eventName, renderTransactionList);
  });

  // Tab grafik pola pengeluaran
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      activeChartMode = btn.dataset.chartMode;
      renderTrendChart();
    });
  });

  // Modal budget
  document.getElementById('btn-budget-modal').addEventListener('click', openBudgetModal);
  document
    .getElementById('btn-close-budget-modal')
    .addEventListener('click', closeBudgetModal);
  document
    .getElementById('btn-cancel-budget-modal')
    .addEventListener('click', closeBudgetModal);
  document.getElementById('budget-modal').addEventListener('click', (e) => {
    if (e.target.id === 'budget-modal') closeBudgetModal();
  });
  document.getElementById('budget-form').addEventListener('submit', handleBudgetSubmit);

  // Backup, restore, sample & reset
  document.getElementById('btn-export-json').addEventListener('click', exportJsonBackup);
  document.getElementById('input-import-json').addEventListener('change', handleImportJson);
  document.getElementById('btn-load-sample').addEventListener('click', loadSampleData);
  document.getElementById('btn-reset-data').addEventListener('click', resetAllData);
}

document.addEventListener('DOMContentLoaded', initApp);
