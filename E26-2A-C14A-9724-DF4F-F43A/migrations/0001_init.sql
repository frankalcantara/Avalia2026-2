-- D1 enforces foreign keys by default; no unsupported pragma mutation required.
CREATE TABLE IF NOT EXISTS discord_users (
 user_id TEXT PRIMARY KEY, username TEXT NOT NULL, avatar TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES discord_users(user_id) ON DELETE CASCADE,
 csrf_token TEXT NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS oauth_states (state_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS resumes (
 user_id TEXT PRIMARY KEY REFERENCES discord_users(user_id) ON DELETE CASCADE,
 content TEXT NOT NULL CHECK(json_valid(content)),
 published INTEGER NOT NULL DEFAULT 0 CHECK(published IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
