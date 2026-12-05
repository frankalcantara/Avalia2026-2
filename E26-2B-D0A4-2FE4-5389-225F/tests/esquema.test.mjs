// Esquema D1 (seção 2 do contrato): tabelas, CHECKs, chaves estrangeiras, índices e o índice único parcial.
import test from 'node:test';
import assert from 'node:assert/strict';
import { criarBanco } from './apoio/d1.mjs';

const AGORA = '2026-12-05T12:00:00.000Z';

function bancoComBase() {
  const db = criarBanco();
  const raw = db.raw;
  raw.prepare('INSERT INTO users (id, username, created_at, updated_at) VALUES (?, ?, ?, ?)').run('1', 'ana', AGORA, AGORA);
  raw.prepare('INSERT INTO users (id, username, created_at, updated_at) VALUES (?, ?, ?, ?)').run('2', 'beto', AGORA, AGORA);
  return raw;
}

function inserirItem(raw, sobrescrever = {}) {
  const v = {
    tipo: 'perdi',
    categoria: 'garrafas',
    titulo: 'Garrafa',
    local: 'Sala 1',
    data_ocorrencia: '2026-12-01',
    descricao: 'Descrição qualquer',
    autor_id: '1',
    created_at: AGORA,
    updated_at: AGORA,
    ...sobrescrever,
  };
  const colunas = Object.keys(v);
  return raw
    .prepare(`INSERT INTO items (${colunas.join(', ')}) VALUES (${colunas.map(() => '?').join(', ')})`)
    .run(...colunas.map((c) => v[c]));
}

function inserirClaim(raw, itemId, sobrescrever = {}) {
  const v = {
    item_id: itemId,
    reivindicante_id: '2',
    autor_id: '1',
    mensagem: 'Mensagem de teste',
    contato_reivindicante: 'beto',
    contato_autor: 'ana',
    created_at: AGORA,
    updated_at: AGORA,
    ...sobrescrever,
  };
  const colunas = Object.keys(v);
  return raw
    .prepare(`INSERT INTO claims (${colunas.join(', ')}) VALUES (${colunas.map(() => '?').join(', ')})`)
    .run(...colunas.map((c) => v[c]));
}

function colunasDosIndices(raw, tabela) {
  const lista = raw.prepare(`PRAGMA index_list(${tabela})`).all();
  return lista.map((ix) => ({
    unico: ix.unique === 1,
    parcial: ix.partial === 1,
    colunas: raw
      .prepare(`PRAGMA index_info(${ix.name})`)
      .all()
      .map((c) => c.name),
  }));
}

test('esquema: as quatro tabelas existem e o esquema antigo foi substituído', () => {
  const raw = criarBanco().raw;
  const nomes = raw
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    .all()
    .map((l) => l.name)
    .sort();
  assert.deepEqual(nomes, ['claims', 'items', 'sessions', 'users']);
});

test('esquema: colunas de users, sessions, items e claims conforme o contrato', () => {
  const raw = criarBanco().raw;
  const colunas = (t) =>
    raw
      .prepare(`PRAGMA table_info(${t})`)
      .all()
      .map((c) => c.name)
      .sort();
  assert.deepEqual(colunas('users'), ['avatar', 'created_at', 'global_name', 'id', 'updated_at', 'username']);
  assert.deepEqual(colunas('sessions'), ['created_at', 'expires_at', 'token_hash', 'user_id']);
  assert.deepEqual(colunas('items'), [
    'autor_id', 'categoria', 'created_at', 'data_ocorrencia', 'descricao', 'encerrado_em', 'id', 'local', 'status', 'tipo', 'titulo', 'updated_at',
  ]);
  assert.deepEqual(colunas('claims'), [
    'autor_id', 'contato_autor', 'contato_reivindicante', 'created_at', 'id', 'item_id', 'mensagem', 'reivindicante_id', 'status', 'updated_at',
  ]);
});

test('esquema: ids de items e claims são AUTOINCREMENT', () => {
  const raw = criarBanco().raw;
  for (const t of ['items', 'claims']) {
    const sql = raw.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?").get(t).sql;
    assert.match(sql, /AUTOINCREMENT/i, `${t}.id deveria ser INTEGER PRIMARY KEY AUTOINCREMENT`);
  }
});

test('esquema: valores padrão (status aberto e pendente)', () => {
  const raw = bancoComBase();
  const { lastInsertRowid: itemId } = inserirItem(raw);
  assert.equal(raw.prepare('SELECT status FROM items WHERE id = ?').get(itemId).status, 'aberto');
  const { lastInsertRowid: claimId } = inserirClaim(raw, itemId);
  assert.equal(raw.prepare('SELECT status FROM claims WHERE id = ?').get(claimId).status, 'pendente');
  assert.equal(raw.prepare('SELECT encerrado_em FROM items WHERE id = ?').get(itemId).encerrado_em, null);
});

test('esquema: CHECK de items.tipo, categoria e status', () => {
  const raw = bancoComBase();
  assert.throws(() => inserirItem(raw, { tipo: 'achei' }), /CHECK/i);
  assert.throws(() => inserirItem(raw, { categoria: 'moveis' }), /CHECK/i);
  assert.throws(() => inserirItem(raw, { status: 'apagado' }), /CHECK/i);
  for (const tipo of ['perdi', 'encontrei']) inserirItem(raw, { tipo });
  for (const categoria of ['eletronicos', 'documentos', 'garrafas', 'vestuario']) inserirItem(raw, { categoria });
  for (const status of ['aberto', 'em_devolucao', 'encerrado']) inserirItem(raw, { status });
});

test('esquema: CHECK de claims.status', () => {
  const raw = bancoComBase();
  const { lastInsertRowid: itemId } = inserirItem(raw);
  assert.throws(() => inserirClaim(raw, itemId, { status: 'talvez' }), /CHECK/i);
  for (const status of ['pendente', 'aceita', 'recusada', 'cancelada', 'concluida']) {
    inserirClaim(raw, itemId, { status, reivindicante_id: '2' }, status);
    raw.prepare('DELETE FROM claims').run();
  }
});

test('esquema: NOT NULL nos campos obrigatórios', () => {
  const raw = bancoComBase();
  assert.throws(() => inserirItem(raw, { titulo: null }), /NOT NULL/i);
  assert.throws(() => inserirItem(raw, { descricao: null }), /NOT NULL/i);
  assert.throws(() => inserirItem(raw, { autor_id: null }), /NOT NULL/i);
  const { lastInsertRowid: itemId } = inserirItem(raw);
  assert.throws(() => inserirClaim(raw, itemId, { contato_autor: null }), /NOT NULL/i);
  assert.throws(() => inserirClaim(raw, itemId, { mensagem: null }), /NOT NULL/i);
});

test('esquema: chaves estrangeiras de items, claims e sessions', () => {
  const raw = bancoComBase();
  assert.throws(() => inserirItem(raw, { autor_id: '999' }), /FOREIGN KEY/i);
  assert.throws(() => inserirClaim(raw, 12345), /FOREIGN KEY/i);
  const { lastInsertRowid: itemId } = inserirItem(raw);
  assert.throws(() => inserirClaim(raw, itemId, { reivindicante_id: '999' }), /FOREIGN KEY/i);
  assert.throws(
    () => raw.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run('h', '999', AGORA, AGORA),
    /FOREIGN KEY/i,
  );
});

test('esquema: índices pedidos pelo contrato', () => {
  const raw = criarBanco().raw;
  const tem = (tabela, colunas, extra = {}) =>
    colunasDosIndices(raw, tabela).some(
      (ix) => ix.colunas.join(',') === colunas.join(',') && Object.entries(extra).every(([k, v]) => ix[k] === v),
    );
  assert.ok(tem('items', ['status', 'created_at']), 'índice items(status, created_at)');
  assert.ok(tem('items', ['tipo', 'categoria']), 'índice items(tipo, categoria)');
  assert.ok(tem('items', ['autor_id']), 'índice items(autor_id)');
  assert.ok(tem('claims', ['item_id']), 'índice claims(item_id)');
  assert.ok(tem('claims', ['reivindicante_id']), 'índice claims(reivindicante_id)');
  assert.ok(tem('claims', ['autor_id']), 'índice claims(autor_id)');
  assert.ok(tem('claims', ['item_id', 'reivindicante_id'], { unico: true, parcial: true }), 'índice único PARCIAL claims(item_id, reivindicante_id)');
});

test('esquema: o índice único parcial bloqueia duas reivindicações ativas do mesmo usuário no mesmo item', () => {
  const raw = bancoComBase();
  const { lastInsertRowid: itemId } = inserirItem(raw);
  inserirClaim(raw, itemId, { status: 'pendente' });
  assert.throws(() => inserirClaim(raw, itemId, { status: 'pendente' }), /UNIQUE/i);
  assert.throws(() => inserirClaim(raw, itemId, { status: 'aceita' }), /UNIQUE/i);
});

test('esquema: o índice único parcial permite nova reivindicação depois de recusada, cancelada ou concluída', () => {
  const raw = bancoComBase();
  const { lastInsertRowid: itemId } = inserirItem(raw);
  for (const status of ['recusada', 'cancelada', 'concluida']) {
    inserirClaim(raw, itemId, { status });
  }
  inserirClaim(raw, itemId, { status: 'pendente' });
  // outro usuário também pode ter a sua
  raw.prepare('INSERT INTO users (id, username, created_at, updated_at) VALUES (?, ?, ?, ?)').run('3', 'carla', AGORA, AGORA);
  inserirClaim(raw, itemId, { status: 'pendente', reivindicante_id: '3', contato_reivindicante: 'carla' });
  assert.equal(raw.prepare('SELECT COUNT(*) AS n FROM claims').get().n, 5);
});

test('esquema: sessions.token_hash é chave primária', () => {
  const raw = bancoComBase();
  const inserir = () =>
    raw.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run('hash-1', '1', AGORA, AGORA);
  inserir();
  assert.throws(inserir, /UNIQUE|PRIMARY/i);
});
