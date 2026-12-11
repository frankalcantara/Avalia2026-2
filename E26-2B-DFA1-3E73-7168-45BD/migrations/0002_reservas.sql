-- Salas e reservas (Projeto #36). Reservas de 1 hora, das 08:00 às 21:00.
CREATE TABLE IF NOT EXISTS salas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL UNIQUE,
  tipo TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reservas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  sala_id INTEGER NOT NULL REFERENCES salas(id),
  user_id TEXT NOT NULL,
  data TEXT NOT NULL,
  hora_inicio INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (sala_id, data, hora_inicio)
);
CREATE INDEX IF NOT EXISTS idx_reservas_user_data ON reservas(user_id, data);
INSERT OR IGNORE INTO salas (nome, tipo) VALUES
  ('Sala de Reunião 1', 'reuniao'),
  ('Cabine de Estudo 1', 'cabine'),
  ('Cabine de Estudo 2', 'cabine'),
  ('Bancada Lab A', 'laboratorio');
