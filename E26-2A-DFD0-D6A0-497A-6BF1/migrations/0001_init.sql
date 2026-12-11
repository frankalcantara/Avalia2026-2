PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL, avatar TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS characters (
 id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL REFERENCES users(id),
 name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 80), class_name TEXT NOT NULL CHECK(length(trim(class_name)) BETWEEN 1 AND 60),
 strength INTEGER NOT NULL CHECK(strength BETWEEN 1 AND 30), dexterity INTEGER NOT NULL CHECK(dexterity BETWEEN 1 AND 30),
 constitution INTEGER NOT NULL CHECK(constitution BETWEEN 1 AND 30), intelligence INTEGER NOT NULL CHECK(intelligence BETWEEN 1 AND 30),
 wisdom INTEGER NOT NULL CHECK(wisdom BETWEEN 1 AND 30), charisma INTEGER NOT NULL CHECK(charisma BETWEEN 1 AND 30),
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_characters_user ON characters(user_id, id);
CREATE TABLE IF NOT EXISTS rolls (
 id INTEGER PRIMARY KEY AUTOINCREMENT, character_id INTEGER REFERENCES characters(id) ON DELETE SET NULL,
 character_name TEXT NOT NULL, author_id TEXT NOT NULL REFERENCES users(id), author_name TEXT NOT NULL,
 die INTEGER NOT NULL CHECK(die IN (4,6,8,10,12,20)),
 attribute TEXT CHECK(attribute IS NULL OR attribute IN ('strength','dexterity','constitution','intelligence','wisdom','charisma')),
 value INTEGER NOT NULL CHECK(value BETWEEN 1 AND die), modifier INTEGER NOT NULL, total INTEGER NOT NULL,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_rolls_created ON rolls(id DESC);
