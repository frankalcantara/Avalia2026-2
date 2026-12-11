import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';

// Executes real SQLite migrations and prepared SQL with the D1 call shape.
// It does not simulate a deployed Cloudflare account or Discord service.
export function createD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON');
  const migrations = new URL('../migrations/', import.meta.url);
  for (const filename of readdirSync(migrations).filter(x => x.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(new URL(filename, migrations), 'utf8'));
  }
  const db = {
    sqlite,
    prepare(sql) {
      const make = (parameters = []) => ({
        bind: (...values) => make(values),
        async first(column) {
          const row = sqlite.prepare(sql).get(...parameters) ?? null;
          return column ? row?.[column] ?? null : row;
        },
        async all() { return { success: true, results: sqlite.prepare(sql).all(...parameters) }; },
        async run() {
          const result = sqlite.prepare(sql).run(...parameters);
          return { success: true, meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } };
        },
      });
      return make();
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.run());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
    async exec(sql) { sqlite.exec(sql); return { count: 1, duration: 0 }; },
    close() { sqlite.close(); },
  };
  return db;
}
