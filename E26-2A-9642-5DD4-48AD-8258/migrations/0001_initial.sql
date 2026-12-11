PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY NOT NULL,
  discord_id TEXT UNIQUE NOT NULL,
  display_name TEXT NOT NULL,
  avatar_url TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 15 AND 240),
  price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS bookings (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  service_id INTEGER NOT NULL REFERENCES services(id),
  starts_at INTEGER NOT NULL,
  ends_at INTEGER NOT NULL,
  notes TEXT CHECK (notes IS NULL OR length(notes) <= 500),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  created_at INTEGER NOT NULL,
  CHECK (ends_at > starts_at)
);

CREATE INDEX IF NOT EXISTS idx_bookings_active_window
  ON bookings (starts_at, ends_at) WHERE status = 'confirmed';
CREATE INDEX IF NOT EXISTS idx_bookings_user_history
  ON bookings (user_id, starts_at DESC);

INSERT OR IGNORE INTO services (id, name, description, duration_minutes, price_cents, active, sort_order) VALUES
  (1, 'Corte clássico', 'Corte na tesoura ou máquina, com acabamento.', 45, 6000, 1, 1),
  (2, 'Corte degradê', 'Degradê com acabamento preciso e finalização.', 50, 6500, 1, 2),
  (3, 'Barba completa', 'Desenho, toalha quente e finalização.', 35, 4500, 1, 3),
  (4, 'Corte + barba', 'Corte e barba feitos na mesma sessão.', 80, 9900, 1, 4),
  (5, 'Sobrancelha', 'Limpeza e alinhamento com navalha.', 20, 2500, 1, 5);
