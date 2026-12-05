-- Sets own cards; review scheduling remains per card.
CREATE UNIQUE INDEX IF NOT EXISTS idx_categories_id_user
  ON categories(id, user_id);

CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (id, user_id),
  FOREIGN KEY (user_id) REFERENCES discord_users(user_id) ON DELETE CASCADE,
  FOREIGN KEY (category_id, user_id) REFERENCES categories(id, user_id) ON DELETE CASCADE
);

ALTER TABLE cards ADD COLUMN deck_id TEXT;

CREATE TABLE IF NOT EXISTS _migration_deck_map (
  user_id TEXT NOT NULL,
  category_id TEXT NOT NULL,
  deck_id TEXT NOT NULL,
  PRIMARY KEY (user_id, category_id)
);

INSERT INTO _migration_deck_map (user_id, category_id, deck_id)
SELECT user_id, category_id, lower(hex(randomblob(16)))
FROM (SELECT DISTINCT user_id, category_id FROM cards);

INSERT INTO decks (id, user_id, category_id, name)
SELECT deck_id, user_id, category_id, 'Conjunto migrado'
FROM _migration_deck_map;

UPDATE cards
SET deck_id = (
  SELECT deck_id
  FROM _migration_deck_map
  WHERE _migration_deck_map.user_id = cards.user_id
    AND _migration_deck_map.category_id = cards.category_id
);

DROP TABLE _migration_deck_map;

CREATE INDEX IF NOT EXISTS idx_decks_user_category
  ON decks(user_id, category_id, created_at);
CREATE INDEX IF NOT EXISTS idx_cards_deck ON cards(deck_id);

CREATE TRIGGER IF NOT EXISTS trg_cards_require_owned_deck_insert
BEFORE INSERT ON cards
WHEN NEW.deck_id IS NULL OR NOT EXISTS (
  SELECT 1 FROM decks
  WHERE id = NEW.deck_id
    AND user_id = NEW.user_id
    AND category_id = NEW.category_id
)
BEGIN
  SELECT RAISE(ABORT, 'card must belong to an owned deck in its category');
END;

CREATE TRIGGER IF NOT EXISTS trg_cards_require_owned_deck_update
BEFORE UPDATE OF deck_id, user_id, category_id ON cards
WHEN NEW.deck_id IS NULL OR NOT EXISTS (
  SELECT 1 FROM decks
  WHERE id = NEW.deck_id
    AND user_id = NEW.user_id
    AND category_id = NEW.category_id
)
BEGIN
  SELECT RAISE(ABORT, 'card must belong to an owned deck in its category');
END;

CREATE TRIGGER IF NOT EXISTS trg_decks_valid_category_update
BEFORE UPDATE OF user_id, category_id ON decks
WHEN NOT EXISTS (
  SELECT 1 FROM categories
  WHERE id = NEW.category_id AND user_id = NEW.user_id
)
BEGIN
  SELECT RAISE(ABORT, 'deck must belong to an owned category');
END;

CREATE TRIGGER IF NOT EXISTS trg_decks_delete_cards
AFTER DELETE ON decks
BEGIN
  DELETE FROM cards WHERE deck_id = OLD.id;
END;

CREATE TRIGGER IF NOT EXISTS trg_decks_move_cards_on_category_update
AFTER UPDATE OF category_id ON decks
WHEN OLD.category_id != NEW.category_id
BEGIN
  UPDATE cards SET category_id = NEW.category_id WHERE deck_id = NEW.id;
END;
