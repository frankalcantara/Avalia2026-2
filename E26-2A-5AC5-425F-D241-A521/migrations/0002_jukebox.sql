-- Jukebox data model. The existing discord_users table is retained from 0001_init.sql.
CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  description TEXT CHECK (description IS NULL OR length(description) <= 500),
  created_by TEXT NOT NULL REFERENCES discord_users(user_id) ON DELETE RESTRICT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rooms_created_at ON rooms(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_rooms_created_by ON rooms(created_by);

CREATE TABLE IF NOT EXISTS tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES discord_users(user_id) ON DELETE RESTRICT,
  url TEXT NOT NULL CHECK (length(url) <= 2048),
  provider TEXT NOT NULL CHECK (provider IN ('youtube', 'spotify', 'soundcloud')),
  title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 120),
  genre TEXT NOT NULL CHECK (length(trim(genre)) BETWEEN 1 AND 60),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_tracks_room_created ON tracks(room_id, created_at, id);
CREATE INDEX IF NOT EXISTS idx_tracks_user ON tracks(user_id);

CREATE TABLE IF NOT EXISTS votes (
  track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES discord_users(user_id) ON DELETE RESTRICT,
  value INTEGER NOT NULL CHECK (value IN (-1, 1)),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (track_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_votes_track_value ON votes(track_id, value);
CREATE INDEX IF NOT EXISTS idx_votes_user ON votes(user_id);