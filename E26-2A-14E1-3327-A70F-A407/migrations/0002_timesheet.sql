-- Usuários autenticados pelo Discord
CREATE TABLE IF NOT EXISTS discord_users (
    user_id TEXT PRIMARY KEY,
    username TEXT NOT NULL,
    avatar TEXT,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Projetos cadastrados
CREATE TABLE IF NOT EXISTS projects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    description TEXT,
    created_by TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Módulos de cada projeto e suas estimativas
CREATE TABLE IF NOT EXISTS project_modules (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    estimated_minutes INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (project_id) REFERENCES projects(id)
);

-- Apontamentos de horas trabalhadas
CREATE TABLE IF NOT EXISTS time_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    project_id INTEGER NOT NULL,
    module_id INTEGER NOT NULL,
    phase TEXT NOT NULL CHECK (
        phase IN ('Requirements', 'Architecture', 'Coding', 'Tests')
    ),
    description TEXT NOT NULL,
    started_at TEXT NOT NULL,
    ended_at TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL CHECK (duration_minutes > 0),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES discord_users(user_id),
    FOREIGN KEY (project_id) REFERENCES projects(id),
    FOREIGN KEY (module_id) REFERENCES project_modules(id)
);

-- Cronômetros em andamento
CREATE TABLE IF NOT EXISTS active_timers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL UNIQUE,
    project_id INTEGER NOT NULL,
    module_id INTEGER NOT NULL,
    phase TEXT NOT NULL CHECK (
        phase IN ('Requirements', 'Architecture', 'Coding', 'Tests')
    ),
    description TEXT NOT NULL,
    started_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES discord_users(user_id),
    FOREIGN KEY (project_id) REFERENCES projects(id),
    FOREIGN KEY (module_id) REFERENCES project_modules(id)
);

-- Índices para acelerar consultas do painel
CREATE INDEX IF NOT EXISTS idx_time_entries_user
ON time_entries(user_id);

CREATE INDEX IF NOT EXISTS idx_time_entries_project
ON time_entries(project_id);

CREATE INDEX IF NOT EXISTS idx_time_entries_module
ON time_entries(module_id);