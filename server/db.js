// SQLite via Node's built-in driver. Creates the schema on first run.
import { DatabaseSync } from 'node:sqlite'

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

-- Short-lived feed history only. Likes live in reactions, saves in collection_items (both permanent).
CREATE TABLE IF NOT EXISTS user_interactions (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  line_id INTEGER NOT NULL REFERENCES lines(id) ON DELETE CASCADE,
  action TEXT NOT NULL CHECK (action IN ('impressed', 'rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (user_id, line_id, action)
);
CREATE INDEX IF NOT EXISTS interactions_created ON user_interactions(created_at);
CREATE INDEX IF NOT EXISTS lines_public_created ON lines(visibility, created_at);

-- Every line's tags as rows: type:Question, feel:Laugh, who:Crush
-- ponytail: computed view, turn into an indexed table if lines reach ~100k
CREATE VIEW IF NOT EXISTS line_tags AS
  SELECT id AS line_id, 'type:' || type AS tag FROM lines WHERE type IS NOT NULL
  UNION ALL SELECT l.id, 'feel:' || f.value FROM lines l, json_each(l.feel) f
  UNION ALL SELECT l.id, 'who:' || w.value FROM lines l, json_each(l.who) w;
`)

// Prepared statement that accepts named params it doesn't use, so callers can pass one shared params object
export const sql = text => { const s = db.prepare(text); s.setAllowUnknownNamedParameters(true); return s }

export function tx(fn) {
  db.exec('BEGIN')
  try { const r = fn(); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e }
}
