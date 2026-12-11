-- Curriculo: um registro por usuario do Discord e listas filhas.
-- Todas as tabelas filhas pertencem a um user_id e sao apagadas em cascata.
CREATE TABLE IF NOT EXISTS curriculos (
  user_id TEXT PRIMARY KEY REFERENCES discord_users(user_id) ON DELETE CASCADE,
  nome_completo TEXT NOT NULL DEFAULT '',
  titulo TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  localizacao TEXT NOT NULL DEFAULT '',
  resumo TEXT NOT NULL DEFAULT '',
  tema TEXT NOT NULL DEFAULT 'classico' CHECK (tema IN ('classico','moderno','minimalista')),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS experiencias (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES discord_users(user_id) ON DELETE CASCADE,
  empresa TEXT NOT NULL,
  cargo TEXT NOT NULL,
  inicio TEXT NOT NULL DEFAULT '',
  fim TEXT NOT NULL DEFAULT '',
  descricao TEXT NOT NULL DEFAULT '',
  ordem INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS formacoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES discord_users(user_id) ON DELETE CASCADE,
  instituicao TEXT NOT NULL,
  curso TEXT NOT NULL,
  inicio TEXT NOT NULL DEFAULT '',
  fim TEXT NOT NULL DEFAULT '',
  ordem INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS projetos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES discord_users(user_id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  descricao TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  ordem INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS habilidades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES discord_users(user_id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  nivel TEXT NOT NULL DEFAULT '',
  ordem INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS links (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES discord_users(user_id) ON DELETE CASCADE,
  rotulo TEXT NOT NULL,
  url TEXT NOT NULL,
  ordem INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_experiencias_user ON experiencias(user_id);
CREATE INDEX IF NOT EXISTS idx_formacoes_user ON formacoes(user_id);
CREATE INDEX IF NOT EXISTS idx_projetos_user ON projetos(user_id);
CREATE INDEX IF NOT EXISTS idx_habilidades_user ON habilidades(user_id);
CREATE INDEX IF NOT EXISTS idx_links_user ON links(user_id);