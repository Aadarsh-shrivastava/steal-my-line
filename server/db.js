// SQLite via Node's built-in driver. Creates and seeds the DB on first run.
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

export const db = new DatabaseSync(process.env.DB_FILE || new URL('./stl.db', import.meta.url).pathname)
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass TEXT,                                   -- salt:scrypt hash, null = cannot log in (seed users)
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS lines (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 280),
  type TEXT,
  feel TEXT NOT NULL DEFAULT '[]',             -- JSON array
  who TEXT NOT NULL DEFAULT '[]',              -- JSON array
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  laughed INTEGER NOT NULL DEFAULT 0, blushed INTEGER NOT NULL DEFAULT 0, think INTEGER NOT NULL DEFAULT 0,
  meh INTEGER NOT NULL DEFAULT 0, nope INTEGER NOT NULL DEFAULT 0,
  saves INTEGER NOT NULL DEFAULT 0,
  uses INTEGER NOT NULL DEFAULT 0, worked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS lines_user ON lines(user_id);
CREATE TABLE IF NOT EXISTS collections (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'public')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS collections_user ON collections(user_id);
CREATE TABLE IF NOT EXISTS collection_items (
  collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  line_id INTEGER NOT NULL REFERENCES lines(id) ON DELETE CASCADE,
  added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (collection_id, line_id)
);
CREATE TABLE IF NOT EXISTS reactions (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  line_id INTEGER NOT NULL REFERENCES lines(id) ON DELETE CASCADE,
  reaction TEXT NOT NULL CHECK (reaction IN ('laughed', 'blushed', 'think', 'meh', 'nope')),
  PRIMARY KEY (user_id, line_id)
);
`)

export function hashPassword(pw) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`
}
export function checkPassword(pw, stored) {
  if (!stored) return false
  const [salt, hash] = stored.split(':')
  return timingSafeEqual(scryptSync(pw, salt, 32), Buffer.from(hash, 'hex'))
}
