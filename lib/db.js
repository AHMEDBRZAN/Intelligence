// قاعدة البيانات: ملف SQLite واحد داخل مجلد البيانات
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.env.DATA_DIR || './data';
mkdirSync(dir, { recursive: true });
export const db = new DatabaseSync(join(dir, 'rafiq.db'));
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, hash TEXT NOT NULL, admin INTEGER DEFAULT 0, at INTEGER);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user INTEGER REFERENCES users(id) ON DELETE CASCADE, exp INTEGER);
CREATE TABLE IF NOT EXISTS chats(id TEXT PRIMARY KEY, user INTEGER REFERENCES users(id) ON DELETE CASCADE, title TEXT, named INTEGER DEFAULT 0, stopped TEXT DEFAULT '', next TEXT DEFAULT '', summary TEXT DEFAULT '', updated INTEGER);
CREATE INDEX IF NOT EXISTS chats_user ON chats(user, updated);
CREATE TABLE IF NOT EXISTS turns(chat TEXT REFERENCES chats(id) ON DELETE CASCADE, n INTEGER, u TEXT, a TEXT DEFAULT '', mode TEXT, skill TEXT, files TEXT DEFAULT '[]', src TEXT DEFAULT '[]', steps TEXT DEFAULT '[]', err TEXT DEFAULT '', cut INTEGER DEFAULT 0, running INTEGER DEFAULT 0, at INTEGER, PRIMARY KEY(chat, n));
CREATE TABLE IF NOT EXISTS images(chat TEXT REFERENCES chats(id) ON DELETE CASCADE, n INTEGER, b64 TEXT);
CREATE INDEX IF NOT EXISTS images_turn ON images(chat, n);
CREATE TABLE IF NOT EXISTS docs(id INTEGER PRIMARY KEY, user INTEGER REFERENCES users(id) ON DELETE CASCADE, chat TEXT REFERENCES chats(id) ON DELETE CASCADE, n INTEGER, name TEXT, text TEXT, at INTEGER);
CREATE INDEX IF NOT EXISTS docs_owner ON docs(user, chat);
CREATE TABLE IF NOT EXISTS chunks(doc INTEGER REFERENCES docs(id) ON DELETE CASCADE, i INTEGER, text TEXT, model TEXT, vec BLOB);
CREATE INDEX IF NOT EXISTS chunks_doc ON chunks(doc);
CREATE TABLE IF NOT EXISTS memory(id INTEGER PRIMARY KEY, user INTEGER REFERENCES users(id) ON DELETE CASCADE, t TEXT, at INTEGER);
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS usage(user INTEGER REFERENCES users(id) ON DELETE CASCADE, day TEXT, n INTEGER, PRIMARY KEY(user, day));
UPDATE turns SET running=0, err='توقف الخادم قبل اكتمال الرد. أعد المحاولة.' WHERE running=1;
`);
const cache = new Map();
const prep = s => cache.get(s) || (cache.set(s, db.prepare(s)), cache.get(s));
export const all = (s, ...p) => prep(s).all(...p);
export const get = (s, ...p) => prep(s).get(...p);
export const run = (s, ...p) => prep(s).run(...p);
export const setting = (k, d = '') => get('SELECT v FROM settings WHERE k=?', k)?.v ?? d;
export const setSetting = (k, v) => run('INSERT INTO settings VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, String(v));
