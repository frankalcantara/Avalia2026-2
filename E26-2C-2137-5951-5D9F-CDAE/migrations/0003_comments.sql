CREATE TABLE IF NOT EXISTS comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    article_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    FOREIGN KEY (article_id)
        REFERENCES articles(id)
        ON DELETE CASCADE,

    FOREIGN KEY (user_id)
        REFERENCES discord_users(user_id)
        ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_comments_article_created
ON comments(article_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_comments_user
ON comments(user_id);