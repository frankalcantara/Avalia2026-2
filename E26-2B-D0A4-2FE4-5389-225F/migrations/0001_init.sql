-- Esquema D1 da Vitrine de Achados e Perdidos do Campus (E26-2B-D0A4-2FE4-5389-225F).
-- Datas e horas em texto ISO 8601 UTC, geradas pelo servidor. Ver docs/CONTRATO.md, seção 2.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY CHECK (length(id) BETWEEN 1 AND 25 AND id NOT GLOB '*[^0-9]*'),
  username TEXT NOT NULL,
  global_name TEXT,
  avatar TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK (tipo IN ('perdi', 'encontrei')),
  categoria TEXT NOT NULL CHECK (categoria IN ('eletronicos', 'documentos', 'garrafas', 'vestuario')),
  titulo TEXT NOT NULL CHECK (length(titulo) BETWEEN 3 AND 80),
  local TEXT NOT NULL CHECK (length(local) BETWEEN 3 AND 120),
  data_ocorrencia TEXT NOT NULL CHECK (data_ocorrencia GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  descricao TEXT NOT NULL CHECK (length(descricao) BETWEEN 10 AND 1000),
  autor_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'em_devolucao', 'encerrado')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  encerrado_em TEXT
);

CREATE INDEX IF NOT EXISTS idx_items_status_created ON items(status, created_at);
CREATE INDEX IF NOT EXISTS idx_items_tipo_categoria ON items(tipo, categoria);
CREATE INDEX IF NOT EXISTS idx_items_autor ON items(autor_id);

CREATE TABLE IF NOT EXISTS claims (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id INTEGER NOT NULL REFERENCES items(id),
  reivindicante_id TEXT NOT NULL REFERENCES users(id),
  autor_id TEXT NOT NULL REFERENCES users(id),
  mensagem TEXT NOT NULL CHECK (length(mensagem) BETWEEN 10 AND 500),
  contato_reivindicante TEXT NOT NULL,
  contato_autor TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aceita', 'recusada', 'cancelada', 'concluida')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Um mesmo usuário só tem uma reivindicação ativa (pendente ou aceita) por item.
CREATE UNIQUE INDEX IF NOT EXISTS idx_claims_ativa_unica
  ON claims(item_id, reivindicante_id) WHERE status IN ('pendente', 'aceita');

CREATE INDEX IF NOT EXISTS idx_claims_item ON claims(item_id);
CREATE INDEX IF NOT EXISTS idx_claims_reivindicante ON claims(reivindicante_id);
CREATE INDEX IF NOT EXISTS idx_claims_autor ON claims(autor_id);
