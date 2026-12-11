// Anti-manipulação (item 2 da skill): sem sessão, sessão falsa/vencida, Origin, tipo de conteúdo, tamanho do corpo,
// métodos, cabeçalhos das respostas e layout das rotas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { hashToken } from '../src/lib/sessao.js';
import {
  ARQUIVOS_DE_ROTA,
  GET,
  MENSAGEM_PADRAO,
  POST,
  RAIZ,
  acaoReivindicacao,
  carregarFuncao,
  chamar,
  corpoItem,
  criarEnv,
  criarItem,
  criarUsuarioComSessao,
  encerrarItem,
  linha,
  reivindicar,
  vencerSessao,
} from './apoio/contexto.mjs';

async function cenario() {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env, { username: 'ana.dev' });
  const beto = await criarUsuarioComSessao(env, { username: 'beto.dev' });
  const carla = await criarUsuarioComSessao(env, { username: 'carla.dev' });
  const item = await criarItem(env, ana);
  const claim = await reivindicar(env, beto, item.id);
  return { env, ana, beto, carla, item, claim };
}

function afirmarErro(r, status, codigo) {
  assert.equal(r.status, status, `status esperado ${status}, veio ${r.status}: ${r.texto}`);
  assert.equal(r.json?.ok, false);
  assert.equal(typeof r.json?.erro?.mensagem, 'string');
  if (codigo) assert.equal(r.json.erro.codigo, codigo);
}

// Rotas que exigem sessão: [método, caminho(item, claim), corpo?]
function rotasProtegidas({ item, claim }) {
  return [
    ['POST', '/api/items', { corpo: corpoItem() }],
    ['POST', `/api/items/${item.id}/claims`, { corpo: { mensagem: MENSAGEM_PADRAO } }],
    ['POST', `/api/items/${item.id}/encerrar`, {}],
    ['POST', `/api/claims/${claim.id}/aceitar`, {}],
    ['POST', `/api/claims/${claim.id}/recusar`, {}],
    ['POST', `/api/claims/${claim.id}/cancelar`, {}],
    ['POST', `/api/claims/${claim.id}/concluir`, {}],
    ['GET', '/api/claims', {}],
  ];
}

// ---------------------------------------------------------------------------------------------
// Sessão
// ---------------------------------------------------------------------------------------------

test('sessão: sem cookie toda rota protegida dá 401', async () => {
  const ctx = await cenario();
  for (const [metodo, caminho, opcoes] of rotasProtegidas(ctx)) {
    afirmarErro(await chamar(ctx.env, metodo, caminho, opcoes), 401);
  }
  assert.equal(linha(ctx.env, 'SELECT COUNT(*) AS n FROM items').n, 1);
  assert.equal(linha(ctx.env, "SELECT status FROM claims WHERE id = ?", ctx.claim.id).status, 'pendente');
});

test('sessão: cookies forjados, truncados ou com outro nome dão 401', async () => {
  const ctx = await cenario();
  const { ana } = ctx;
  const falsos = [
    'ap_session=',
    'ap_session=aaaaaaaaaaaaaaaa',
    `ap_session=${ana.token}x`,
    `ap_session=${ana.token.slice(0, -2)}`,
    `ap_session=${await hashToken(ana.token)}`,
    `x${ana.cookie}`,
    `AP_SESSION=${ana.token}`,
    `session=${ana.token}`,
    "ap_session=' OR '1'='1",
  ];
  for (const cookie of falsos) {
    const r = await POST(ctx.env, '/api/items', { cookie, corpo: corpoItem() });
    assert.equal(r.status, 401, `cookie "${cookie.slice(0, 40)}" deveria dar 401, deu ${r.status}`);
  }
  assert.equal(linha(ctx.env, 'SELECT COUNT(*) AS n FROM items').n, 1);
});

test('sessão: o cookie certo no meio de outros cookies funciona', async () => {
  const { env, ana } = await cenario();
  const r = await POST(env, '/api/items', { cookie: `tema=escuro; ap_session=${ana.token}; outro=1`, corpo: corpoItem() });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.item.autor.id, ana.id);
});

test('sessão: sessão vencida dá 401 em toda rota protegida', async () => {
  const ctx = await cenario();
  await vencerSessao(ctx.env, ctx.ana.token);
  for (const [metodo, caminho, opcoes] of rotasProtegidas(ctx)) {
    const r = await chamar(ctx.env, metodo, caminho, { ...opcoes, como: ctx.ana });
    afirmarErro(r, 401);
  }
  assert.equal(linha(ctx.env, "SELECT status FROM claims WHERE id = ?", ctx.claim.id).status, 'pendente');
});

test('sessão: a sessão de um usuário não age em nome de outro (autor vem sempre da sessão)', async () => {
  const { env, beto } = await cenario();
  const r = await POST(env, '/api/items', { como: beto, corpo: { ...corpoItem(), autor_id: 'qualquer', user_id: 'qualquer' } });
  assert.equal(r.status, 201);
  assert.equal(r.json.item.autor.id, beto.id);
});

// ---------------------------------------------------------------------------------------------
// Origin (CSRF)
// ---------------------------------------------------------------------------------------------

test('origin: POST sem Origin ou com Origin de outro site dá 403 ORIGEM_INVALIDA e nada muda', async () => {
  const ctx = await cenario();
  const { env, ana, beto, carla, item, claim } = ctx;
  const rotas = [
    [ana, '/api/items', { corpo: corpoItem() }],
    [carla, `/api/items/${item.id}/claims`, { corpo: { mensagem: MENSAGEM_PADRAO } }],
    [ana, `/api/items/${item.id}/encerrar`, {}],
    [ana, `/api/claims/${claim.id}/aceitar`, {}],
    [ana, `/api/claims/${claim.id}/recusar`, {}],
    [beto, `/api/claims/${claim.id}/cancelar`, {}],
    [ana, `/api/claims/${claim.id}/concluir`, {}],
  ];
  const origens = [null, 'https://site-malvado.example', 'http://vitrine.teste', 'https://vitrine.teste.malvado.example', 'https://outra.vitrine.teste', 'https://vitrine.teste:8443', 'null'];
  for (const [usuario, caminho, opcoes] of rotas) {
    for (const origem of origens) {
      const r = await POST(env, caminho, { ...opcoes, como: usuario, origem });
      assert.equal(r.status, 403, `${caminho} com Origin ${origem}: esperava 403, veio ${r.status} ${r.texto}`);
      assert.equal(r.json.erro.codigo, 'ORIGEM_INVALIDA', `${caminho} com Origin ${origem}`);
    }
  }
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM items').n, 1);
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM claims').n, 1);
  assert.equal(linha(env, 'SELECT status FROM claims WHERE id = ?', claim.id).status, 'pendente');
  assert.equal(linha(env, 'SELECT status FROM items WHERE id = ?', item.id).status, 'aberto');
});

test('origin: a Origin exata da requisição é aceita', async () => {
  const { env, ana } = await cenario();
  const r = await POST(env, '/api/items', { como: ana, corpo: corpoItem(), origem: 'https://vitrine.teste' });
  assert.equal(r.status, 201, r.texto);
});

// ---------------------------------------------------------------------------------------------
// Content-Type e tamanho
// ---------------------------------------------------------------------------------------------

test('tipo de conteúdo: POST com corpo que não é JSON dá 415', async () => {
  const { env, ana, carla, item } = await cenario();
  const corpoJson = JSON.stringify(corpoItem());
  for (const tipo of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data', 'text/html', null]) {
    afirmarErro(await POST(env, '/api/items', { como: ana, bruto: corpoJson, tipo }), 415);
    afirmarErro(await POST(env, `/api/items/${item.id}/claims`, { como: carla, bruto: JSON.stringify({ mensagem: MENSAGEM_PADRAO }), tipo }), 415);
  }
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM items').n, 1);
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM claims').n, 1);
});

test('tipo de conteúdo: application/json com charset é aceito', async () => {
  const { env, ana } = await cenario();
  const r = await POST(env, '/api/items', { como: ana, bruto: JSON.stringify(corpoItem()), tipo: 'application/json; charset=utf-8' });
  assert.equal(r.status, 201, r.texto);
});

test('tipo de conteúdo: as ações sem corpo também exigem Content-Type JSON (contrato, seção 4)', async () => {
  const { env, ana, claim } = await cenario();
  const r = await acaoReivindicacao(env, ana, claim.id, 'recusar', { bruto: '', tipo: null });
  assert.equal(r.status, 415, `contrato: "Mutações (POST) exigem Content-Type: application/json (exceto logout)"; veio ${r.status} ${r.texto}`);
  assert.equal(linha(env, 'SELECT status FROM claims WHERE id = ?', claim.id).status, 'pendente');
});

test('tamanho: corpo acima de 16 KiB dá 413 (e exatamente 16 KiB não)', async () => {
  const { env, ana, carla, item } = await cenario();
  const base = JSON.stringify({ ...corpoItem(), lixo: '' });
  const exato = JSON.stringify({ ...corpoItem(), lixo: 'x'.repeat(16384 - Buffer.byteLength(base)) });
  assert.equal(Buffer.byteLength(exato), 16384);
  const grande = JSON.stringify({ ...corpoItem(), lixo: 'x'.repeat(16385 - Buffer.byteLength(base)) });
  assert.equal(Buffer.byteLength(grande), 16385);

  afirmarErro(await POST(env, '/api/items', { como: ana, bruto: grande }), 413);
  const r = await POST(env, '/api/items', { como: ana, bruto: exato });
  assert.equal(r.status, 201, `exatamente 16 KiB ainda é permitido (o campo extra é ignorado): ${r.texto}`);
  afirmarErro(await POST(env, '/api/items', { como: ana, bruto: JSON.stringify({ ...corpoItem(), descricao: 'a'.repeat(200_000) }) }), 413);
  afirmarErro(await POST(env, `/api/items/${item.id}/claims`, { como: carla, bruto: JSON.stringify({ mensagem: 'a'.repeat(100_000) }) }), 413);
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM items').n, 2, 'só o item do corpo de exatamente 16 KiB deve existir (além do inicial)');
});

// ---------------------------------------------------------------------------------------------
// Métodos e layout das rotas
// ---------------------------------------------------------------------------------------------

const METODOS_PERMITIDOS = [
  ['api/auth/discord.js', '/api/auth/discord', ['GET']],
  ['api/auth/discord/callback.js', '/api/auth/discord/callback', ['GET']],
  ['api/auth/logout.js', '/api/auth/logout', ['POST']],
  ['api/me.js', '/api/me', ['GET']],
  ['api/items/index.js', '/api/items', ['GET', 'POST']],
  ['api/items/[id]/index.js', '/api/items/1', ['GET']],
  ['api/items/[id]/claims.js', '/api/items/1/claims', ['POST']],
  ['api/items/[id]/encerrar.js', '/api/items/1/encerrar', ['POST']],
  ['api/claims/index.js', '/api/claims', ['GET']],
  ['api/claims/[id]/[acao].js', '/api/claims/1/aceitar', ['POST']],
];

test('layout: todos os arquivos de rota do layout fixo existem', () => {
  for (const arquivo of ARQUIVOS_DE_ROTA) {
    assert.ok(existsSync(path.join(RAIZ, 'functions', arquivo)), `functions/${arquivo} não existe`);
  }
  for (const lib of ['http', 'sessao', 'discord', 'validacao', 'itens', 'reivindicacoes']) {
    assert.ok(existsSync(path.join(RAIZ, 'src', 'lib', `${lib}.js`)), `src/lib/${lib}.js não existe`);
  }
});

test('layout: cada rota exporta os handlers dos seus métodos e um onRequest de reserva', async () => {
  for (const [arquivo, , permitidos] of METODOS_PERMITIDOS) {
    const modulo = await carregarFuncao(arquivo);
    assert.equal(typeof modulo.onRequest, 'function', `${arquivo} deve exportar onRequest (405 para os demais métodos)`);
    for (const metodo of permitidos) {
      const nome = `onRequest${metodo[0]}${metodo.slice(1).toLowerCase()}`;
      assert.equal(typeof modulo[nome], 'function', `${arquivo} deve exportar ${nome}`);
    }
  }
});

test('métodos: os não suportados dão 405 com corpo de erro em JSON', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env);
  for (const [arquivo, caminho, permitidos] of METODOS_PERMITIDOS) {
    for (const metodo of ['GET', 'POST', 'PUT', 'PATCH', 'DELETE']) {
      if (permitidos.includes(metodo)) continue;
      const r = await chamar(env, metodo, caminho, { como: ana, bruto: metodo === 'GET' ? undefined : '{}' });
      assert.equal(r.status, 405, `${metodo} ${caminho} (${arquivo}) deveria dar 405, deu ${r.status}`);
      assert.equal(r.json?.ok, false, `${metodo} ${caminho}: o 405 deveria ter corpo JSON { ok: false, erro }`);
    }
  }
});

// ---------------------------------------------------------------------------------------------
// Cabeçalhos das respostas e erros internos
// ---------------------------------------------------------------------------------------------

test('cabeçalhos: respostas JSON da API têm Cache-Control no-store e Content-Type JSON com charset', async () => {
  const ctx = await cenario();
  const { env, ana, beto, item, claim } = ctx;
  const respostas = [
    await GET(env, '/api/me'),
    await GET(env, '/api/me', { como: ana }),
    await GET(env, '/api/items'),
    await GET(env, `/api/items/${item.id}`),
    await GET(env, '/api/items/9999'),
    await GET(env, '/api/items?tipo=xyz'),
    await GET(env, '/api/claims'),
    await GET(env, '/api/claims', { como: ana }),
    await POST(env, '/api/items', { como: ana, corpo: corpoItem() }),
    await POST(env, '/api/items', { como: ana, corpo: {} }),
    await POST(env, '/api/items', { como: ana, corpo: corpoItem(), origem: null }),
    await POST(env, '/api/items', { como: ana, bruto: '{}', tipo: 'text/plain' }),
    await POST(env, `/api/items/${item.id}/claims`, { como: ana, corpo: { mensagem: MENSAGEM_PADRAO } }),
    await acaoReivindicacao(env, ana, claim.id, 'aceitar'),
    await acaoReivindicacao(env, beto, claim.id, 'aceitar'),
    await encerrarItem(env, ana, item.id),
    await POST(env, '/api/auth/logout', { como: ana }),
    await POST(env, '/api/me'),
  ];
  for (const r of respostas) {
    assert.match(r.headers.get('cache-control') ?? '', /no-store/i, `Cache-Control em resposta ${r.status}: ${r.texto.slice(0, 80)}`);
    assert.equal(r.headers.get('content-type'), 'application/json; charset=utf-8', `Content-Type em resposta ${r.status}`);
    assert.ok(r.json, 'o corpo deve ser JSON');
    assert.equal(typeof r.json.ok, 'boolean');
  }
});

test('erros: falha interna vira 500 em JSON sem vazar detalhes', async () => {
  const env = criarEnv();
  env.DB = {
    prepare() {
      throw new Error('boom-segredo-interno');
    },
    batch() {
      throw new Error('boom-segredo-interno');
    },
  };
  const r = await GET(env, '/api/items');
  assert.equal(r.status, 500, r.texto);
  assert.equal(r.json?.ok, false);
  assert.equal(r.texto.includes('boom-segredo-interno'), false, 'a mensagem interna não pode ir para o cliente');
  assert.equal(/\bat .*\.m?js/.test(r.texto), false, 'sem stack trace na resposta');
});
