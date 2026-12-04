CREATE TABLE IF NOT EXISTS article_likes (
    article_id INTEGER NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (article_id, user_id),

    FOREIGN KEY (article_id)
        REFERENCES articles(id)
        ON DELETE CASCADE,

    FOREIGN KEY (user_id)
        REFERENCES discord_users(user_id)
        ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_article_likes_user
ON article_likes(user_id);