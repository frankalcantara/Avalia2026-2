-- Esquema Inicial Cloudflare D1 para E26-3A-D002-FA8A-4833-07CD (Projeto #1)
CREATE TABLE IF NOT EXISTS discord_users (
  user_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  avatar TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS project_records (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  chave_projeto TEXT NOT NULL,
  conteudo TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_project_records_user ON project_records(user_id);

CREATE TABLE IF NOT EXISTS ttt_rankings (
  user_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  avatar TEXT,
  points INTEGER NOT NULL DEFAULT 1000,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ttt_matches (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL CHECK (mode IN ('async_pvp', 'minimax')),
  player_x_id TEXT NOT NULL,
  player_o_id TEXT NOT NULL,
  board TEXT NOT NULL DEFAULT '---------',
  current_turn TEXT NOT NULL CHECK (current_turn IN ('X', 'O')),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'won_x', 'won_o', 'draw')),
  winner_id TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS ttt_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  cell_index INTEGER NOT NULL CHECK (cell_index >= 0 AND cell_index <= 8),
  symbol TEXT NOT NULL CHECK (symbol IN ('X', 'O')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ttt_matches_x ON ttt_matches(player_x_id);
CREATE INDEX IF NOT EXISTS idx_ttt_matches_o ON ttt_matches(player_o_id);
CREATE INDEX IF NOT EXISTS idx_ttt_rankings_points ON ttt_rankings(points DESC);
