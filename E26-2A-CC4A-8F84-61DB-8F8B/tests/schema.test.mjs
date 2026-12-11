/**
 * tests/schema.test.mjs — as migrações são a garantia física das regras.
 *
 * Aplica 0001 + 0002 num SQLite real (node:sqlite) e prova que o banco, por si
 * só, rejeita sobreposição de frota, tiro repetido, coordenadas fora de faixa,
 * orientação/resultado inválidos e referências inexistentes.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { createTestDb, readMigrations } from "./helpers/sqlite-d1.mjs";

const NOW = "2026-12-06T12:00:00.000Z";

function seed(db) {
  db.prepare("INSERT INTO discord_users (user_id, username, avatar, updated_at) VALUES (?, ?, ?, ?)").run(
    "1001",
    "Host",
    null,
    NOW,
  );
  db.prepare("INSERT INTO discord_users (user_id, username, avatar, updated_at) VALUES (?, ?, ?, ?)").run(
    "2002",
    "Guest",
    null,
    NOW,
  );
  db.prepare(
    `INSERT INTO games (code, status, host_id, current_turn, turn_no, created_at, updated_at)
     VALUES ('ABC234', 'playing', '1001', '1001', 0, ?, ?)`,
  ).run(NOW, NOW);
  db.prepare(
    "INSERT INTO game_players (game_id, user_id, slot, ready, joined_at) VALUES (1, '1001', 0, 1, ?)",
  ).run(NOW);
  db.prepare(
    "INSERT INTO game_players (game_id, user_id, slot, ready, joined_at) VALUES (1, '2002', 1, 1, ?)",
  ).run(NOW);
  db.prepare(
    `INSERT INTO ships (id, game_id, owner_id, slot, kind, size, row, col, orientation, sunk)
     VALUES ('1:0:destroyer', 1, '1001', 0, 'destroyer', 2, 0, 0, 'H', 0)`,
  ).run();
  db.prepare(
    "INSERT INTO ship_cells (game_id, owner_id, ship_id, row, col) VALUES (1, '1001', '1:0:destroyer', 0, 0)",
  ).run();
  db.prepare(
    "INSERT INTO ship_cells (game_id, owner_id, ship_id, row, col) VALUES (1, '1001', '1:0:destroyer', 0, 1)",
  ).run();
}

test("as duas migrações aplicam e criam todas as tabelas", () => {
  const { sqlite, close } = createTestDb();
  try {
    const tables = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all()
      .map((row) => row.name);

    for (const table of [
      "discord_users",
      "project_records",
      "sessions",
      "oauth_states",
      "games",
      "game_players",
      "ships",
      "ship_cells",
      "shots",
      "rate_limits",
    ]) {
      assert.ok(tables.includes(table), `tabela ausente: ${table}`);
    }

    const indexes = sqlite
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%'")
      .all()
      .map((row) => row.name);
    assert.ok(indexes.includes("idx_sessions_user"));
    assert.ok(indexes.includes("idx_sessions_expires"));
    assert.ok(indexes.includes("idx_oauth_states_expires"));
    assert.ok(indexes.includes("idx_games_status_updated"));
    assert.ok(indexes.includes("idx_games_status_finished"));
    assert.ok(indexes.includes("idx_shots_game_shooter"));
    assert.ok(indexes.includes("idx_shots_game_target"));
  } finally {
    close();
  }
});

test("migrações são idempotentes (IF NOT EXISTS)", () => {
  const { sqlite, close } = createTestDb({ migrate: false });
  try {
    const { init, game } = readMigrations();
    sqlite.exec(init);
    sqlite.exec(game);
    sqlite.exec(init);
    sqlite.exec(game);
    const count = sqlite
      .prepare("SELECT COUNT(*) AS total FROM sqlite_master WHERE type = 'table' AND name = 'games'")
      .get();
    assert.equal(Number(count.total), 1);
  } finally {
    close();
  }
});

test("PRAGMA foreign_keys está ativo e FKs são aplicadas", () => {
  const { sqlite, close } = createTestDb();
  try {
    const pragma = sqlite.prepare("PRAGMA foreign_keys").get();
    assert.equal(Number(pragma.foreign_keys), 1);

    assert.throws(
      () =>
        sqlite
          .prepare(
            `INSERT INTO ships (id, game_id, owner_id, slot, kind, size, row, col, orientation)
             VALUES ('x', 1, 'inexistente', 0, 'destroyer', 2, 0, 0, 'H')`,
          )
          .run(),
      /FOREIGN KEY constraint failed/,
    );

    assert.throws(
      () =>
        sqlite
          .prepare(
            "INSERT INTO game_players (game_id, user_id, slot, ready, joined_at) VALUES (999, '1001', 0, 0, ?)",
          )
          .run(NOW),
      /FOREIGN KEY constraint failed/,
    );
  } finally {
    close();
  }
});

test("UNIQUE(game_id, owner_id, row, col) impede sobreposição de frota", () => {
  const { sqlite, close } = createTestDb();
  try {
    seed(sqlite);
    // Segundo navio do mesmo dono na mesma célula (0,1) -> deve falhar.
    sqlite
      .prepare(
        `INSERT INTO ships (id, game_id, owner_id, slot, kind, size, row, col, orientation)
         VALUES ('1:0:cruzador', 1, '1001', 0, 'cruzador', 3, 0, 1, 'V')`,
      )
      .run();

    assert.throws(
      () =>
        sqlite
          .prepare(
            "INSERT INTO ship_cells (game_id, owner_id, ship_id, row, col) VALUES (1, '1001', '1:0:cruzador', 0, 1)",
          )
          .run(),
      /UNIQUE constraint failed/,
    );

    // O mesmo par (row,col) de OUTRO dono é permitido.
    sqlite
      .prepare(
        `INSERT INTO ships (id, game_id, owner_id, slot, kind, size, row, col, orientation)
         VALUES ('1:1:destroyer', 1, '2002', 1, 'destroyer', 2, 0, 0, 'H')`,
      )
      .run();
    sqlite
      .prepare(
        "INSERT INTO ship_cells (game_id, owner_id, ship_id, row, col) VALUES (1, '2002', '1:1:destroyer', 0, 0)",
      )
      .run();
    const total = sqlite.prepare("SELECT COUNT(*) AS total FROM ship_cells").get();
    assert.equal(Number(total.total), 3);
  } finally {
    close();
  }
});

test("UNIQUE(game_id, target_id, row, col) impede tiro repetido", () => {
  const { sqlite, close } = createTestDb();
  try {
    seed(sqlite);
    const insert = sqlite.prepare(
      `INSERT INTO shots (game_id, shooter_id, target_id, row, col, result, ship_id, turn_no, created_at)
       VALUES (1, '1001', '2002', 5, 5, 'agua', NULL, ?, ?)`,
    );
    insert.run(1, NOW);

    assert.throws(() => insert.run(2, NOW), /UNIQUE constraint failed/);

    // Outro alvo (impossível em PvP de 2 jogadores, mas o índice é por alvo).
    sqlite
      .prepare(
        `INSERT INTO shots (game_id, shooter_id, target_id, row, col, result, ship_id, turn_no, created_at)
         VALUES (1, '2002', '1001', 5, 5, 'agua', NULL, 2, ?)`,
      )
      .run(NOW);
    const total = sqlite.prepare("SELECT COUNT(*) AS total FROM shots").get();
    assert.equal(Number(total.total), 2);
  } finally {
    close();
  }
});

test("CHECKs rejeitam row=10, orientation='X' e result='x'", () => {
  const { sqlite, close } = createTestDb();
  try {
    seed(sqlite);

    assert.throws(
      () =>
        sqlite
          .prepare(
            `INSERT INTO ships (id, game_id, owner_id, slot, kind, size, row, col, orientation)
             VALUES ('bad-row', 1, '1001', 0, 'cruzador', 3, 10, 0, 'H')`,
          )
          .run(),
      /CHECK constraint failed/,
    );

    assert.throws(
      () =>
        sqlite
          .prepare(
            `INSERT INTO ships (id, game_id, owner_id, slot, kind, size, row, col, orientation)
             VALUES ('bad-orient', 1, '1001', 0, 'cruzador', 3, 3, 0, 'X')`,
          )
          .run(),
      /CHECK constraint failed/,
    );

    assert.throws(
      () =>
        sqlite
          .prepare(
            `INSERT INTO shots (game_id, shooter_id, target_id, row, col, result, ship_id, turn_no, created_at)
             VALUES (1, '1001', '2002', 1, 1, 'x', NULL, 1, ?)`,
          )
          .run(NOW),
      /CHECK constraint failed/,
    );

    assert.throws(
      () =>
        sqlite
          .prepare(
            `INSERT INTO shots (game_id, shooter_id, target_id, row, col, result, ship_id, turn_no, created_at)
             VALUES (1, '1001', '2002', 10, 1, 'agua', NULL, 1, ?)`,
          )
          .run(NOW),
      /CHECK constraint failed/,
    );

    assert.throws(
      () =>
        sqlite
          .prepare(
            `INSERT INTO games (code, status, host_id, turn_no, created_at, updated_at)
             VALUES ('ZZZ999', 'invalido', '1001', 0, ?, ?)`,
          )
          .run(NOW, NOW),
      /CHECK constraint failed/,
    );
  } finally {
    close();
  }
});

test("games.code é UNIQUE e turn_no não pode ser negativo", () => {
  const { sqlite, close } = createTestDb();
  try {
    seed(sqlite);

    assert.throws(
      () =>
        sqlite
          .prepare(
            `INSERT INTO games (code, status, host_id, turn_no, created_at, updated_at)
             VALUES ('ABC234', 'waiting', '1001', 0, ?, ?)`,
          )
          .run(NOW, NOW),
      /UNIQUE constraint failed/,
    );

    assert.throws(
      () =>
        sqlite
          .prepare(
            `INSERT INTO games (code, status, host_id, turn_no, created_at, updated_at)
             VALUES ('NEG123', 'waiting', '1001', -1, ?, ?)`,
          )
          .run(NOW, NOW),
      /CHECK constraint failed/,
    );
  } finally {
    close();
  }
});

test("slot é restrito a 0 e 1 e UNIQUE(game_id, slot) vale", () => {
  const { sqlite, close } = createTestDb();
  try {
    seed(sqlite);

    assert.throws(
      () =>
        sqlite
          .prepare(
            "INSERT INTO game_players (game_id, user_id, slot, ready, joined_at) VALUES (1, '1001', 2, 0, ?)",
          )
          .run(NOW),
      /CHECK constraint failed|UNIQUE constraint failed/,
    );

    // Terceiro jogador no slot 0 -> conflito de slot.
    sqlite
      .prepare("INSERT INTO discord_users (user_id, username, avatar, updated_at) VALUES ('3003', 'Third', NULL, ?)")
      .run(NOW);
    assert.throws(
      () =>
        sqlite
          .prepare(
            "INSERT INTO game_players (game_id, user_id, slot, ready, joined_at) VALUES (1, '3003', 0, 0, ?)",
          )
          .run(NOW),
      /UNIQUE constraint failed/,
    );
  } finally {
    close();
  }
});

test("shots.turn_no tem CHECK (turn_no >= 0)", () => {
  const { sqlite, close } = createTestDb();
  try {
    seed(sqlite);

    assert.throws(
      () =>
        sqlite
          .prepare(
            `INSERT INTO shots (game_id, shooter_id, target_id, row, col, result, ship_id, turn_no, created_at)
             VALUES (1, '1001', '2002', 3, 3, 'agua', NULL, -1, ?)`,
          )
          .run(NOW),
      /CHECK constraint failed/,
    );

    // turn_no = 0 continua válido.
    sqlite
      .prepare(
        `INSERT INTO shots (game_id, shooter_id, target_id, row, col, result, ship_id, turn_no, created_at)
         VALUES (1, '1001', '2002', 3, 3, 'agua', NULL, 0, ?)`,
      )
      .run(NOW);
    const total = sqlite.prepare("SELECT COUNT(*) AS total FROM shots").get();
    assert.equal(Number(total.total), 1);
  } finally {
    close();
  }
});
