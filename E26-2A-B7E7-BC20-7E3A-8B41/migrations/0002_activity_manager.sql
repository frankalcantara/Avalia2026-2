-- Projeto #20: Gerenciador de Horas Complementares
CREATE TABLE IF NOT EXISTS project_config (
  config_key TEXT PRIMARY KEY,
  config_value INTEGER NOT NULL CHECK (config_value > 0)
);

INSERT OR IGNORE INTO project_config (config_key, config_value)
VALUES ('category_limit', 60);

INSERT OR IGNORE INTO project_config (config_key, config_value)
VALUES ('total_limit', 180);

CREATE TABLE IF NOT EXISTS activities (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 150),
  category TEXT NOT NULL CHECK (category IN ('ensino', 'pesquisa', 'extensao')),
  hours REAL NOT NULL CHECK (hours > 0 AND hours <= 60),
  certificate_url TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES discord_users(user_id)
);

CREATE INDEX IF NOT EXISTS idx_activities_user ON activities(user_id);
CREATE INDEX IF NOT EXISTS idx_activities_user_category ON activities(user_id, category);
CREATE INDEX IF NOT EXISTS idx_activities_created ON activities(created_at);

CREATE TRIGGER IF NOT EXISTS trg_activities_category_limit
BEFORE INSERT ON activities
FOR EACH ROW
WHEN (
  (SELECT COALESCE(SUM(hours), 0) FROM activities
   WHERE user_id = NEW.user_id AND category = NEW.category) + NEW.hours
  > COALESCE((SELECT config_value FROM project_config WHERE config_key = 'category_limit'), 60)
)
BEGIN
  SELECT RAISE(ABORT, 'category_limit_exceeded');
END;

CREATE TRIGGER IF NOT EXISTS trg_activities_total_limit
BEFORE INSERT ON activities
FOR EACH ROW
WHEN (
  (SELECT COALESCE(SUM(hours), 0) FROM activities WHERE user_id = NEW.user_id) + NEW.hours
  > COALESCE((SELECT config_value FROM project_config WHERE config_key = 'total_limit'), 180)
)
BEGIN
  SELECT RAISE(ABORT, 'total_limit_exceeded');
END;
