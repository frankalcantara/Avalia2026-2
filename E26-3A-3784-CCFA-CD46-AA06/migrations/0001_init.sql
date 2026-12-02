-- Esquema relacional do Campo Minado com Tabela de Recordes (Cloudflare D1 / SQLite)
-- Aplicar: npx wrangler d1 migrations apply DB --remote

CREATE TABLE IF NOT EXISTS usuarios (
  id            TEXT PRIMARY KEY,            -- user_id do Discord (snowflake)
  nome          TEXT NOT NULL,               -- global_name ou username do Discord
  avatar        TEXT,                        -- hash do avatar (nulo = avatar padrão)
  criado_em     INTEGER NOT NULL,            -- epoch ms
  atualizado_em INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessoes (
  token_hash TEXT PRIMARY KEY,               -- SHA-256 do token do cookie (o token em si nunca é guardado)
  usuario_id TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  criada_em  INTEGER NOT NULL,
  expira_em  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessoes_usuario ON sessoes(usuario_id);
CREATE INDEX IF NOT EXISTS idx_sessoes_expira ON sessoes(expira_em);

-- Partidas. A matriz real de minas (minas_mapa) só existe aqui, no servidor.
CREATE TABLE IF NOT EXISTS jogos (
  id            TEXT PRIMARY KEY,            -- UUID
  usuario_id    TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  linhas        INTEGER NOT NULL,
  colunas       INTEGER NOT NULL,
  minas         INTEGER NOT NULL,
  minas_mapa    TEXT,                        -- '0'/'1' por célula; NULL até a 1ª jogada (1º clique é seguro)
  estado        TEXT NOT NULL,               -- 'o' oculta | 'a' aberta | 'b' bandeira, por célula
  status        TEXT NOT NULL DEFAULT 'ativo'
                CHECK (status IN ('ativo', 'venceu', 'perdeu', 'abandonado')),
  versao        INTEGER NOT NULL DEFAULT 0,  -- trava otimista contra jogadas concorrentes
  criado_em     INTEGER NOT NULL,
  iniciado_em   INTEGER,                     -- instante da 1ª jogada (relógio do servidor)
  finalizado_em INTEGER,
  tempo_ms      INTEGER                      -- finalizado_em - iniciado_em (só em vitória)
);
CREATE INDEX IF NOT EXISTS idx_jogos_usuario_status ON jogos(usuario_id, status);

-- Melhor tempo de cada jogador em cada configuração de tabuleiro (recordes globais).
CREATE TABLE IF NOT EXISTS recordes (
  usuario_id   TEXT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  config_chave TEXT NOT NULL,                -- ex.: '9x9x10'
  linhas       INTEGER NOT NULL,
  colunas      INTEGER NOT NULL,
  minas        INTEGER NOT NULL,
  tempo_ms     INTEGER NOT NULL CHECK (tempo_ms >= 0),
  jogo_id      TEXT,
  alcancado_em INTEGER NOT NULL,
  PRIMARY KEY (usuario_id, config_chave)
);
CREATE INDEX IF NOT EXISTS idx_recordes_config_tempo ON recordes(config_chave, tempo_ms);
