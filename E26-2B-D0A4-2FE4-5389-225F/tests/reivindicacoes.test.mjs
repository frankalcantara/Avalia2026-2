// Reivindicações: abrir, aceitar, recusar, cancelar, concluir, encerrar item, papéis e limites (regras 3 a 12 do contrato).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GET,
  HORA,
  MENSAGEM_PADRAO,
  POST,
  acaoReivindicacao,
  agoraISO,
  criarEnv,
  criarItem,
  criarUsuarioComSessao,
  encerrarItem,
  inserirItem,
  inserirReivindicacao,
  linha,
  reivindicar,
  statusDaReivindicacao,
  statusDoItem,
} from './apoio/contexto.mjs';
import { salvarUsuario } from '../src/lib/sessao.js';

const CHAVES_REIVINDICACAO = [
  'autor', 'contato_autor', 'contato_reivindicante', 'created_at', 'id', 'item', 'item_id', 'mensagem', 'reivindicante', 'status', 'updated_at',
];

async function cenario() {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env, { username: 'ana.dev', global_name: 'Ana' });
  const beto = await criarUsuarioComSessao(env, { username: 'beto.dev', global_name: 'Beto' });
  const carla = await criarUsuarioComSessao(env, { username: 'carla.dev', global_name: 'Carla' });
  const item = await criarItem(env, ana);
  return { env, ana, beto, carla, item };
}

function afirmarErro(r, status, codigo) {
  assert.equal(r.status, status, `status esperado ${status}, veio ${r.status}: ${r.texto}`);
  assert.equal(r.json?.ok, false);
  assert.equal(typeof r.json?.erro?.mensagem, 'string');
  if (codigo) assert.equal(r.json.erro.codigo, codigo);
}

const itemStatus = (env, id) => statusDoItem(env, id).status;

// ---------------------------------------------------------------------------------------------
// Abrir (regras 3 a 6 e 12)
// ---------------------------------------------------------------------------------------------

test('abrir: 201 com a reivindicação completa, contatos gravados no banco mas ocultos (null) enquanto pendente, e item resumido', async () => {
  const { env, ana, beto, item } = await cenario();
  const r = await POST(env, `/api/items/${item.id}/claims`, { como: beto, corpo: { mensagem: MENSAGEM_PADRAO } });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.ok, true);
  const c = r.json.reivindicacao;
  assert.deepEqual(Object.keys(c).sort(), CHAVES_REIVINDICACAO);
  assert.equal(c.status, 'pendente');
  assert.equal(c.item_id, item.id);
  assert.equal(c.mensagem, MENSAGEM_PADRAO);
  assert.equal(c.contato_reivindicante, null, 'pendente: a API não entrega o contato');
  assert.equal(c.contato_autor, null, 'pendente: a API não entrega o contato');
  assert.deepEqual(
    linha(env, 'SELECT contato_reivindicante, contato_autor FROM claims WHERE id = ?', c.id),
    { contato_reivindicante: 'beto.dev', contato_autor: 'ana.dev' },
    'os contatos das duas partes continuam gravados na abertura',
  );
  assert.equal(c.reivindicante.id, beto.id);
  assert.equal(c.autor.id, ana.id);
  assert.deepEqual(Object.keys(c.reivindicante).sort(), ['avatar_url', 'id', 'nome']);
  assert.deepEqual(c.item, { id: item.id, titulo: item.titulo, tipo: item.tipo, categoria: item.categoria, status: 'aberto' });
  assert.match(c.created_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.match(c.updated_at, /^\d{4}-\d{2}-\d{2}T/);
});

test('abrir: o servidor grava os contatos do Discord das duas partes e ignora o que o cliente mandar', async () => {
  const { env, ana, beto, item } = await cenario();
  const r = await POST(env, `/api/items/${item.id}/claims`, {
    como: beto,
    corpo: {
      mensagem: MENSAGEM_PADRAO,
      contato_reivindicante: 'falso.1',
      contato_autor: 'falso.2',
      reivindicante_id: ana.id,
      autor_id: beto.id,
      status: 'aceita',
      item_id: 9999,
      id: 4242,
    },
  });
  assert.equal(r.status, 201, r.texto);
  const gravada = linha(env, 'SELECT * FROM claims WHERE id = ?', r.json.reivindicacao.id);
  assert.equal(gravada.contato_reivindicante, 'beto.dev');
  assert.equal(gravada.contato_autor, 'ana.dev');
  assert.equal(gravada.reivindicante_id, beto.id);
  assert.equal(gravada.autor_id, ana.id);
  assert.equal(gravada.status, 'pendente');
  assert.equal(gravada.item_id, item.id);
  assert.notEqual(gravada.id, 4242);
  assert.equal(itemStatus(env, item.id), 'aberto', 'abrir reivindicação não muda o item');
});

test('abrir: os contatos ficam congelados na abertura (mudar o username depois não altera)', async () => {
  const { env, ana, beto, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  await salvarUsuario(env, { id: beto.id, username: 'beto.novo', global_name: 'Beto', avatar: null });
  await salvarUsuario(env, { id: ana.id, username: 'ana.novo', global_name: 'Ana', avatar: null });
  const gravada = linha(env, 'SELECT contato_reivindicante, contato_autor FROM claims WHERE id = ?', c.id);
  assert.deepEqual(gravada, { contato_reivindicante: 'beto.dev', contato_autor: 'ana.dev' });
  await acaoReivindicacao(env, ana, c.id, 'aceitar');
  const r = await GET(env, '/api/claims', { como: beto });
  assert.equal(r.json.feitas[0].contato_reivindicante, 'beto.dev');
  assert.equal(r.json.feitas[0].contato_autor, 'ana.dev');
});

test('abrir: o autor não pode reivindicar o próprio item (403 PROPRIO_ITEM)', async () => {
  const { env, ana, item } = await cenario();
  afirmarErro(await POST(env, `/api/items/${item.id}/claims`, { como: ana, corpo: { mensagem: MENSAGEM_PADRAO } }), 403, 'PROPRIO_ITEM');
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM claims').n, 0);
});

test('abrir: item em devolução ou encerrado não recebe reivindicações (409 ITEM_INDISPONIVEL)', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  assert.equal((await acaoReivindicacao(env, ana, c.id, 'aceitar')).status, 200);
  afirmarErro(await POST(env, `/api/items/${item.id}/claims`, { como: carla, corpo: { mensagem: MENSAGEM_PADRAO } }), 409, 'ITEM_INDISPONIVEL');

  const encerrado = await criarItem(env, ana);
  assert.equal((await encerrarItem(env, ana, encerrado.id)).status, 200);
  afirmarErro(await POST(env, `/api/items/${encerrado.id}/claims`, { como: carla, corpo: { mensagem: MENSAGEM_PADRAO } }), 409, 'ITEM_INDISPONIVEL');
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM claims WHERE reivindicante_id = ?', carla.id).n, 0);
});

test('abrir: o mesmo usuário não abre duas reivindicações ativas no mesmo item (409 REIVINDICACAO_DUPLICADA)', async () => {
  const { env, beto, item } = await cenario();
  await reivindicar(env, beto, item.id);
  afirmarErro(await POST(env, `/api/items/${item.id}/claims`, { como: beto, corpo: { mensagem: MENSAGEM_PADRAO } }), 409, 'REIVINDICACAO_DUPLICADA');
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM claims').n, 1);
});

test('abrir: dois pedidos simultâneos do mesmo usuário resultam em um 201 e um 409', async () => {
  const { env, beto, item } = await cenario();
  const [a, b] = await Promise.all([
    POST(env, `/api/items/${item.id}/claims`, { como: beto, corpo: { mensagem: MENSAGEM_PADRAO } }),
    POST(env, `/api/items/${item.id}/claims`, { como: beto, corpo: { mensagem: MENSAGEM_PADRAO } }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]);
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM claims').n, 1);
});

test('abrir: depois de cancelada ou recusada o usuário pode reivindicar de novo; outros usuários também', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const primeira = await reivindicar(env, beto, item.id);
  await acaoReivindicacao(env, beto, primeira.id, 'cancelar');
  const segunda = await reivindicar(env, beto, item.id);
  assert.notEqual(segunda.id, primeira.id);
  await acaoReivindicacao(env, ana, segunda.id, 'recusar');
  const terceira = await reivindicar(env, beto, item.id);
  const deCarla = await reivindicar(env, carla, item.id);
  assert.equal(terceira.status, 'pendente');
  assert.equal(deCarla.status, 'pendente');
  const detalhe = await GET(env, `/api/items/${item.id}`, { como: beto });
  assert.equal(detalhe.json.minha_reivindicacao.id, terceira.id, 'minha_reivindicacao é a mais recente do usuário');
});

test('abrir: valida a mensagem (10 a 500 caracteres, texto)', async () => {
  const { env, beto, item } = await cenario();
  for (const mensagem of ['curta', 'x'.repeat(9), 'x'.repeat(501), '           ', '   curto   ', 12345, null, ['uma mensagem longa o bastante'], undefined]) {
    afirmarErro(await POST(env, `/api/items/${item.id}/claims`, { como: beto, corpo: mensagem === undefined ? {} : { mensagem } }), 400);
  }
  for (const n of [10, 500]) {
    const r = await POST(env, `/api/items/${item.id}/claims`, { como: beto, corpo: { mensagem: 'm'.repeat(n) } });
    assert.equal(r.status, 201, `mensagem com ${n} caracteres: ${r.texto}`);
    await acaoReivindicacao(env, beto, r.json.reivindicacao.id, 'cancelar');
  }
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM claims WHERE status = ?', 'pendente').n, 0);
});

test('abrir: normaliza a mensagem (espaços e controle) mas mantém as quebras de linha', async () => {
  const { env, beto, item } = await cenario();
  const r = await POST(env, `/api/items/${item.id}/claims`, {
    como: beto,
    corpo: { mensagem: '  Tem   um adesivo\nde gato \u0007na tampa  ' },
  });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.reivindicacao.mensagem, 'Tem um adesivo\nde gato na tampa');
});

test('abrir: item inexistente ou id inválido dá 404 NAO_ENCONTRADO', async () => {
  const { env, beto } = await cenario();
  for (const id of ['99999', 'abc', '0', '-3', '2.5']) {
    afirmarErro(await POST(env, `/api/items/${id}/claims`, { como: beto, corpo: { mensagem: MENSAGEM_PADRAO } }), 404, 'NAO_ENCONTRADO');
  }
});

test('abrir: 30 reivindicações em 24 horas passam e a 31ª dá 429 LIMITE (por usuário)', async () => {
  const { env, ana, beto, carla } = await cenario();
  const itens = [];
  for (let i = 0; i < 31; i += 1) itens.push(inserirItem(env, ana.id, { titulo: `Item ${i}` }));
  for (let i = 0; i < 30; i += 1) {
    const r = await POST(env, `/api/items/${itens[i]}/claims`, { como: beto, corpo: { mensagem: MENSAGEM_PADRAO } });
    assert.equal(r.status, 201, `a reivindicação ${i + 1} deveria passar: ${r.texto}`);
  }
  afirmarErro(await POST(env, `/api/items/${itens[30]}/claims`, { como: beto, corpo: { mensagem: MENSAGEM_PADRAO } }), 429, 'LIMITE');
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM claims WHERE reivindicante_id = ?', beto.id).n, 30);
  assert.equal((await POST(env, `/api/items/${itens[30]}/claims`, { como: carla, corpo: { mensagem: MENSAGEM_PADRAO } })).status, 201, 'o limite é por usuário');
});

test('abrir: reivindicações de mais de 24 horas atrás não contam no limite', async () => {
  const { env, ana, beto, item } = await cenario();
  for (let i = 0; i < 30; i += 1) {
    const outroItem = inserirItem(env, ana.id, { status: 'encerrado' });
    inserirReivindicacao(env, { item_id: outroItem, reivindicante: beto, autor: ana, status: 'concluida', created_at: agoraISO(-25 * HORA), updated_at: agoraISO(-25 * HORA) });
  }
  const r = await POST(env, `/api/items/${item.id}/claims`, { como: beto, corpo: { mensagem: MENSAGEM_PADRAO } });
  assert.equal(r.status, 201, r.texto);
});

test('abrir: 30 reivindicações recentes (mesmo canceladas) já bloqueiam a próxima', async () => {
  const { env, ana, beto, item } = await cenario();
  for (let i = 0; i < 30; i += 1) {
    const outroItem = inserirItem(env, ana.id);
    inserirReivindicacao(env, { item_id: outroItem, reivindicante: beto, autor: ana, status: 'cancelada', created_at: agoraISO(-2 * HORA) });
  }
  afirmarErro(await POST(env, `/api/items/${item.id}/claims`, { como: beto, corpo: { mensagem: MENSAGEM_PADRAO } }), 429, 'LIMITE');
});

// ---------------------------------------------------------------------------------------------
// Aceitar (regra 7)
// ---------------------------------------------------------------------------------------------

test('aceitar: a reivindicação vira aceita, o item vira em_devolucao e as outras pendentes viram recusadas', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const dani = await criarUsuarioComSessao(env, { username: 'dani.dev' });
  const cBeto = await reivindicar(env, beto, item.id);
  const cCarla = await reivindicar(env, carla, item.id);
  const cDani = await reivindicar(env, dani, item.id);

  const r = await acaoReivindicacao(env, ana, cBeto.id, 'aceitar');
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.ok, true);
  assert.deepEqual(Object.keys(r.json.reivindicacao).sort(), CHAVES_REIVINDICACAO);
  assert.equal(r.json.reivindicacao.id, cBeto.id);
  assert.equal(r.json.reivindicacao.status, 'aceita');
  assert.equal(r.json.reivindicacao.item.status, 'em_devolucao');

  assert.equal(statusDaReivindicacao(env, cBeto.id), 'aceita');
  assert.equal(statusDaReivindicacao(env, cCarla.id), 'recusada');
  assert.equal(statusDaReivindicacao(env, cDani.id), 'recusada');
  assert.equal(itemStatus(env, item.id), 'em_devolucao');
});

test('aceitar: não mexe nas reivindicações de outros itens nem nas já finalizadas', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const outroItem = await criarItem(env, ana);
  const cOutro = await reivindicar(env, carla, outroItem.id);
  const cCancelada = await reivindicar(env, carla, item.id);
  await acaoReivindicacao(env, carla, cCancelada.id, 'cancelar');
  const cBeto = await reivindicar(env, beto, item.id);

  assert.equal((await acaoReivindicacao(env, ana, cBeto.id, 'aceitar')).status, 200);
  assert.equal(statusDaReivindicacao(env, cOutro.id), 'pendente', 'o outro item não pode ser afetado');
  assert.equal(itemStatus(env, outroItem.id), 'aberto');
  assert.equal(statusDaReivindicacao(env, cCancelada.id), 'cancelada');
});

test('aceitar: só o autor do item (reivindicante e terceiros recebem 403 PROIBIDO e nada muda)', async () => {
  const { env, beto, carla, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  afirmarErro(await acaoReivindicacao(env, beto, c.id, 'aceitar'), 403, 'PROIBIDO');
  afirmarErro(await acaoReivindicacao(env, carla, c.id, 'aceitar'), 403, 'PROIBIDO');
  assert.equal(statusDaReivindicacao(env, c.id), 'pendente');
  assert.equal(itemStatus(env, item.id), 'aberto');
});

test('aceitar: só reivindicação pendente (aceitar de novo, recusada ou cancelada dá 409 ESTADO_INVALIDO)', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const cBeto = await reivindicar(env, beto, item.id);
  const cCarla = await reivindicar(env, carla, item.id);
  assert.equal((await acaoReivindicacao(env, ana, cBeto.id, 'aceitar')).status, 200);
  afirmarErro(await acaoReivindicacao(env, ana, cBeto.id, 'aceitar'), 409);
  afirmarErro(await acaoReivindicacao(env, ana, cCarla.id, 'aceitar'), 409);
  assert.equal(statusDaReivindicacao(env, cCarla.id), 'recusada');

  const item2 = await criarItem(env, ana);
  const cCancelada = await reivindicar(env, carla, item2.id);
  await acaoReivindicacao(env, carla, cCancelada.id, 'cancelar');
  afirmarErro(await acaoReivindicacao(env, ana, cCancelada.id, 'aceitar'), 409);
  assert.equal(itemStatus(env, item2.id), 'aberto');
});

test('aceitar: se o item já não está aberto, dá 409 e nada muda (atomicidade)', async () => {
  const { env, ana, beto, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  env.DB.raw.prepare("UPDATE items SET status = 'em_devolucao' WHERE id = ?").run(item.id);
  const r = await acaoReivindicacao(env, ana, c.id, 'aceitar');
  assert.equal(r.status, 409, r.texto);
  assert.equal(r.json.ok, false);
  assert.equal(statusDaReivindicacao(env, c.id), 'pendente', 'a reivindicação não pode virar aceita com o item indisponível');
  assert.equal(itemStatus(env, item.id), 'em_devolucao');
});

test('aceitar: duas aceitações simultâneas no mesmo item resultam em uma só vencedora', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const cBeto = await reivindicar(env, beto, item.id);
  const cCarla = await reivindicar(env, carla, item.id);
  const [a, b] = await Promise.all([acaoReivindicacao(env, ana, cBeto.id, 'aceitar'), acaoReivindicacao(env, ana, cCarla.id, 'aceitar')]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409], `respostas: ${a.texto} | ${b.texto}`);
  assert.equal(linha(env, "SELECT COUNT(*) AS n FROM claims WHERE status = 'aceita'").n, 1);
  assert.equal(linha(env, "SELECT COUNT(*) AS n FROM claims WHERE status = 'pendente'").n, 0);
  assert.equal(itemStatus(env, item.id), 'em_devolucao');
});

// ---------------------------------------------------------------------------------------------
// Recusar
// ---------------------------------------------------------------------------------------------

test('recusar: o autor recusa uma pendente e o item continua aberto', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const cBeto = await reivindicar(env, beto, item.id);
  const cCarla = await reivindicar(env, carla, item.id);
  const r = await acaoReivindicacao(env, ana, cBeto.id, 'recusar');
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.reivindicacao.status, 'recusada');
  assert.equal(statusDaReivindicacao(env, cBeto.id), 'recusada');
  assert.equal(statusDaReivindicacao(env, cCarla.id), 'pendente');
  assert.equal(itemStatus(env, item.id), 'aberto');
});

test('recusar: só o autor (403 PROIBIDO) e só de pendente (409 ESTADO_INVALIDO)', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  afirmarErro(await acaoReivindicacao(env, beto, c.id, 'recusar'), 403, 'PROIBIDO');
  afirmarErro(await acaoReivindicacao(env, carla, c.id, 'recusar'), 403, 'PROIBIDO');
  assert.equal(statusDaReivindicacao(env, c.id), 'pendente');

  await acaoReivindicacao(env, ana, c.id, 'aceitar');
  afirmarErro(await acaoReivindicacao(env, ana, c.id, 'recusar'), 409, 'ESTADO_INVALIDO');
  assert.equal(statusDaReivindicacao(env, c.id), 'aceita', 'uma aceita não pode ser recusada depois');

  const c2 = await reivindicar(env, carla, (await criarItem(env, ana)).id);
  await acaoReivindicacao(env, ana, c2.id, 'recusar');
  afirmarErro(await acaoReivindicacao(env, ana, c2.id, 'recusar'), 409, 'ESTADO_INVALIDO');
});

// ---------------------------------------------------------------------------------------------
// Cancelar (regra 8)
// ---------------------------------------------------------------------------------------------

test('cancelar: o reivindicante cancela uma pendente e o item segue aberto', async () => {
  const { env, beto, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  const r = await acaoReivindicacao(env, beto, c.id, 'cancelar');
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.reivindicacao.status, 'cancelada');
  assert.equal(itemStatus(env, item.id), 'aberto');
});

test('cancelar: cancelar uma aceita devolve o item para aberto', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const cBeto = await reivindicar(env, beto, item.id);
  const cCarla = await reivindicar(env, carla, item.id);
  await acaoReivindicacao(env, ana, cBeto.id, 'aceitar');
  assert.equal(itemStatus(env, item.id), 'em_devolucao');

  const r = await acaoReivindicacao(env, beto, cBeto.id, 'cancelar');
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.reivindicacao.status, 'cancelada');
  assert.equal(statusDaReivindicacao(env, cBeto.id), 'cancelada');
  assert.equal(itemStatus(env, item.id), 'aberto');
  assert.equal(statusDaReivindicacao(env, cCarla.id), 'recusada', 'as recusadas não são reabertas');
  // e o item volta a receber reivindicações
  assert.equal((await POST(env, `/api/items/${item.id}/claims`, { como: carla, corpo: { mensagem: MENSAGEM_PADRAO } })).status, 201);
});

test('cancelar: só o reivindicante (o autor e terceiros recebem 403 PROIBIDO)', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  afirmarErro(await acaoReivindicacao(env, ana, c.id, 'cancelar'), 403, 'PROIBIDO');
  afirmarErro(await acaoReivindicacao(env, carla, c.id, 'cancelar'), 403, 'PROIBIDO');
  assert.equal(statusDaReivindicacao(env, c.id), 'pendente');
});

test('cancelar: reivindicação recusada, cancelada ou concluída dá 409 ESTADO_INVALIDO', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const cRecusada = await reivindicar(env, carla, item.id);
  await acaoReivindicacao(env, ana, cRecusada.id, 'recusar');
  afirmarErro(await acaoReivindicacao(env, carla, cRecusada.id, 'cancelar'), 409, 'ESTADO_INVALIDO');

  const cBeto = await reivindicar(env, beto, item.id);
  await acaoReivindicacao(env, beto, cBeto.id, 'cancelar');
  afirmarErro(await acaoReivindicacao(env, beto, cBeto.id, 'cancelar'), 409, 'ESTADO_INVALIDO');

  const cConcluida = await reivindicar(env, beto, item.id);
  await acaoReivindicacao(env, ana, cConcluida.id, 'aceitar');
  await acaoReivindicacao(env, ana, cConcluida.id, 'concluir');
  afirmarErro(await acaoReivindicacao(env, beto, cConcluida.id, 'cancelar'), 409, 'ESTADO_INVALIDO');
  assert.equal(itemStatus(env, item.id), 'encerrado', 'cancelar uma concluída não reabre o item');
});

// ---------------------------------------------------------------------------------------------
// Concluir (regra 9)
// ---------------------------------------------------------------------------------------------

test('concluir: o autor conclui a aceita, o item vira encerrado e encerrado_em é preenchido', async () => {
  const { env, ana, beto, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  await acaoReivindicacao(env, ana, c.id, 'aceitar');
  const r = await acaoReivindicacao(env, ana, c.id, 'concluir');
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.reivindicacao.status, 'concluida');
  assert.equal(r.json.reivindicacao.item.status, 'encerrado');
  const it = statusDoItem(env, item.id);
  assert.equal(it.status, 'encerrado');
  assert.match(it.encerrado_em, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  const detalhe = await GET(env, `/api/items/${item.id}`);
  assert.equal(detalhe.json.item.status, 'encerrado');
  assert.equal(detalhe.json.item.encerrado_em, it.encerrado_em);
});

test('concluir: o reivindicante também pode concluir', async () => {
  const { env, ana, beto, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  await acaoReivindicacao(env, ana, c.id, 'aceitar');
  const r = await acaoReivindicacao(env, beto, c.id, 'concluir');
  assert.equal(r.status, 200, r.texto);
  assert.equal(statusDaReivindicacao(env, c.id), 'concluida');
  assert.equal(itemStatus(env, item.id), 'encerrado');
});

test('concluir: terceiros recebem 403 PROIBIDO', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  await acaoReivindicacao(env, ana, c.id, 'aceitar');
  afirmarErro(await acaoReivindicacao(env, carla, c.id, 'concluir'), 403, 'PROIBIDO');
  assert.equal(statusDaReivindicacao(env, c.id), 'aceita');
  assert.equal(itemStatus(env, item.id), 'em_devolucao');
});

test('concluir: só de uma aceita (pendente, recusada, cancelada e concluída dão 409 ESTADO_INVALIDO)', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const cPendente = await reivindicar(env, beto, item.id);
  afirmarErro(await acaoReivindicacao(env, ana, cPendente.id, 'concluir'), 409, 'ESTADO_INVALIDO');
  afirmarErro(await acaoReivindicacao(env, beto, cPendente.id, 'concluir'), 409, 'ESTADO_INVALIDO');
  assert.equal(itemStatus(env, item.id), 'aberto');

  await acaoReivindicacao(env, ana, cPendente.id, 'recusar');
  afirmarErro(await acaoReivindicacao(env, ana, cPendente.id, 'concluir'), 409, 'ESTADO_INVALIDO');

  const cCancelada = await reivindicar(env, carla, item.id);
  await acaoReivindicacao(env, carla, cCancelada.id, 'cancelar');
  afirmarErro(await acaoReivindicacao(env, carla, cCancelada.id, 'concluir'), 409, 'ESTADO_INVALIDO');

  const cBoa = await reivindicar(env, beto, item.id);
  await acaoReivindicacao(env, ana, cBoa.id, 'aceitar');
  await acaoReivindicacao(env, beto, cBoa.id, 'concluir');
  afirmarErro(await acaoReivindicacao(env, ana, cBoa.id, 'concluir'), 409, 'ESTADO_INVALIDO');
});

// ---------------------------------------------------------------------------------------------
// Encerrar item (regra 10)
// ---------------------------------------------------------------------------------------------

test('encerrar: o autor encerra o item e as reivindicações pendentes viram recusadas', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const cBeto = await reivindicar(env, beto, item.id);
  const cCarla = await reivindicar(env, carla, item.id);
  const r = await encerrarItem(env, ana, item.id);
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.ok, true);
  assert.equal(r.json.item.status, 'encerrado');
  assert.match(r.json.item.encerrado_em, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(statusDaReivindicacao(env, cBeto.id), 'recusada');
  assert.equal(statusDaReivindicacao(env, cCarla.id), 'recusada');
  const it = statusDoItem(env, item.id);
  assert.equal(it.status, 'encerrado');
  assert.ok(it.encerrado_em);
});

test('encerrar: uma reivindicação aceita (item em devolução) também vira recusada', async () => {
  const { env, ana, beto, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  await acaoReivindicacao(env, ana, c.id, 'aceitar');
  const r = await encerrarItem(env, ana, item.id);
  assert.equal(r.status, 200, r.texto);
  assert.equal(statusDaReivindicacao(env, c.id), 'recusada');
  assert.equal(itemStatus(env, item.id), 'encerrado');
});

test('encerrar: não mexe nas reivindicações já concluídas nem nas de outros itens', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const outro = await criarItem(env, ana);
  const cOutro = await reivindicar(env, carla, outro.id);
  const cCancelada = await reivindicar(env, beto, item.id);
  await acaoReivindicacao(env, beto, cCancelada.id, 'cancelar');
  await encerrarItem(env, ana, item.id);
  assert.equal(statusDaReivindicacao(env, cCancelada.id), 'cancelada');
  assert.equal(statusDaReivindicacao(env, cOutro.id), 'pendente');
  assert.equal(itemStatus(env, outro.id), 'aberto');
});

test('encerrar: só o autor (403 PROIBIDO) e só se ainda não estiver encerrado (409 ESTADO_INVALIDO)', async () => {
  const { env, ana, beto, item } = await cenario();
  afirmarErro(await encerrarItem(env, beto, item.id), 403, 'PROIBIDO');
  assert.equal(itemStatus(env, item.id), 'aberto');
  assert.equal((await encerrarItem(env, ana, item.id)).status, 200);
  afirmarErro(await encerrarItem(env, ana, item.id), 409, 'ESTADO_INVALIDO');
});

test('encerrar: item inexistente ou id inválido dá 404 NAO_ENCONTRADO', async () => {
  const { env, ana } = await cenario();
  for (const id of ['99999', 'abc', '0', '-1', '1.5']) afirmarErro(await encerrarItem(env, ana, id), 404, 'NAO_ENCONTRADO');
});

// ---------------------------------------------------------------------------------------------
// Ids, ações desconhecidas e métodos
// ---------------------------------------------------------------------------------------------

test('ações: reivindicação inexistente ou id inválido dá 404 NAO_ENCONTRADO', async () => {
  const { env, ana } = await cenario();
  for (const acao of ['aceitar', 'recusar', 'cancelar', 'concluir']) {
    for (const id of ['99999', 'abc', '0', '-1', '1.5']) {
      afirmarErro(await acaoReivindicacao(env, ana, id, acao), 404, 'NAO_ENCONTRADO');
    }
  }
});

test('ações: uma ação desconhecida dá 404 e não altera nada', async () => {
  const { env, ana, beto, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  for (const acao of ['apagar', 'ACEITAR', 'aceitar.json', 'status', 'cancela']) {
    const r = await acaoReivindicacao(env, ana, c.id, encodeURIComponent(acao));
    assert.equal(r.status, 404, `ação "${acao}": ${r.texto}`);
  }
  assert.equal(statusDaReivindicacao(env, c.id), 'pendente');
});

test('ações: GET nas rotas de ação dá 405', async () => {
  const { env, ana, beto, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  for (const acao of ['aceitar', 'recusar', 'cancelar', 'concluir']) {
    const r = await GET(env, `/api/claims/${c.id}/${acao}`, { como: ana });
    assert.equal(r.status, 405, `GET /api/claims/:id/${acao}`);
  }
  assert.equal((await GET(env, `/api/items/${item.id}/claims`, { como: ana })).status, 405);
  assert.equal((await GET(env, `/api/items/${item.id}/encerrar`, { como: ana })).status, 405);
  assert.equal(statusDaReivindicacao(env, c.id), 'pendente');
});

// ---------------------------------------------------------------------------------------------
// Detalhe do item e GET /api/claims
// ---------------------------------------------------------------------------------------------

test('detalhe: o autor vê todas as reivindicações com contatos; o reivindicante só a sua; terceiros nada', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const dani = await criarUsuarioComSessao(env, { username: 'dani.dev' });
  const cBeto = await reivindicar(env, beto, item.id, 'Mensagem do Beto com detalhes do item');
  const cCarla = await reivindicar(env, carla, item.id, 'Mensagem da Carla com detalhes do item');

  const doAutor = await GET(env, `/api/items/${item.id}`, { como: ana });
  assert.equal(doAutor.status, 200);
  assert.equal(doAutor.json.minha_reivindicacao, null);
  assert.deepEqual(doAutor.json.reivindicacoes.map((x) => x.id).sort(), [cBeto.id, cCarla.id].sort());
  for (const x of doAutor.json.reivindicacoes) {
    assert.deepEqual(Object.keys(x).sort(), CHAVES_REIVINDICACAO);
    assert.equal(x.contato_autor, null, 'pendente: sem contato nem para o autor');
    assert.equal(x.contato_reivindicante, null, 'pendente: sem contato nem para o autor');
  }
  assert.equal(doAutor.json.item.total_reivindicacoes_ativas, 2);

  const doBeto = await GET(env, `/api/items/${item.id}`, { como: beto });
  assert.equal(doBeto.json.minha_reivindicacao.id, cBeto.id);
  assert.equal(doBeto.json.minha_reivindicacao.contato_autor, null);
  assert.equal(doBeto.json.minha_reivindicacao.contato_reivindicante, null);
  assert.deepEqual(doBeto.json.reivindicacoes, []);
  assert.equal(doBeto.texto.includes('carla.dev'), false);
  assert.equal(doBeto.texto.includes('Mensagem da Carla'), false);

  const deDani = await GET(env, `/api/items/${item.id}`, { como: dani });
  assert.equal(deDani.json.minha_reivindicacao, null);
  assert.deepEqual(deDani.json.reivindicacoes, []);
});

test('claims: feitas e recebidas, só das partes envolvidas', async () => {
  const { env, ana, beto, carla, item } = await cenario();
  const itemDeBeto = await criarItem(env, beto);
  const cAna = await reivindicar(env, ana, itemDeBeto.id, 'Mensagem da Ana com detalhes do item');
  const cBeto = await reivindicar(env, beto, item.id, 'Mensagem do Beto com detalhes do item');
  // contatos só depois do aceite (regras 6 e 11)
  assert.equal((await acaoReivindicacao(env, beto, cAna.id, 'aceitar')).status, 200);
  assert.equal((await acaoReivindicacao(env, ana, cBeto.id, 'aceitar')).status, 200);

  const rAna = await GET(env, '/api/claims', { como: ana });
  assert.equal(rAna.status, 200);
  assert.equal(rAna.json.ok, true);
  assert.deepEqual(rAna.json.feitas.map((x) => x.id), [cAna.id]);
  assert.deepEqual(rAna.json.recebidas.map((x) => x.id), [cBeto.id]);
  assert.deepEqual(Object.keys(rAna.json.feitas[0]).sort(), CHAVES_REIVINDICACAO);
  assert.equal(rAna.json.feitas[0].contato_autor, 'beto.dev');
  assert.equal(rAna.json.feitas[0].contato_reivindicante, 'ana.dev');
  assert.equal(rAna.json.recebidas[0].contato_reivindicante, 'beto.dev');
  assert.equal(rAna.json.recebidas[0].contato_autor, 'ana.dev');

  const rBeto = await GET(env, '/api/claims', { como: beto });
  assert.deepEqual(rBeto.json.feitas.map((x) => x.id), [cBeto.id]);
  assert.deepEqual(rBeto.json.recebidas.map((x) => x.id), [cAna.id]);

  const rCarla = await GET(env, '/api/claims', { como: carla });
  assert.deepEqual(rCarla.json, { ok: true, feitas: [], recebidas: [] });
});

test('claims: acompanha os estados depois das ações', async () => {
  const { env, ana, beto, item } = await cenario();
  const c = await reivindicar(env, beto, item.id);
  await acaoReivindicacao(env, ana, c.id, 'aceitar');
  let r = await GET(env, '/api/claims', { como: beto });
  assert.equal(r.json.feitas[0].status, 'aceita');
  assert.equal(r.json.feitas[0].item.status, 'em_devolucao');
  await acaoReivindicacao(env, beto, c.id, 'concluir');
  r = await GET(env, '/api/claims', { como: ana });
  assert.equal(r.json.recebidas[0].status, 'concluida');
  assert.equal(r.json.recebidas[0].item.status, 'encerrado');
});

test('claims: POST dá 405', async () => {
  const { env, ana } = await cenario();
  const r = await POST(env, '/api/claims', { como: ana });
  assert.equal(r.status, 405);
});

