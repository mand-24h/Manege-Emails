/* ══════════════════════════════════════════════════════
   إدارة إيميلات — App Logic
   ══════════════════════════════════════════════════════ */

let currentUser = null;
let allMyEmails = [];
let allStaffEmails = [];
let currentFilter = 'all';

// ── Loader ────────────────────────────────────────────
function showLoader() { document.getElementById('loader').classList.remove('hidden'); }
function hideLoader() { setTimeout(() => document.getElementById('loader').classList.add('hidden'), 800); }

// ── Toast ─────────────────────────────────────────────
function toast(msg, type = 'success') {
  const icons = { success: '✅', error: '❌', warning: '⚠️', info: 'ℹ️' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${icons[type] || '💬'}</span><span>${msg}</span>`;
  document.getElementById('toast-container').appendChild(el);
  playSound(type);
  setTimeout(() => el.remove(), 3500);
}

// ── Sound Effects ─────────────────────────────────────
function playSound(type) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain); gain.connect(ctx.destination);
    const sounds = { success: [523, 659], error: [300, 200], warning: [440, 380] };
    const freqs = sounds[type] || [440];
    osc.frequency.setValueAtTime(freqs[0], ctx.currentTime);
    if (freqs[1]) osc.frequency.setValueAtTime(freqs[1], ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
    osc.start(ctx.currentTime); osc.stop(ctx.currentTime + 0.3);
  } catch(e) {}
}

// ── API ───────────────────────────────────────────────
async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  return res.json();
}

// ── Login ─────────────────────────────────────────────
async function doLogin() {
  const username = document.getElementById('login-username').value.trim();
  const errEl = document.getElementById('login-error');
  errEl.textContent = '';

  if (!username) { errEl.textContent = 'أدخل اليوزرنيم'; return; }

  showLoader();
  const data = await api('/api/login', { method: 'POST', body: JSON.stringify({ username }) });
  hideLoader();

  if (!data.success) { errEl.textContent = data.error; return; }

  await initApp();
}

document.getElementById('login-username')?.addEventListener('keydown', e => {
  if (e.key === 'Enter') doLogin();
});

async function doLogout() {
  await api('/api/logout', { method: 'POST' });
  currentUser = null;
  document.getElementById('page-login').classList.add('active');
  document.getElementById('page-app').classList.remove('active');
  document.getElementById('login-username').value = '';
}

// ── Init ──────────────────────────────────────────────
async function initApp() {
  showLoader();
  const me = await api('/api/me');
  if (!me || !me.username) { hideLoader(); return; }

  currentUser = me;

  document.getElementById('page-login').classList.remove('active');
  document.getElementById('page-app').classList.add('active');

  // Set user info
  document.getElementById('nav-avatar').textContent = me.displayName?.[0] || me.username[0].toUpperCase();
  document.getElementById('nav-username').textContent = me.displayName || me.username;
  document.getElementById('nav-role').textContent = roleLabel(me.role);
  document.getElementById('dash-username').textContent = me.displayName || me.username;

  // Show role-specific nav
  if (['staff', 'owner'].includes(me.role)) {
    document.querySelectorAll('.staff-only').forEach(el => el.style.display = '');
  }
  if (me.role === 'owner') {
    document.querySelectorAll('.owner-only').forEach(el => el.style.display = '');
  }

  // Date
  document.getElementById('current-date').textContent = new Date().toLocaleDateString('ar-SA', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });

  await loadDashboard();
  hideLoader();
}

function roleLabel(role) {
  return { owner: 'المالك 👑', staff: 'الإدارة ⚡', user: 'مستخدم' }[role] || role;
}

// ── Navigation ────────────────────────────────────────
async function navigate(page, el) {
  showLoader();

  document.querySelectorAll('.content-section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  const section = document.getElementById(`section-${page}`);
  if (section) section.classList.add('active');
  if (el) el.classList.add('active');

  // Load data per page
  switch(page) {
    case 'dashboard': await loadDashboard(); break;
    case 'my-emails': await loadMyEmails(); break;
    case 'add-email': break;
    case 'search': break;
    case 'staff': await loadStaff(); break;
    case 'problems': await loadProblems(); break;
    case 'owner': await loadOwner(); break;
  }

  hideLoader();
  return false;
}

// ── Dashboard ─────────────────────────────────────────
async function loadDashboard() {
  const emails = await api('/api/emails');
  allMyEmails = emails;

  const now = new Date();
  const total = emails.length;
  const active = emails.filter(e => e.status === 'active').length;
  const nearClose = emails.filter(e => new Date(e.closingDate) <= now).length;
  const problems = emails.filter(e => ['not_exists','unknown'].includes(e.checkStatus)).length;

  animateNum('stat-total', total);
  animateNum('stat-active', active);
  animateNum('stat-near-close', nearClose);
  animateNum('stat-problems', problems);

  document.getElementById('nav-email-count').textContent = total;

  // Close list
  const needClose = emails.filter(e => new Date(e.closingDate) <= now);
  const closeList = document.getElementById('close-list');
  const closeCount = document.getElementById('close-count');
  closeCount.textContent = needClose.length;

  if (needClose.length === 0) {
    closeList.innerHTML = '<div class="empty-state small">لا يوجد إيميلات تحتاج إغلاق 🎉</div>';
  } else {
    closeList.innerHTML = needClose.map(e => `
      <div class="email-mini-item">
        <div class="email-addr">${e.email}</div>
        <button class="close-btn" onclick="closeEmail('${e.id}')">تم الإغلاق ✓</button>
      </div>
    `).join('');
  }

  // Recent list
  const recent = [...emails].sort((a,b) => new Date(b.addedAt) - new Date(a.addedAt)).slice(0,5);
  const recentList = document.getElementById('recent-list');
  if (recent.length === 0) {
    recentList.innerHTML = '<div class="empty-state small">ما أضفت إيميلات بعد</div>';
  } else {
    recentList.innerHTML = recent.map(e => `
      <div class="email-mini-item">
        <div class="email-addr">${e.email}</div>
        <span style="font-size:11px;color:var(--text-dim)">${formatDate(e.addedAt)}</span>
      </div>
    `).join('');
  }
}

function animateNum(id, target) {
  const el = document.getElementById(id);
  if (!el) return;
  let start = 0; const duration = 600;
  const startTime = performance.now();
  function update(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    el.textContent = Math.floor(progress * target);
    if (progress < 1) requestAnimationFrame(update);
    else el.textContent = target;
  }
  requestAnimationFrame(update);
}

// ── My Emails ─────────────────────────────────────────
async function loadMyEmails() {
  const emails = await api('/api/emails');
  allMyEmails = emails;
  renderEmailsGrid('emails-grid', emails, false);
}

function filterEmails(filter, btn) {
  currentFilter = filter;
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');

  const now = new Date();
  let filtered = allMyEmails;
  if (filter === 'active') filtered = allMyEmails.filter(e => e.status === 'active' && new Date(e.closingDate) > now);
  if (filter === 'need-close') filtered = allMyEmails.filter(e => new Date(e.closingDate) <= now);
  if (filter === 'problem') filtered = allMyEmails.filter(e => ['not_exists','unknown'].includes(e.checkStatus));

  renderEmailsGrid('emails-grid', filtered, false);
}

function renderEmailsGrid(containerId, emails, showOwner, canEdit = false) {
  const grid = document.getElementById(containerId);
  if (!grid) return;

  if (emails.length === 0) {
    grid.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">📭</div>
        <div>ما في نتائج</div>
      </div>`;
    return;
  }

  const now = new Date();
  grid.innerHTML = emails.map((e, i) => {
    const isNeedClose = new Date(e.closingDate) <= now;
    const isProblem = ['not_exists','unknown'].includes(e.checkStatus);
    const daysLeft = Math.max(0, Math.ceil((new Date(e.expiresAt) - now) / (1000*60*60*24)));
    const daysToClose = Math.max(0, Math.ceil((new Date(e.closingDate) - now) / (1000*60*60*24)));
    const progressPct = Math.min(100, Math.max(0, ((225 - daysLeft) / 225) * 100));

    const cardClass = isNeedClose ? 'need-close' : (isProblem ? 'problem' : '');

    return `
    <div class="email-card ${cardClass}" style="animation-delay:${i * 0.05}s">
      <div class="email-card-header">
        <div>
          <div class="email-addr-main">${e.email}</div>
          ${showOwner ? `<div class="email-owner-tag" style="margin-top:6px">👤 ${e.ownerDisplay || e.owner}</div>` : ''}
        </div>
        <span class="status-dot ${isNeedClose ? 'warn' : (isProblem ? 'danger' : 'active')}"></span>
      </div>
      <div class="email-meta">
        <div class="meta-row">
          <span class="meta-label">تاريخ الإضافة</span>
          <span class="meta-val">${formatDate(e.addedAt)}</span>
        </div>
        <div class="meta-row">
          <span class="meta-label">موعد الإغلاق</span>
          <span class="meta-val" style="color:${isNeedClose?'var(--warning)':'inherit'}">${isNeedClose ? '⚠️ متأخر' : `${daysToClose} يوم`}</span>
        </div>
        <div class="meta-row">
          <span class="meta-label">ينتهي بعد</span>
          <span class="meta-val">${daysLeft} يوم</span>
        </div>
        <div class="meta-row">
          <span class="meta-label">حالة الفحص</span>
          <span class="check-status ${e.checkStatus}">${checkLabel(e.checkStatus)}</span>
        </div>
      </div>
      <div class="days-bar"><div class="days-fill" style="width:${progressPct}%;background:${progressPct > 80 ? 'var(--danger)' : (progressPct > 50 ? 'var(--warning)' : 'var(--success)')}"></div></div>
      <div class="email-actions" style="margin-top:14px">
        ${isNeedClose ? `<button class="action-btn warn" onclick="closeEmail('${e.id}')">تم الإغلاق ✓</button>` : ''}
        ${canEdit || currentUser?.role === 'owner' ? `<button class="action-btn" onclick="editEmailModal('${e.id}', '${e.email}', '${e.password}')">✏️ تعديل</button>` : ''}
        <button class="action-btn danger" onclick="deleteEmail('${e.id}')">🗑️ حذف</button>
      </div>
    </div>`;
  }).join('');
}

function checkLabel(s) {
  return { live: '✅ شغال', not_exists: '❌ مو موجود', unknown: '❓ غير واضح' }[s] || '❓ غير واضح';
}

function formatDate(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleDateString('ar-SA', { year:'numeric', month:'short', day:'numeric' });
}

// ── Add Email ─────────────────────────────────────────
async function addSingleEmail() {
  const email = document.getElementById('single-email').value.trim();
  const password = document.getElementById('single-password').value.trim();

  if (!email) { toast('أدخل الإيميل', 'warning'); return; }

  showLoader();
  const data = await api('/api/emails', {
    method: 'POST',
    body: JSON.stringify({ emails: [{ email, password }] })
  });
  hideLoader();

  if (!data.success) { toast(data.error || 'فيه خطأ', 'error'); return; }

  const result = data.results[0];
  if (result.success) {
    toast('تم إضافة الإيميل ✅', 'success');
    document.getElementById('single-email').value = '';
    document.getElementById('single-password').value = '';
    showAddResults(data.results);
  } else {
    toast(result.reason, 'error');
  }
}

async function addBulkEmails() {
  const raw = document.getElementById('bulk-emails').value.trim();
  if (!raw) { toast('أدخل الإيميلات', 'warning'); return; }

  const lines = raw.split('\n').filter(l => l.trim());
  const emails = lines.map(l => {
    const [email, ...passParts] = l.split(':');
    return { email: email?.trim(), password: passParts.join(':').trim() };
  }).filter(e => e.email);

  if (emails.length === 0) { toast('ما في إيميلات صحيحة', 'warning'); return; }

  showLoader();
  const data = await api('/api/emails', { method: 'POST', body: JSON.stringify({ emails }) });
  hideLoader();

  const ok = data.results?.filter(r => r.success).length || 0;
  const fail = data.results?.filter(r => !r.success).length || 0;
  toast(`تم إضافة ${ok} إيميل${fail ? ` وفشل ${fail}` : ''}`, ok > 0 ? 'success' : 'error');
  showAddResults(data.results);
}

function showAddResults(results) {
  const el = document.getElementById('add-results');
  el.style.display = 'flex';
  el.innerHTML = results.map(r => `
    <div class="result-item ${r.success ? 'success' : 'error'}">
      ${r.success ? '✅' : '❌'}
      <span style="font-family:var(--mono);font-size:12px">${r.email}</span>
      ${!r.success ? `<span style="color:var(--text-muted);font-size:12px">— ${r.reason}</span>` : ''}
    </div>
  `).join('');
}

// ── Password Generator ────────────────────────────────
function generatePassword(targetId) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%';
  let pass = '';
  for (let i = 0; i < 16; i++) pass += chars[Math.floor(Math.random() * chars.length)];
  document.getElementById(targetId).value = pass;
}

function selectPassBox(el, targetId, type) {
  document.querySelectorAll('.pass-box').forEach(b => b.classList.remove('selected'));
  el.classList.add('selected');

  const alpha = 'abcdefghijklmnopqrstuvwxyz';
  const nums = '0123456789';
  const special = '!@#$%&*';
  let charset = '';

  if (type === 'letters') charset = alpha + alpha.toUpperCase();
  else if (type === 'numbers') charset = nums;
  else if (type === 'mixed') charset = alpha + alpha.toUpperCase() + nums;
  else charset = alpha + alpha.toUpperCase() + nums + special;

  let pass = '';
  for (let i = 0; i < 14; i++) pass += charset[Math.floor(Math.random() * charset.length)];
  document.getElementById(targetId).value = pass;
}

// ── Close / Delete Email ──────────────────────────────
async function closeEmail(id) {
  if (!confirm('تأكد: تم إغلاق الإيميل؟')) return;
  showLoader();
  await api(`/api/emails/${id}/close`, { method: 'DELETE' });
  toast('تم إغلاق الإيميل ✓', 'success');
  await loadDashboard();
  hideLoader();
}

async function deleteEmail(id) {
  if (!confirm('تأكد: تبي تحذف الإيميل؟')) return;
  showLoader();
  await api(`/api/emails/${id}`, { method: 'DELETE' });
  toast('تم الحذف', 'warning');
  // Reload current page
  const active = document.querySelector('.content-section.active');
  if (active?.id === 'section-my-emails') await loadMyEmails();
  else if (active?.id === 'section-dashboard') await loadDashboard();
  else if (active?.id === 'section-staff') await loadStaff();
  else if (active?.id === 'section-owner') await loadOwner();
  else if (active?.id === 'section-search') doSearch();
  hideLoader();
}

// ── Edit Modal ────────────────────────────────────────
function editEmailModal(id, email, password) {
  document.getElementById('modal-title').textContent = 'تعديل الإيميل';
  document.getElementById('modal-body').innerHTML = `
    <div class="form-group">
      <label>الإيميل</label>
      <input type="email" id="edit-email" value="${email}" dir="ltr">
    </div>
    <div class="form-group">
      <label>الباسورد</label>
      <input type="text" id="edit-password" value="${password}" dir="ltr">
    </div>
    <button class="btn-primary" onclick="saveEdit('${id}')">حفظ التغييرات</button>
  `;
  document.getElementById('modal-overlay').classList.add('open');
}

async function saveEdit(id) {
  const email = document.getElementById('edit-email').value.trim();
  const password = document.getElementById('edit-password').value.trim();
  showLoader();
  await api(`/api/owner/emails/${id}`, { method: 'PUT', body: JSON.stringify({ email, password }) });
  closeModal();
  toast('تم التحديث ✅', 'success');
  await loadOwner();
  hideLoader();
}

function closeModal() {
  document.getElementById('modal-overlay').classList.remove('open');
}

// ── Search ────────────────────────────────────────────
let searchTimer;
function doSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    const q = document.getElementById('search-input').value.trim();
    if (!q) {
      document.getElementById('search-results').innerHTML = `
        <div class="empty-state"><div class="empty-icon">🔍</div><div>ابدأ الكتابة للبحث</div></div>`;
      return;
    }
    const results = await api(`/api/emails/search?q=${encodeURIComponent(q)}`);
    renderEmailsGrid('search-results', results, currentUser?.role !== 'user');
  }, 300);
}

// ── Staff ─────────────────────────────────────────────
async function loadStaff() {
  const [all, alerts] = await Promise.all([
    api('/api/staff/all'),
    api('/api/staff/alerts')
  ]);
  allStaffEmails = all;

  // Alerts
  const alertsEl = document.getElementById('staff-alerts');
  const alertEntries = Object.entries(alerts);
  if (alertEntries.length === 0) {
    alertsEl.innerHTML = '<div style="color:var(--text-muted);font-size:13px;margin-bottom:8px">✅ ما في تنبيهات الحين</div>';
  } else {
    alertsEl.innerHTML = alertEntries.map(([username, info]) => `
      <div class="alert-card">
        <div class="alert-info">
          ⚠️ اليوزر <strong>${info.displayName}</strong>
          <span> عنده ${info.count} إيميل يحتاج إغلاق</span>
        </div>
        <button class="close-btn" onclick="bulkClose('${username}')">تم الإغلاق ✓</button>
      </div>
    `).join('');

    // Update nav badge
    const badge = document.getElementById('nav-alert-count');
    badge.textContent = alertEntries.length;
    badge.style.display = '';
  }

  renderEmailsGrid('staff-emails-grid', all, true);
}

async function bulkClose(username) {
  if (!confirm(`تأكد: تم إغلاق إيميلات ${username}؟`)) return;
  showLoader();
  // Close each email for this user
  const all = await api('/api/staff/all');
  const now = new Date();
  const toClose = all.filter(e => e.owner === username && new Date(e.closingDate) <= now);
  for (const e of toClose) {
    await api(`/api/emails/${e.id}/close`, { method: 'DELETE' });
  }
  toast(`تم إغلاق إيميلات ${username} ✓`, 'success');
  await loadStaff();
  hideLoader();
}

function filterStaffEmails() {
  const q = document.getElementById('staff-search').value.toLowerCase();
  const filtered = allStaffEmails.filter(e => e.email.includes(q) || e.owner.includes(q));
  renderEmailsGrid('staff-emails-grid', filtered, true);
}

// ── Problems ──────────────────────────────────────────
async function loadProblems() {
  const problems = await api('/api/emails/problems');
  const grid = document.getElementById('problems-grid');

  if (problems.length === 0) {
    grid.innerHTML = `<div class="empty-state"><div class="empty-icon">✅</div><div>ما في إيميلات فيها مشاكل</div></div>`;
    return;
  }

  grid.innerHTML = problems.map((e, i) => `
    <div class="email-card problem" style="animation-delay:${i * 0.05}s">
      <div class="email-card-header">
        <div>
          <div class="email-addr-main">${e.email}</div>
          <div class="email-owner-tag" style="margin-top:6px">👤 ${e.ownerDisplay}</div>
        </div>
        <span class="status-dot danger"></span>
      </div>
      <div class="email-meta">
        <div class="meta-row">
          <span class="meta-label">السبب</span>
          <span style="color:var(--danger);font-size:12px;font-weight:600">${e.reason}</span>
        </div>
        <div class="meta-row">
          <span class="meta-label">آخر فحص</span>
          <span class="meta-val">${e.lastChecked ? formatDate(e.lastChecked) : 'لم يُفحص'}</span>
        </div>
      </div>
      <div class="email-actions" style="margin-top:14px">
        <button class="action-btn danger" onclick="deleteEmail('${e.id}')">🗑️ حذف</button>
      </div>
    </div>
  `).join('');
}

// ── Owner ─────────────────────────────────────────────
async function loadOwner() {
  const [stats, all, users] = await Promise.all([
    api('/api/owner/stats'),
    api('/api/staff/all'),
    api('/api/owner/users')
  ]);

  animateNum('owner-stat-users', stats.users);
  animateNum('owner-stat-total', stats.total);
  animateNum('owner-stat-active', stats.active);
  animateNum('owner-stat-problems', stats.problems);

  // User select
  const sel = document.getElementById('owner-add-user');
  sel.innerHTML = Object.keys(users).map(u => `<option value="${u}">${users[u].displayName || u}</option>`).join('');

  // Users list
  document.getElementById('owner-users-list').innerHTML = Object.entries(users).map(([u, info]) => `
    <div class="owner-user-row">
      <div>
        <div style="font-weight:600;font-size:13px">${info.displayName || u}</div>
        <div style="color:var(--text-dim);font-size:11px">@${u} — ${info.emailCount} إيميل</div>
      </div>
      <span class="role-badge ${info.role}">${roleLabel(info.role)}</span>
    </div>
  `).join('');

  renderEmailsGrid('owner-emails-grid', all, true, true);
}

async function ownerAddEmail() {
  const username = document.getElementById('owner-add-user').value;
  const email = document.getElementById('owner-add-email').value.trim();
  const password = document.getElementById('owner-add-password').value.trim();

  if (!email) { toast('أدخل الإيميل', 'warning'); return; }

  showLoader();
  const data = await api('/api/owner/emails', {
    method: 'POST',
    body: JSON.stringify({ username, email, password })
  });
  hideLoader();

  if (data.success) {
    toast('تم الإضافة ✅', 'success');
    document.getElementById('owner-add-email').value = '';
    document.getElementById('owner-add-password').value = '';
    await loadOwner();
  } else {
    toast(data.error, 'error');
  }
}

async function runManualCheck() {
  showLoader();
  await api('/api/owner/check', { method: 'POST' });
  toast('بدأ الفحص في الخلفية 🔍', 'info');
  hideLoader();
}

// ── Sidebar Toggle ────────────────────────────────────
function toggleSidebar() {
  document.getElementById('sidebar').classList.toggle('open');
}

// ── Init on load ──────────────────────────────────────
window.addEventListener('DOMContentLoaded', async () => {
  showLoader();
  // Check if already logged in
  try {
    const me = await api('/api/me');
    if (me && me.username) {
      await initApp();
      return;
    }
  } catch(e) {}
  hideLoader();
});
