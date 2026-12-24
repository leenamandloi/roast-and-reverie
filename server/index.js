import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import { db, dbUrl, isLocalDb, initDb, hashPassword, verifyPassword } from './db.js';

const SESSION_COOKIE = 'rr_session';
const SESSION_DAYS = 7;
const SESSION_MS = SESSION_DAYS * 24 * 60 * 60 * 1000;
const PHONE_RE = /^[0-9+ -]{8,15}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const allowedOrigins = (process.env.ALLOWED_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);
const cafeTz = process.env.CAFE_TIMEZONE || 'Asia/Kolkata';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(
  cors(allowedOrigins.length ? { origin: allowedOrigins, credentials: true } : { origin: true, credentials: true }),
  express.json({ limit: '20kb' })
);

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const cleanStr = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const hashToken = token => crypto.createHash('sha256').update(token).digest('hex');

function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try { out[k] = decodeURIComponent(v); } catch { out[k] = v; }
  }
  return out;
}

function isSecureRequest(req) {
  return Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
}

function cookieAttrs(req, maxAge) {
  const secure = isSecureRequest(req);
  const crossOrigin = allowedOrigins.length > 0 && secure;
  const parts = [
    'Path=/',
    'HttpOnly',
    `SameSite=${crossOrigin ? 'None' : 'Lax'}`,
    `Max-Age=${maxAge}`
  ];
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

function setSessionCookie(req, res, token) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${encodeURIComponent(token)}; ${cookieAttrs(req, SESSION_DAYS * 24 * 60 * 60)}`);
}

function clearSessionCookie(req, res) {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; ${cookieAttrs(req, 0)}`);
}

async function createSession(req, res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + SESSION_MS).toISOString();
  await db.execute({
    sql: 'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
    args: [hashToken(token), userId, expiresAt]
  });
  setSessionCookie(req, res, token);
}

const publicUser = row => ({
  id: row.id,
  name: row.name,
  email: row.email,
  phone: row.phone || '',
  role: row.role,
  createdAt: row.created_at
});

const parseOrderRow = row => ({
  id: row.id,
  name: row.name,
  phone: row.phone,
  items: (() => { try { return JSON.parse(row.items_json || '[]'); } catch { return []; } })(),
  total: Number(row.total),
  createdAt: row.created_at
});

// Attach req.user when a valid session cookie is present
app.use(wrap(async (req, _res, next) => {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (!token) return next();
  const th = hashToken(token);
  const res = await db.execute({
    sql: `SELECT s.expires_at, u.id, u.name, u.email, u.phone, u.role, u.created_at
          FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = ?`,
    args: [th]
  });
  const row = res.rows[0];
  if (!row) return next();
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await db.execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [th] });
    return next();
  }
  req.user = publicUser(row);
  req.sessionTokenHash = th;
  next();
}));

const requireAuth = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Please sign in first.' });
  next();
};
const requireAdmin = (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Please sign in with an admin account.' });
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Admin access required.' });
  next();
};

/* ---------- Health ---------- */
app.get('/api/health', wrap(async (_req, res) => {
  await db.execute('SELECT 1');
  res.json({ ok: true, db: isLocalDb ? 'local-sqlite' : 'turso' });
}));

/* ---------- Auth ---------- */
app.get('/api/auth/me', (req, res) => {
  res.json({ user: req.user || null });
});

app.post('/api/auth/signup', wrap(async (req, res) => {
  const name = cleanStr(req.body?.name, 100);
  const email = cleanStr(req.body?.email, 200).toLowerCase();
  const phone = cleanStr(req.body?.phone, 20);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (name.length < 2) return res.status(400).json({ error: 'Enter your name.' });
  if (!EMAIL_RE.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  if (phone && !PHONE_RE.test(phone)) return res.status(400).json({ error: 'Enter a valid phone number.' });
  if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });

  const exists = await db.execute({ sql: 'SELECT id FROM users WHERE email = ?', args: [email] });
  if (exists.rows.length) return res.status(409).json({ error: 'An account with this email already exists.' });

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(password);
  await db.execute({
    sql: 'INSERT INTO users (id, name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)',
    args: [id, name, email, phone, passwordHash, 'customer']
  });

  await createSession(req, res, id);
  const created = await db.execute({ sql: 'SELECT id, name, email, phone, role, created_at FROM users WHERE id = ?', args: [id] });
  res.status(201).json({ user: publicUser(created.rows[0]) });
}));

app.post('/api/auth/login', wrap(async (req, res) => {
  const email = cleanStr(req.body?.email, 200).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!EMAIL_RE.test(email) || !password) {
    return res.status(400).json({ error: 'Enter your email and password.' });
  }

  const found = await db.execute({
    sql: 'SELECT id, name, email, phone, role, password_hash, created_at FROM users WHERE email = ?',
    args: [email]
  });
  const row = found.rows[0];
  const valid = row && (await verifyPassword(password, row.password_hash));
  if (!valid) return res.status(401).json({ error: 'Invalid email or password.' });

  // Best-effort cleanup of expired sessions
  await db.execute({ sql: 'DELETE FROM sessions WHERE expires_at <= ?', args: [new Date().toISOString()] });
  await createSession(req, res, row.id);
  res.json({ user: publicUser(row) });
}));

app.post('/api/auth/logout', wrap(async (req, res) => {
  if (req.sessionTokenHash) {
    await db.execute({ sql: 'DELETE FROM sessions WHERE token_hash = ?', args: [req.sessionTokenHash] });
  }
  clearSessionCookie(req, res);
  res.json({ ok: true });
}));

/* ---------- Account History ---------- */
app.get('/api/account/history', requireAuth, wrap(async (req, res) => {
  const [ordersRes, bookingsRes] = await Promise.all([
    db.execute({
      sql: 'SELECT id, name, phone, items_json, total, created_at FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
      args: [req.user.id]
    }),
    db.execute({
      sql: 'SELECT id, name, phone, date, time, guests, type, note, created_at FROM bookings WHERE user_id = ? ORDER BY created_at DESC LIMIT 30',
      args: [req.user.id]
    })
  ]);
  res.json({
    orders: ordersRes.rows.map(parseOrderRow),
    bookings: bookingsRes.rows
  });
}));

/* ---------- Café API ---------- */
app.get('/api/menu', wrap(async (_req, res) => {
  const result = await db.execute('SELECT id, name, category, description, price FROM items ORDER BY sort_order ASC, created_at ASC');
  res.json(result.rows.map(r => ({
    id: r.id,
    name: r.name,
    category: r.category,
    description: r.description,
    price: Number(r.price)
  })));
}));

app.post('/api/bookings', wrap(async (req, res) => {
  const name = cleanStr(req.body?.name, 200);
  const phone = cleanStr(req.body?.phone, 20);
  const date = cleanStr(req.body?.date, 20);
  const time = cleanStr(req.body?.time, 20);
  const guests = Number(req.body?.guests);
  const type = cleanStr(req.body?.type, 50) || 'Table';
  const note = cleanStr(req.body?.note, 500);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: cafeTz });

  if (!name || !PHONE_RE.test(phone) || !date || !time || !Number.isInteger(guests) || guests < 1 || guests > 20) {
    return res.status(400).json({ error: 'Please check the booking details you entered.' });
  }
  if (!(date >= today)) return res.status(400).json({ error: 'Choose today or a later date.' });

  const id = crypto.randomUUID();
  await db.execute({
    sql: 'INSERT INTO bookings (id, user_id, name, phone, date, time, guests, type, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    args: [id, req.user?.id || null, name, phone, date, time, guests, type, note]
  });
  res.status(201).json({ id });
}));

app.post('/api/orders', wrap(async (req, res) => {
  const name = cleanStr(req.body?.name, 200);
  const phone = cleanStr(req.body?.phone, 20);
  const lines = Array.isArray(req.body?.items) ? req.body.items.slice(0, 30) : [];

  if (!name || !PHONE_RE.test(phone)) {
    return res.status(400).json({ error: 'Enter your name and a valid phone number.' });
  }

  const ids = [...new Set(lines.map(l => cleanStr(l?.id, 100)).filter(Boolean))];
  if (!ids.length) return res.status(400).json({ error: 'Your cart is empty.' });

  const placeholders = ids.map(() => '?').join(',');
  const foundRes = await db.execute({
    sql: `SELECT id, name, price FROM items WHERE id IN (${placeholders})`,
    args: ids
  });
  const byId = new Map(foundRes.rows.map(r => [r.id, r]));

  const items = lines.flatMap(l => {
    const m = byId.get(l?.id);
    const qty = Number(l?.qty);
    return m && Number.isInteger(qty) && qty > 0 && qty <= 20
      ? [{ name: m.name, price: Number(m.price), qty }]
      : [];
  });
  if (!items.length) return res.status(400).json({ error: 'Your cart is empty.' });

  const total = items.reduce((s, i) => s + i.price * i.qty, 0); // prices come from the database
  const id = crypto.randomUUID();
  await db.execute({
    sql: 'INSERT INTO orders (id, user_id, name, phone, items_json, total) VALUES (?, ?, ?, ?, ?, ?)',
    args: [id, req.user?.id || null, name, phone, JSON.stringify(items), total]
  });
  res.status(201).json({ id, total });
}));

app.post('/api/messages', wrap(async (req, res) => {
  const name = cleanStr(req.body?.name, 200);
  const email = cleanStr(req.body?.email, 200);
  const message = cleanStr(req.body?.message, 1000);
  if (!name || !EMAIL_RE.test(email) || !message) {
    return res.status(400).json({ error: 'Please complete your name, email, and message.' });
  }
  await db.execute({
    sql: 'INSERT INTO messages (id, name, email, message) VALUES (?, ?, ?, ?)',
    args: [crypto.randomUUID(), name, email, message]
  });
  res.status(201).json({ ok: true });
}));

/* ---------- Admin ---------- */
app.get('/api/admin', requireAdmin, wrap(async (_req, res) => {
  const [bookingsRes, ordersRes, messagesRes, usersRes] = await Promise.all([
    db.execute('SELECT id, name, phone, date, time, guests, type, note, created_at FROM bookings ORDER BY created_at DESC LIMIT 50'),
    db.execute('SELECT id, name, phone, items_json, total, created_at FROM orders ORDER BY created_at DESC LIMIT 50'),
    db.execute('SELECT id, name, email, message, created_at FROM messages ORDER BY created_at DESC LIMIT 50'),
    db.execute('SELECT id, name, email, phone, role, created_at FROM users ORDER BY created_at DESC LIMIT 100')
  ]);
  res.json({
    bookings: bookingsRes.rows,
    orders: ordersRes.rows.map(parseOrderRow),
    messages: messagesRes.rows,
    users: usersRes.rows.map(publicUser)
  });
}));

/* ---------- Static Frontend ---------- */
const dist = path.resolve(import.meta.dirname, '../client/dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: 'Something went wrong. Try again.' });
});

try {
  await initDb();
} catch (err) {
  console.error('Failed to initialize Turso database:', err.message);
  process.exit(1);
}

const port = process.env.PORT || 5000;
const server = app.listen(port, () => {
  console.log(`API on http://localhost:${port} (${isLocalDb ? `local SQLite: ${dbUrl}` : 'Turso remote'})`);
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });
}
