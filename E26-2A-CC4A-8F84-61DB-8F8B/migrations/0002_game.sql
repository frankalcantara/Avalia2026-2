-- ============================================================================
-- Migração 0002 — Domínio do jogo, sessões opacas e OAuth state
-- Chave: E26-2A-CC4A-8F84-61DB-8F8B (Projeto #3 — Batalha Naval Tático)
--
-- Aplicar SEMPRE depois de 0001_init.sql. A migração 0001 é imutável.
-- Nenhuma tabela criada aqui é criada em runtime por Functions.
--
-- Regras estruturais garantidas pelo próprio banco (defesa em profundidade):
--   * ship_cells.UNIQUE(game_id, owner_id, row, col)  -> duas células na mesma
--     coordenada do mesmo dono são impossíveis (não há sobreposição de frota).
--   * shots.UNIQUE(game_id, target_id, row, col)      -> tiro repetido na mesma
--     coordenada é impossível, mesmo sob concorrência.
--   * CHECKs de faixa (row/col 0..9) e de domínio (status, result, kind...).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Sessões opacas: guarda-se apenas sha256(token) em hex. O token bruto existe
-- somente no cookie HttpOnly do navegador. Revogação real = DELETE da linha.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sessions (
  token_hash   TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES discord_users(user_id),
  created_at   TEXT NOT NULL,
  expires_at   TEXT NOT NULL,
  last_seen_at TEXT,
  revoked_at   TEXT,
  user_agent   TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

-- ---------------------------------------------------------------------------
-- OAuth state de uso único (anti-CSRF do fluxo de autorização).
-- Guarda-se apenas sha256(state). O state bruto vai no cookie bn_oauth.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS oauth_states (
  state_hash  TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL,
  expires_at  TEXT NOT NULL,
  consumed_at TEXT,
  redirect_to TEXT
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_expires ON oauth_states(expires_at);

-- ---------------------------------------------------------------------------
-- Partidas. Máquina de estados:
--   waiting -> placing -> playing -> finished
--   qualquer estado não final -> abandoned
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS games (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  code          TEXT NOT NULL UNIQUE,
  status        TEXT NOT NULL CHECK (status IN ('waiting','placing','playing','finished','abandoned')),
  host_id       TEXT NOT NULL REFERENCES discord_users(user_id),
  current_turn  TEXT REFERENCES discord_users(user_id),
  turn_no       INTEGER NOT NULL DEFAULT 0 CHECK (turn_no >= 0),
  winner_id     TEXT REFERENCES discord_users(user_id),
  finish_reason TEXT CHECK (finish_reason IN ('fleet_destroyed','resign','abandoned') OR finish_reason IS NULL),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  started_at    TEXT,
  finished_at   TEXT
);

CREATE INDEX IF NOT EXISTS idx_games_status_updated ON games(status, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_games_status_finished ON games(status, finished_at DESC);

-- ---------------------------------------------------------------------------
-- Jogadores de uma partida (exatamente 2 slots: 0 = host, 1 = convidado).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS game_players (
  game_id    INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  user_id    TEXT NOT NULL REFERENCES discord_users(user_id),
  slot       INTEGER NOT NULL CHECK (slot IN (0,1)),
  ready      INTEGER NOT NULL DEFAULT 0 CHECK (ready IN (0,1)),
  fleet_hash TEXT,
  joined_at  TEXT NOT NULL,
  ready_at   TEXT,
  PRIMARY KEY (game_id, user_id),
  UNIQUE (game_id, slot)
);

CREATE INDEX IF NOT EXISTS idx_game_players_user ON game_players(user_id);

-- ---------------------------------------------------------------------------
-- Navios. O id é determinístico ("<game_id>:<slot>:<kind>") para permitir
-- inserir navios e células no MESMO batch() sem precisar de lastInsertRowid.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ships (
  id          TEXT PRIMARY KEY,
  game_id     INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  owner_id    TEXT NOT NULL REFERENCES discord_users(user_id),
  slot        INTEGER NOT NULL CHECK (slot IN (0,1)),
  kind        TEXT NOT NULL CHECK (kind IN ('porta_avioes','encouracado','cruzador','submarino','destroyer')),
  size        INTEGER NOT NULL CHECK (size BETWEEN 2 AND 5),
  row         INTEGER NOT NULL CHECK (row BETWEEN 0 AND 9),
  col         INTEGER NOT NULL CHECK (col BETWEEN 0 AND 9),
  orientation TEXT NOT NULL CHECK (orientation IN ('H','V')),
  sunk        INTEGER NOT NULL DEFAULT 0 CHECK (sunk IN (0,1)),
  sunk_at     TEXT,
  UNIQUE (game_id, owner_id, kind)
);

CREATE INDEX IF NOT EXISTS idx_ships_game_owner ON ships(game_id, owner_id);

-- ---------------------------------------------------------------------------
-- Células ocupadas por navio. UNIQUE(game_id, owner_id, row, col) é a garantia
-- física de que a frota nunca se sobrepõe — não depende só da validação JS.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ship_cells (
  game_id  INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL REFERENCES discord_users(user_id),
  ship_id  TEXT NOT NULL REFERENCES ships(id) ON DELETE CASCADE,
  row      INTEGER NOT NULL CHECK (row BETWEEN 0 AND 9),
  col      INTEGER NOT NULL CHECK (col BETWEEN 0 AND 9),
  PRIMARY KEY (ship_id, row, col),
  UNIQUE (game_id, owner_id, row, col)
);

CREATE INDEX IF NOT EXISTS idx_ship_cells_lookup ON ship_cells(game_id, owner_id, row, col);

-- ---------------------------------------------------------------------------
-- Tiros. A coordenada alvo é sempre relativa ao alvo (target_id), então o
-- UNIQUE impede que a mesma célula do oponente seja atingida duas vezes.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS shots (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  game_id    INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  shooter_id TEXT NOT NULL REFERENCES discord_users(user_id),
  target_id  TEXT NOT NULL REFERENCES discord_users(user_id),
  row        INTEGER NOT NULL CHECK (row BETWEEN 0 AND 9),
  col        INTEGER NOT NULL CHECK (col BETWEEN 0 AND 9),
  result     TEXT NOT NULL CHECK (result IN ('agua','acerto','afundado')),
  ship_id    TEXT REFERENCES ships(id) ON DELETE SET NULL,
  turn_no    INTEGER NOT NULL CHECK (turn_no >= 0),
  created_at TEXT NOT NULL,
  UNIQUE (game_id, target_id, row, col)
);

CREATE INDEX IF NOT EXISTS idx_shots_game_shooter ON shots(game_id, shooter_id);
CREATE INDEX IF NOT EXISTS idx_shots_game_target ON shots(game_id, target_id);

-- ---------------------------------------------------------------------------
-- Rate limit simples por bucket textual (ex.: "games:create:<user_id>").
-- window_start em epoch de segundos.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket       TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL
);
