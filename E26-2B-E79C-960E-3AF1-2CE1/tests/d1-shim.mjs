// Imita a API do Cloudflare D1 (prepare/bind/run/first/all/batch) usando node:sqlite, só para testes locais.
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function criarD1() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const arq of fs.readdirSync(path.join(raiz, "migrations")).sort()) {
    if (arq.endsWith(".sql")) db.exec(fs.readFileSync(path.join(raiz, "migrations", arq), "utf8"));
  }
  const prepare = (sql) => {
    let params = [];
    const stmt = {
      bind(...p) { params = p; return stmt; },
      async run() { const r = db.prepare(sql).run(...params); return { success: true, meta: { changes: r.changes } }; },
      async first() { return db.prepare(sql).get(...params) ?? null; },
      async all() { return { results: db.prepare(sql).all(...params).map((r) => ({ ...r })) }; },
      _exec() {
        const s = db.prepare(sql);
        return /^\s*select/i.test(sql) ? { results: s.all(...params).map((r) => ({ ...r })) } : (s.run(...params), { results: [] });
      },
    };
    return stmt;
  };
  return {
    prepare,
    async batch(stmts) {
      db.exec("BEGIN");
      try {
        const out = stmts.map((s) => s._exec());
        db.exec("COMMIT");
        return out;
      } catch (e) {
        db.exec("ROLLBACK");
        throw e;
      }
    },
    _raw: db,
  };
}
