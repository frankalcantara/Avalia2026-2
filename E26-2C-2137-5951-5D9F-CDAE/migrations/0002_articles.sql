CREATE TABLE IF NOT EXISTS articles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    author_id TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (author_id) REFERENCES discord_users(user_id)
    ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_articles_author
ON articles(author_id);

CREATE INDEX IF NOT EXISTS idx_articles_created
ON articles(created_at DESC);