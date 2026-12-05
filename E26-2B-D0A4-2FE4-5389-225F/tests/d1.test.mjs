// Confere o próprio adaptador D1 (se ele mentir, todos os outros testes mentem junto).
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarBanco } from './apoio/d1.mjs';

function bancoVazio() {
  const db = criarBanco(':memory:', { migrar: false });
  db.raw.exec('CREATE TABLE t (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT, ativo INTEGER)');
  return db;
}

test('d1: first() devolve a linha, o valor da coluna ou null', async () => {
  const db = bancoVazio();
  await db.prepare('INSERT INTO t (nome, ativo) VALUES (?, ?)').bind('a', true).run();
  assert.deepEqual(await db.prepare('SELECT nome, ativo FROM t WHERE id = ?').bind(1).first(), { nome: 'a', ativo: 1 });
  assert.equal(await db.prepare('SELECT nome FROM t WHERE id = ?').bind(1).first('nome'), 'a');
  assert.equal(await db.prepare('SELECT nome FROM t WHERE id = ?').bind(99).first(), null);
});

test('d1: all() devolve results e meta; run() devolve changes e last_row_id', async () => {
  const db = bancoVazio();
  const r = await db.prepare('INSERT INTO t (nome) VALUES (?)').bind('x').run();
  assert.equal(r.success, true);
  assert.equal(r.meta.changes, 1);
  assert.equal(r.meta.last_row_id, 1);
  const lista = await db.prepare('SELECT * FROM t').all();
  assert.equal(lista.success, true);
  assert.equal(lista.results.length, 1);
  assert.deepEqual(lista.results[0], { id: 1, nome: 'x', ativo: null });
});

test('d1: undefined vira null e boolean vira 0/1 nos binds', async () => {
  const db = bancoVazio();
  await db.prepare('INSERT INTO t (nome, ativo) VALUES (?, ?)').bind(undefined, false).run();
  assert.deepEqual(await db.prepare('SELECT nome, ativo FROM t').first(), { nome: null, ativo: 0 });
});

test('d1: bind() devolve uma declaração nova e não altera a original', async () => {
  const db = bancoVazio();
  const base = db.prepare('INSERT INTO t (nome) VALUES (?)');
  const a = base.bind('a');
  const b = base.bind('b');
  await a.run();
  await b.run();
  const nomes = (await db.prepare('SELECT nome FROM t ORDER BY id').all()).results.map((l) => l.nome);
  assert.deepEqual(nomes, ['a', 'b']);
});

test('d1: all() com INSERT ... RETURNING devolve a linha', async () => {
  const db = bancoVazio();
  const r = await db.prepare('INSERT INTO t (nome) VALUES (?) RETURNING id, nome').bind('z').all();
  assert.deepEqual(r.results, [{ id: 1, nome: 'z' }]);
});

test('d1: batch() é atômico (erro desfaz tudo) e devolve um resultado por declaração', async () => {
  const db = bancoVazio();
  const ok = await db.batch([
    db.prepare('INSERT INTO t (nome) VALUES (?)').bind('um'),
    db.prepare('INSERT INTO t (nome) VALUES (?)').bind('dois'),
    db.prepare('SELECT COUNT(*) AS n FROM t'),
  ]);
  assert.equal(ok.length, 3);
  assert.equal(ok[2].results[0].n, 2);

  await assert.rejects(() =>
    db.batch([db.prepare('INSERT INTO t (nome) VALUES (?)').bind('tres'), db.prepare('INSERT INTO tabela_que_nao_existe VALUES (1)')]),
  );
  const total = await db.prepare('SELECT COUNT(*) AS n FROM t').first('n');
  assert.equal(total, 2, 'o ROLLBACK deve desfazer o INSERT que veio antes do erro');
});

test('d1: as chaves estrangeiras ficam ligadas', async () => {
  const db = criarBanco(':memory:', { migrar: false });
  db.raw.exec('CREATE TABLE pai (id INTEGER PRIMARY KEY); CREATE TABLE filho (pai_id INTEGER REFERENCES pai(id))');
  await assert.rejects(() => db.prepare('INSERT INTO filho (pai_id) VALUES (1)').run(), /FOREIGN KEY/i);
});

test('d1: criarBanco() aplica as migrações reais', async () => {
  const db = criarBanco();
  const tabelas = (await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all()).results.map((l) => l.name);
  for (const nome of ['users', 'sessions', 'items', 'claims']) assert.ok(tabelas.includes(nome), `tabela ${nome} ausente`);
});
