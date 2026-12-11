// Adaptador que imita a API do Cloudflare D1 sobre node:sqlite (zero dependências).
//
// API imitada (todas as chamadas devolvem Promise, como no D1):
//   db.prepare(sql)            -> declaração
//   declaração.bind(...v)      -> NOVA declaração com os valores ligados
//   declaração.first(coluna?)  -> linha | valor da coluna | null
//   declaração.all()           -> { results, success: true, meta }
//   declaração.run()           -> { success: true, meta: { changes, last_row_id } }
//   db.batch([declarações])    -> executa em transação (BEGIN/COMMIT/ROLLBACK) e devolve um resultado por declaração
//   db.exec(sql)               -> executa um script com várias instruções
//
// Extras só para os testes: db.raw (o DatabaseSync), db.close().
// Como no D1, as chaves estrangeiras ficam sempre ligadas (PRAGMA foreign_keys = ON).
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
export const PASTA_MIGRACOES = path.resolve(AQUI, '..', '..', 'migrations');

/** Converte um valor JS para algo que o SQLite aceita (undefined vira null, boolean vira 0/1). */
function normalizarValor(valor) {
  if (valor === undefined || valor === null) return null;
  if (typeof valor === 'boolean') return valor ? 1 : 0;
  if (valor instanceof Date) return valor.toISOString();
  if (typeof valor === 'number' || typeof valor === 'bigint' || typeof valor === 'string') return valor;
  if (valor instanceof Uint8Array) return valor;
  throw new TypeError(`Tipo de valor não suportado no bind: ${typeof valor}`);
}

/** node:sqlite devolve objetos com protótipo nulo; copiamos para objetos comuns (deepStrictEqual-friendly). */
function linhaComum(linha) {
  return linha ? { ...linha } : linha;
}

/** SELECT e afins devolvem linhas; INSERT/UPDATE/DELETE sem RETURNING não. */
function ehLeitura(sql) {
  return /^\s*(select|with|pragma|explain)\b/i.test(sql);
}

class DeclaracaoD1 {
  #banco;
  #sql;
  #valores;

  constructor(banco, sql, valores = []) {
    this.#banco = banco;
    this.#sql = sql;
    this.#valores = valores;
  }

  bind(...valores) {
    return new DeclaracaoD1(this.#banco, this.#sql, valores.map(normalizarValor));
  }

  /** Execução síncrona (usada pelo batch, que não pode ceder o laço de eventos no meio da transação). */
  executarSinc(forma = 'auto') {
    const stmt = this.#banco.prepare(this.#sql);
    const devolveLinhas = stmt.columns().length > 0;
    if (forma === 'run' || !devolveLinhas) {
      const info = stmt.run(...this.#valores);
      return {
        results: [],
        success: true,
        meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid), rows_read: 0, rows_written: Number(info.changes) },
      };
    }
    const linhas = stmt.all(...this.#valores).map(linhaComum);
    let changes = 0;
    let lastRowId = 0;
    if (!ehLeitura(this.#sql)) {
      const m = this.#banco.prepare('SELECT changes() AS c, last_insert_rowid() AS r').get();
      changes = Number(m.c);
      lastRowId = Number(m.r);
    }
    return { results: linhas, success: true, meta: { changes, last_row_id: lastRowId, rows_read: linhas.length, rows_written: changes } };
  }

  async first(coluna) {
    const stmt = this.#banco.prepare(this.#sql);
    if (stmt.columns().length === 0) {
      stmt.run(...this.#valores);
      return null;
    }
    const linha = linhaComum(stmt.get(...this.#valores));
    if (linha === undefined) return null;
    if (coluna === undefined) return linha;
    if (!(coluna in linha)) throw new Error(`D1_ERROR: coluna inexistente no resultado: ${coluna}`);
    return linha[coluna];
  }

  async all() {
    return this.executarSinc('auto');
  }

  async run() {
    return this.executarSinc('run');
  }
}

class BancoD1 {
  #raw;

  constructor(raw) {
    this.#raw = raw;
  }

  get raw() {
    return this.#raw;
  }

  prepare(sql) {
    return new DeclaracaoD1(this.#raw, sql);
  }

  async batch(declaracoes) {
    for (const d of declaracoes) {
      if (!(d instanceof DeclaracaoD1)) throw new TypeError('batch() só aceita declarações criadas por prepare()');
    }
    // Tudo síncrono entre BEGIN e COMMIT: duas chamadas de batch nunca se intercalam.
    this.#raw.exec('BEGIN');
    try {
      const resultados = declaracoes.map((d) => d.executarSinc('auto'));
      this.#raw.exec('COMMIT');
      return resultados;
    } catch (erro) {
      try {
        this.#raw.exec('ROLLBACK');
      } catch {
        // sem transação aberta: nada a desfazer
      }
      throw erro;
    }
  }

  async exec(sql) {
    this.#raw.exec(sql);
    return { count: (sql.match(/;/g) ?? []).length, duration: 0 };
  }

  close() {
    this.#raw.close();
  }
}

/** Aplica todos os arquivos de migrations/*.sql em ordem alfabética. */
export function aplicarMigracoes(raw, pasta = PASTA_MIGRACOES) {
  const arquivos = readdirSync(pasta)
    .filter((nome) => nome.endsWith('.sql'))
    .sort();
  for (const nome of arquivos) {
    raw.exec(readFileSync(path.join(pasta, nome), 'utf8'));
  }
  return arquivos;
}

/** Cria um banco (em memória por padrão) com as migrações reais aplicadas. */
export function criarBanco(arquivo = ':memory:', { migrar = true } = {}) {
  const raw = new DatabaseSync(arquivo);
  raw.exec('PRAGMA foreign_keys = ON');
  if (migrar) aplicarMigracoes(raw);
  return new BancoD1(raw);
}
