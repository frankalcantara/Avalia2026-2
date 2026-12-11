// D1 simulado sobre node:sqlite (Node 22+). Aplica migrations/0001_init.sql.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export async function carregarSqlite() {
  try {
    return (await import("node:sqlite")).DatabaseSync;
  } catch {
    return null;
  }
}

class Stmt {
  constructor(db, sql, params = [], log) { this.db = db; this.sql = sql; this.params = params; this.log = log; }
  bind(...p) {
    for (const v of p) if (v === undefined) throw new Error("D1_TYPE_ERROR: undefined não é permitido em bind");
    return new Stmt(this.db, this.sql, p, this.log);
  }
  _st() { this.log?.push({ sql: this.sql, params: this.params }); return this.db.prepare(this.sql); }
  async first(col) {
    const r = this._st().get(...this.params);
    if (!r) return null;
    const o = { ...r };
    return col ? o[col] : o;
  }
  async all() {
    const rows = this._st().all(...this.params).map((r) => ({ ...r }));
    return { results: rows, success: true, meta: { changes: 0 } };
  }
  async run() {
    const r = this._st().run(...this.params);
    return { success: true, results: [], meta: { changes: Number(r.changes), last_row_id: Number(r.lastInsertRowid) } };
  }
}

export async function criarD1() {
  const DatabaseSync = await carregarSqlite();
  if (!DatabaseSync) return null;
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(readFileSync(join(RAIZ, "migrations", "0001_init.sql"), "utf8"));
  const log = [];
  return {
    raw: db,
    log,
    prepare: (sql) => new Stmt(db, sql, [], log),
    async batch(stmts) {
      const out = [];
      db.exec("BEGIN");
      try {
        for (const s of stmts) out.push(await s.run());
        db.exec("COMMIT");
      } catch (e) { db.exec("ROLLBACK"); throw e; }
      return out;
    },
  };
}
