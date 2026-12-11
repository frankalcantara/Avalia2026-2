/**
 * tests/helpers/sqlite-d1.mjs
 *
 * Adapter D1 falso sobre `node:sqlite` (DatabaseSync). Reproduz a superfície
 * usada pelas Functions: `prepare(sql)`, `.bind(...)`, `.first()`, `.all()`,
 * `.run()` (com `meta.changes`) e `.batch([...])` transacional, além de `exec()`.
 *
 * Zero dependências externas: só a stdlib do Node 26.
 */

import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const MIGRATION_0001 = new URL("../../migrations/0001_init.sql", import.meta.url);
const MIGRATION_0002 = new URL("../../migrations/0002_game.sql", import.meta.url);

function normalizeParams(params) {
  return params.map((value) => {
    if (value === undefined) return null;
    if (typeof value === "boolean") return value ? 1 : 0;
    return value;
  });
}

class FakeStatement {
  constructor(db, sql, params = []) {
    this._db = db;
    this._sql = sql;
    this._params = params;
  }

  bind(...params) {
    return new FakeStatement(this._db, this._sql, params);
  }

  _run() {
    const stmt = this._db.prepare(this._sql);
    return stmt.run(...normalizeParams(this._params));
  }

  async first(column) {
    const stmt = this._db.prepare(this._sql);
    const row = stmt.get(...normalizeParams(this._params));
    if (row === undefined) return null;
    if (typeof column === "string") return row[column] ?? null;
    return row;
  }

  async all() {
    const stmt = this._db.prepare(this._sql);
    const rows = stmt.all(...normalizeParams(this._params));
    return {
      success: true,
      results: rows,
      meta: { changes: 0, rows_read: rows.length, rows_written: 0, duration: 0 },
    };
  }

  async run() {
    const info = this._run();
    return {
      success: true,
      results: [],
      meta: {
        changes: Number(info.changes ?? 0),
        last_row_id: Number(info.lastInsertRowid ?? 0),
        rows_read: 0,
        rows_written: Number(info.changes ?? 0),
        duration: 0,
      },
    };
  }
}

class FakeD1 {
  constructor(sqlite) {
    this._sqlite = sqlite;
  }

  prepare(sql) {
    return new FakeStatement(this._sqlite, String(sql));
  }

  async batch(statements) {
    const list = Array.isArray(statements) ? statements : [];
    const results = [];
    this._sqlite.exec("BEGIN");
    try {
      for (const statement of list) {
        const info = statement._run();
        results.push({
          success: true,
          results: [],
          meta: {
            changes: Number(info.changes ?? 0),
            last_row_id: Number(info.lastInsertRowid ?? 0),
            rows_read: 0,
            rows_written: Number(info.changes ?? 0),
            duration: 0,
          },
        });
      }
      this._sqlite.exec("COMMIT");
      return results;
    } catch (err) {
      try {
        this._sqlite.exec("ROLLBACK");
      } catch {
        /* transação já desfeita */
      }
      throw err;
    }
  }

  async exec(sql) {
    this._sqlite.exec(String(sql));
    return { count: 0, duration: 0 };
  }

  async dump() {
    return new Uint8Array();
  }
}

/**
 * Abre um banco em memória e aplica as duas migrações.
 * @returns {{env: {DB: FakeD1}, sqlite: DatabaseSync, close: () => void}}
 */
export function createTestDb({ migrate = true } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");

  if (migrate) {
    sqlite.exec(readFileSync(MIGRATION_0001, "utf8"));
    sqlite.exec(readFileSync(MIGRATION_0002, "utf8"));
  }

  const DB = new FakeD1(sqlite);

  return {
    env: { DB },
    sqlite,
    close() {
      try {
        sqlite.close();
      } catch {
        /* já fechado */
      }
    },
  };
}

/** Lê o conteúdo bruto das migrações (para o teste de schema). */
export function readMigrations() {
  return {
    init: readFileSync(MIGRATION_0001, "utf8"),
    game: readFileSync(MIGRATION_0002, "utf8"),
  };
}

export { FakeD1 };
