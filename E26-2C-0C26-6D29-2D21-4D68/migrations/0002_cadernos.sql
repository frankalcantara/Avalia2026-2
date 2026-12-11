-- Cadernos: usuários do Discord, notas e tags (várias por nota). Prefixo cad_ evita conflito com o template.
CREATE TABLE IF NOT EXISTS cad_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  avatar TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS cad_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES cad_users(id),
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS cad_note_tags (
  note_id INTEGER NOT NULL REFERENCES cad_notes(id) ON DELETE CASCADE,
  tag TEXT NOT NULL,
  PRIMARY KEY (note_id, tag)
);
CREATE INDEX IF NOT EXISTS idx_cad_notes_user ON cad_notes(user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_cad_tags_tag ON cad_note_tags(tag);
