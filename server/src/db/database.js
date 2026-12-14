const initSqlJs = require('sql.js');
const path = require('path');
const fs = require('fs');

const DB_PATH = path.resolve(process.env.DB_PATH || './data/resqfuel.db');
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });

let db = null;
let SQL = null;

/**
 * Persist in-memory db to file
 */
function saveDb() {
  if (!db) return;
  const data = db.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

// Auto-save every 5 seconds
setInterval(saveDb, 5000);

// Save on process exit
process.on('exit', saveDb);
process.on('SIGINT', () => { saveDb(); process.exit(); });
process.on('SIGTERM', () => { saveDb(); process.exit(); });

async function initDatabase() {
  SQL = await initSqlJs();

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    db = new SQL.Database(fileBuffer);
  } else {
    db = new SQL.Database();
  }

  db.run('PRAGMA foreign_keys = ON;');

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      phone TEXT,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('customer','station','worker','admin')),
      is_active INTEGER DEFAULT 1,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS stations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      name TEXT NOT NULL,
      brand TEXT,
      address TEXT,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      petrol_price REAL NOT NULL DEFAULT 0,
      diesel_price REAL NOT NULL DEFAULT 0,
      delivery_base_fee REAL NOT NULL DEFAULT 30,
      delivery_per_km_fee REAL NOT NULL DEFAULT 10,
      max_delivery_km REAL NOT NULL DEFAULT 15,
      is_open INTEGER DEFAULT 1,
      is_verified INTEGER DEFAULT 0,
      phone TEXT,
      description TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS workers (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      station_id TEXT NOT NULL,
      vehicle_type TEXT NOT NULL,
      vehicle_plate TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'offline',
      current_lat REAL,
      current_lng REAL,
      heading REAL,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      customer_id TEXT NOT NULL,
      station_id TEXT NOT NULL,
      worker_id TEXT,
      fuel_type TEXT NOT NULL,
      quantity_litres REAL NOT NULL,
      fuel_price_per_litre REAL NOT NULL,
      delivery_fee REAL NOT NULL,
      total_amount REAL NOT NULL,
      customer_lat REAL NOT NULL,
      customer_lng REAL NOT NULL,
      customer_address TEXT,
      distance_km REAL,
      estimated_eta_minutes INTEGER,
      status TEXT NOT NULL DEFAULT 'pending',
      otp TEXT,
      payment_status TEXT NOT NULL DEFAULT 'pending',
      payment_method TEXT,
      rating INTEGER,
      review TEXT,
      station_notes TEXT,
      reject_reason TEXT,
      created_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS location_pings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL,
      worker_id TEXT NOT NULL,
      latitude REAL NOT NULL,
      longitude REAL NOT NULL,
      heading REAL,
      speed REAL,
      accuracy REAL,
      timestamp TEXT DEFAULT (datetime('now'))
    );
  `);

  saveDb();
  console.log('✅ Database initialized successfully');
}

/**
 * Execute a SELECT query and return all rows as objects
 */
function query(sql, params = []) {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject());
  }
  stmt.free();
  return rows;
}

/**
 * Execute a SELECT query and return only the first row
 */
function get(sql, params = []) {
  const rows = query(sql, params);
  return rows.length > 0 ? rows[0] : null;
}

/**
 * Execute a non-SELECT query (INSERT, UPDATE, DELETE)
 */
function run(sql, params = []) {
  db.run(sql, params);
  saveDb();
}

/**
 * Get the last inserted row id
 */
function lastInsertRowid() {
  const result = query('SELECT last_insert_rowid() as id');
  return result[0]?.id;
}

// Compatibility shim that mimics better-sqlite3's prepare().get(), .all(), .run()
const dbProxy = {
  prepare: (sql) => ({
    get: (...params) => {
      const flat = params.flat().map(p => (p === undefined ? null : p));
      return get(sql, flat);
    },
    all: (...params) => {
      const flat = params.flat().map(p => (p === undefined ? null : p));
      return query(sql, flat);
    },
    run: (...params) => {
      const flat = params.flat().map(p => (p === undefined ? null : p));
      run(sql, flat);
      return { changes: 1 };
    }
  }),
  exec: (sql) => db.run(sql),
  run: (sql, params = []) => run(sql, params),
  query,
  get,
};

module.exports = { db: dbProxy, initDatabase, saveDb };
