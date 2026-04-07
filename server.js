const express = require('express');
const session = require('express-session');
const cron = require('node-cron');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3000;

// ── Middleware ────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(session({
  secret: 'email-manager-secret-2024',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 }
}));

// ── DB Helper ─────────────────────────────────────────────
const DB_PATH = path.join(__dirname, 'data', 'db.json');

function readDB() {
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function writeDB(data) {
  fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

// ── Auth Middleware ───────────────────────────────────────
function requireAuth(req, res, next) {
  if (!req.session.user) return res.redirect('/');
  next();
}

function requireStaff(req, res, next) {
  if (!req.session.user) return res.redirect('/');
  if (!['staff', 'owner'].includes(req.session.user.role)) {
    return res.status(403).json({ error: 'ما عندك صلاحية' });
  }
  next();
}

function requireOwner(req, res, next) {
  if (!req.session.user) return res.redirect('/');
  if (req.session.user.role !== 'owner') {
    return res.status(403).json({ error: 'هذي الصفحة للمالك فقط' });
  }
  next();
}

// ── Routes ────────────────────────────────────────────────

// Login
app.post('/api/login', (req, res) => {
  const { username } = req.body;
  if (!username) return res.json({ success: false, error: 'أدخل اليوزرنيم' });

  const db = readDB();
  const user = db.users[username.toLowerCase()];

  if (!user) return res.json({ success: false, error: 'اليوزر هذا ما موجود' });

  req.session.user = { username: username.toLowerCase(), ...user };
  res.json({ success: true, role: user.role });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy();
  res.json({ success: true });
});

app.get('/api/me', requireAuth, (req, res) => {
  res.json(req.session.user);
});

// ── Email Routes ──────────────────────────────────────────

// Get my emails
app.get('/api/emails', requireAuth, (req, res) => {
  const db = readDB();
  const username = req.session.user.username;
  const userEmails = db.emails[username] || [];
  res.json(userEmails);
});

// Add emails
app.post('/api/emails', requireAuth, (req, res) => {
  const { emails } = req.body; // array of {email, password}
  if (!emails || !Array.isArray(emails)) return res.json({ success: false, error: 'بيانات غلط' });

  const db = readDB();
  const username = req.session.user.username;
  if (!db.emails[username]) db.emails[username] = [];

  const results = [];
  const allEmails = Object.values(db.emails).flat().map(e => e.email.toLowerCase());

  for (const item of emails) {
    const emailLower = item.email.toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailLower)) {
      results.push({ email: item.email, success: false, reason: 'صيغة الإيميل غلط' });
      continue;
    }
    if (allEmails.includes(emailLower)) {
      results.push({ email: item.email, success: false, reason: 'الإيميل موجود مسبقاً' });
      continue;
    }

    const now = new Date();
    const newEmail = {
      id: Date.now() + Math.random().toString(36).slice(2),
      email: emailLower,
      password: item.password || '',
      addedAt: now.toISOString(),
      closingDate: new Date(now.getTime() + 28 * 24 * 60 * 60 * 1000).toISOString(),
      expiresAt: new Date(now.getTime() + 225 * 24 * 60 * 60 * 1000).toISOString(),
      status: 'active',
      checkStatus: 'unknown',
      lastChecked: null
    };

    db.emails[username].push(newEmail);
    allEmails.push(emailLower);
    results.push({ email: item.email, success: true });
  }

  writeDB(db);
  res.json({ success: true, results });
});

// Close email (mark done & delete)
app.delete('/api/emails/:id/close', requireAuth, (req, res) => {
  const db = readDB();
  const username = req.session.user.username;
  if (!db.emails[username]) return res.json({ success: false });

  db.emails[username] = db.emails[username].filter(e => e.id !== req.params.id);
  writeDB(db);
  res.json({ success: true });
});

// Delete email (owner/staff)
app.delete('/api/emails/:id', requireAuth, (req, res) => {
  const db = readDB();
  const { user } = req.session;

  if (user.role === 'user') {
    // user can only delete their own
    if (!db.emails[user.username]) return res.json({ success: false });
    db.emails[user.username] = db.emails[user.username].filter(e => e.id !== req.params.id);
  } else {
    // staff/owner can delete from anyone
    for (const u of Object.keys(db.emails)) {
      db.emails[u] = db.emails[u].filter(e => e.id !== req.params.id);
    }
  }

  writeDB(db);
  res.json({ success: true });
});

// Search emails
app.get('/api/emails/search', requireAuth, (req, res) => {
  const { q } = req.query;
  const db = readDB();
  const { user } = req.session;
  const results = [];

  const usersToSearch = ['user'].includes(user.role)
    ? [user.username]
    : Object.keys(db.emails);

  for (const u of usersToSearch) {
    const emails = db.emails[u] || [];
    for (const e of emails) {
      if (e.email.includes(q?.toLowerCase() || '')) {
        results.push({ ...e, owner: u, ownerDisplay: db.users[u]?.displayName || u });
      }
    }
  }

  res.json(results);
});

// ── Staff Routes ──────────────────────────────────────────

app.get('/api/staff/all', requireStaff, (req, res) => {
  const db = readDB();
  const all = [];
  for (const [username, emails] of Object.entries(db.emails)) {
    for (const e of emails) {
      all.push({ ...e, owner: username, ownerDisplay: db.users[username]?.displayName || username });
    }
  }
  res.json(all);
});

app.get('/api/staff/alerts', requireStaff, (req, res) => {
  const db = readDB();
  const now = new Date();
  const alerts = {};

  for (const [username, emails] of Object.entries(db.emails)) {
    const needsClose = emails.filter(e => {
      const closing = new Date(e.closingDate);
      return now >= closing && e.status === 'active';
    });
    if (needsClose.length > 0) {
      alerts[username] = {
        displayName: db.users[username]?.displayName || username,
        count: needsClose.length,
        emails: needsClose
      };
    }
  }
  res.json(alerts);
});

// ── Owner Routes ──────────────────────────────────────────

app.get('/api/owner/stats', requireOwner, (req, res) => {
  const db = readDB();
  const now = new Date();
  let total = 0, active = 0, nearClose = 0, problems = 0;

  for (const emails of Object.values(db.emails)) {
    for (const e of emails) {
      total++;
      if (e.status === 'active') active++;
      const closing = new Date(e.closingDate);
      if (now >= closing) nearClose++;
      if (e.checkStatus === 'not_exists' || e.checkStatus === 'unknown') problems++;
    }
  }

  res.json({ total, active, nearClose, problems, users: Object.keys(db.users).length });
});

app.put('/api/owner/emails/:id', requireOwner, (req, res) => {
  const db = readDB();
  const { email, password, status } = req.body;

  for (const u of Object.keys(db.emails)) {
    const idx = db.emails[u].findIndex(e => e.id === req.params.id);
    if (idx !== -1) {
      if (email) db.emails[u][idx].email = email;
      if (password) db.emails[u][idx].password = password;
      if (status) db.emails[u][idx].status = status;
      writeDB(db);
      return res.json({ success: true });
    }
  }
  res.json({ success: false, error: 'الإيميل ما لقيته' });
});

// Add email for any user (owner only)
app.post('/api/owner/emails', requireOwner, (req, res) => {
  const { username, email, password } = req.body;
  const db = readDB();

  if (!db.users[username]) return res.json({ success: false, error: 'اليوزر ما موجود' });
  if (!db.emails[username]) db.emails[username] = [];

  const allEmails = Object.values(db.emails).flat().map(e => e.email.toLowerCase());
  if (allEmails.includes(email.toLowerCase())) {
    return res.json({ success: false, error: 'الإيميل موجود مسبقاً' });
  }

  const now = new Date();
  db.emails[username].push({
    id: Date.now() + Math.random().toString(36).slice(2),
    email: email.toLowerCase(),
    password: password || '',
    addedAt: now.toISOString(),
    closingDate: new Date(now.getTime() + 28 * 24 * 60 * 60 * 1000).toISOString(),
    expiresAt: new Date(now.getTime() + 225 * 24 * 60 * 60 * 1000).toISOString(),
    status: 'active',
    checkStatus: 'unknown',
    lastChecked: null
  });

  writeDB(db);
  res.json({ success: true });
});

// Users management (owner)
app.get('/api/owner/users', requireOwner, (req, res) => {
  const db = readDB();
  const result = {};
  for (const [u, info] of Object.entries(db.users)) {
    result[u] = { ...info, emailCount: (db.emails[u] || []).length };
  }
  res.json(result);
});

// ── Email Checker (SMTP) ──────────────────────────────────
const dns = require('dns').promises;
const net = require('net');

async function smtpCheck(email) {
  return new Promise((resolve) => {
    const socket = net.createConnection(25, 'gmail-smtp-in.l.google.com');
    socket.setTimeout(8000);
    let step = 0;

    socket.on('data', data => {
      const msg = data.toString();
      if (step === 0) { socket.write('HELO test.com\r\n'); step++; }
      else if (step === 1) { socket.write('MAIL FROM:<test@test.com>\r\n'); step++; }
      else if (step === 2) { socket.write(`RCPT TO:<${email}>\r\n`); step++; }
      else {
        socket.end();
        if (msg.includes('250')) resolve('live');
        else if (msg.includes('550')) resolve('not_exists');
        else resolve('unknown');
      }
    });
    socket.on('error', () => resolve('unknown'));
    socket.on('timeout', () => { socket.destroy(); resolve('unknown'); });
  });
}

async function runEmailCheck() {
  const db = readDB();
  const now = new Date();

  for (const [username, emails] of Object.entries(db.emails)) {
    for (let i = 0; i < emails.length; i++) {
      const e = emails[i];
      // Auto delete after 225 days
      if (new Date(e.expiresAt) <= now) {
        db.emails[username].splice(i, 1);
        i--;
        continue;
      }
      // SMTP check (only gmail for now)
      if (e.email.endsWith('@gmail.com')) {
        try {
          const result = await smtpCheck(e.email);
          db.emails[username][i].checkStatus = result;
          db.emails[username][i].lastChecked = now.toISOString();
        } catch {
          db.emails[username][i].checkStatus = 'unknown';
        }
      }
    }
  }
  writeDB(db);
  console.log('[Checker] تم فحص الإيميلات:', new Date().toLocaleString('ar-SA'));
}

// Run check every 24 hours
cron.schedule('0 3 * * *', runEmailCheck);

// Problems emails endpoint
app.get('/api/emails/problems', requireStaff, (req, res) => {
  const db = readDB();
  const problems = [];
  for (const [username, emails] of Object.entries(db.emails)) {
    for (const e of emails) {
      if (e.checkStatus === 'not_exists' || e.checkStatus === 'unknown') {
        problems.push({
          ...e,
          owner: username,
          ownerDisplay: db.users[username]?.displayName || username,
          reason: e.checkStatus === 'not_exists' ? 'الإيميل مو موجود' : 'فيه مشكلة غير واضحة'
        });
      }
    }
  }
  res.json(problems);
});

// Manual check trigger (owner)
app.post('/api/owner/check', requireOwner, async (req, res) => {
  res.json({ success: true, message: 'بدأ الفحص في الخلفية' });
  runEmailCheck().catch(console.error);
});

// ── Serve SPA ─────────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`✅ السيرفر شغال على http://localhost:${PORT}`);
});
