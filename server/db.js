import crypto from 'crypto';
import path from 'path';
import { createClient } from '@libsql/client';

const rawUrl = process.env.TURSO_DATABASE_URL?.trim();
const isProd = process.env.NODE_ENV === 'production';

if (isProd && !rawUrl) {
  console.error('Missing TURSO_DATABASE_URL environment variable. Set it in your host dashboard.');
  process.exit(1);
}

const defaultLocalFile = `file:${path.resolve(import.meta.dirname, 'local.db').replace(/\\/g, '/')}`;
export const dbUrl = rawUrl || defaultLocalFile;
export const isLocalDb = dbUrl.startsWith('file:');

if (!isLocalDb && !process.env.TURSO_AUTH_TOKEN?.trim()) {
  console.error('Missing TURSO_AUTH_TOKEN for remote Turso database.');
  process.exit(1);
}

export const db = createClient({
  url: dbUrl,
  authToken: process.env.TURSO_AUTH_TOKEN?.trim() || undefined
});

export const defaultMenu = {
  Coffee: [
    ['Reverie Espresso', 'Dark cocoa, brown sugar', 140],
    ['Flat White', 'Double shot, silky milk', 210],
    ['South Indian Filter', 'Chicory blend, frothed', 120],
    ['Cold Brew', 'Steeped 18 hours', 230]
  ],
  'Not coffee': [
    ['Masala Chai', 'Ginger and cardamom', 110],
    ['Peach Iced Tea', 'Real peach, black tea', 180],
    ['Hot Chocolate', '55% dark chocolate', 220]
  ],
  Food: [
    ['Butter Croissant', 'Baked each morning', 160],
    ['Paneer Pesto Toastie', 'Sourdough, basil pesto', 260],
    ['Mushroom on Toast', 'Garlic, thyme, cream', 280]
  ],
  Beans: [
    ['House Blend Beans', 'Whole beans, 250 g', 450],
    ['Dark Roast Beans', 'Whole beans, 250 g', 480],
    ['Single Origin Beans', 'Whole beans, 250 g', 550]
  ],
  Desserts: [
    ['Basque Cheesecake', 'Burnt top, soft middle', 290],
    ['Tiramisu', 'Made with our espresso', 270]
  ]
};

export function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) reject(err);
      else resolve(`${salt}:${derived.toString('hex')}`);
    });
  });
}

export function verifyPassword(password, stored) {
  return new Promise((resolve, reject) => {
    if (typeof password !== 'string' || typeof stored !== 'string' || !stored.includes(':')) {
      return resolve(false);
    }
    const [salt, keyHex] = stored.split(':');
    const keyBuf = Buffer.from(keyHex, 'hex');
    crypto.scrypt(password, salt, keyBuf.length, (err, derived) => {
      if (err) reject(err);
      else resolve(keyBuf.length === derived.length && crypto.timingSafeEqual(keyBuf, derived));
    });
  });
}

export async function initDb() {
  const schema = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )`,
    `CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id)`,
    `CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      description TEXT,
      price INTEGER NOT NULL CHECK (price >= 0),
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`,
    `CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      date TEXT NOT NULL,
      time TEXT NOT NULL,
      guests INTEGER NOT NULL CHECK (guests >= 1 AND guests <= 20),
      type TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      name TEXT NOT NULL,
      phone TEXT NOT NULL,
      items_json TEXT NOT NULL,
      total INTEGER NOT NULL CHECK (total >= 0),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`
  ];

  for (const sql of schema) await db.execute(sql);

  const countRes = await db.execute('SELECT COUNT(*) AS count FROM items');
  if (Number(countRes.rows[0].count) === 0) {
    let sortOrder = 0;
    const statements = Object.entries(defaultMenu).flatMap(([category, list]) =>
      list.map(([name, description, price]) => ({
        sql: 'INSERT OR IGNORE INTO items (id, name, category, description, price, sort_order) VALUES (?, ?, ?, ?, ?, ?)',
        args: [crypto.randomUUID(), name, category, description, price, sortOrder++]
      }))
    );
    await db.batch(statements, 'write');
    console.log(`Seeded ${statements.length} menu items into Turso.`);
  }

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    const existing = await db.execute({ sql: 'SELECT id, role FROM users WHERE email = ?', args: [adminEmail] });
    if (!existing.rows.length) {
      const passwordHash = await hashPassword(adminPassword);
      await db.execute({
        sql: 'INSERT INTO users (id, name, email, phone, password_hash, role) VALUES (?, ?, ?, ?, ?, ?)',
        args: [crypto.randomUUID(), process.env.ADMIN_NAME?.trim() || 'Café Admin', adminEmail, '', passwordHash, 'admin']
      });
      console.log(`Created admin account for ${adminEmail}.`);
    } else if (existing.rows[0].role !== 'admin') {
      await db.execute({ sql: 'UPDATE users SET role = ? WHERE id = ?', args: ['admin', existing.rows[0].id] });
      console.log(`Promoted ${adminEmail} to admin.`);
    }
  }
}
