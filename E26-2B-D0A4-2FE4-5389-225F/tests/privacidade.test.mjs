// Privacidade (item 4 da skill, regra 11): contatos e username só aparecem para as duas partes da reivindicação.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GET,
  POST,
  acaoReivindicacao,
  criarEnv,
  criarItem,
  criarUsuarioComSessao,
  linha,
  reivindicar,
} from './apoio/contexto.mjs';

const MSG_B = 'MENSAGEM-SECRETA-DO-BETO com detalhes do item';
const MSG_C = 'MENSAGEM-SECRETA-DA-CARLA com detalhes do item';

async function cenario() {
  const env = criarEnv();
  // username diferente do global_name de propósito: qualquer aparição do username é vazamento do contato
  const ana = await criarUsuarioComSessao(env, { username: 'ana.contato.secreto', global_name: 'Ana Publica' });
  const beto = await criarUsuarioComSessao(env, { username: 'beto.contato.secreto', global_name: 'Beto Publico' });
  const carla = await criarUsuarioComSessao(env, { username: 'carla.contato.secreto', global_name: 'Carla Publica' });
  const dani = await criarUsuarioComSessao(env, { username: 'dani.contato.secreto', global_name: 'Dani Publica' });
  const item = await criarItem(env, ana);
  const cBeto = await reivindicar(env, beto, item.id, MSG_B);
  const cCarla = await reivindicar(env, carla, item.id, MSG_C);
  return { env, ana, beto, carla, dani, item, cBeto, cCarla };
}

function afirmarSemContatos(texto, quem) {
  assert.equal(texto.includes('contato'), false, `${quem}: não pode haver campos contato_* nem a palavra "contato" na resposta`);
  assert.equal(texto.includes('username'), false, `${quem}: não pode haver o campo username`);
  assert.equal(texto.includes('.contato.secreto'), false, `${quem}: vazou um username do Discord`);
  assert.equal(texto.includes('MENSAGEM-SECRETA'), false, `${quem}: vazou a mensagem de uma reivindicação`);
}

test('privacidade: a listagem pública (anônimo) não traz contatos, usernames nem mensagens', async () => {
  const { env } = await cenario();
  const r = await GET(env, '/api/items');
  assert.equal(r.status, 200);
  afirmarSemContatos(r.texto, 'listagem anônima');
  assert.equal(r.json.itens[0].autor.nome, 'Ana Publica', 'o nome público é o global_name');
  assert.deepEqual(Object.keys(r.json.itens[0].autor).sort(), ['avatar_url', 'id', 'nome']);
});

test('privacidade: a listagem para usuário logado (mesmo parte do processo) continua sem contatos', async () => {
  const { env, ana, beto, dani } = await cenario();
  for (const u of [ana, beto, dani]) {
    const r = await GET(env, '/api/items', { como: u });
    afirmarSemContatos(r.texto, `listagem de ${u.global_name}`);
  }
  const meus = await GET(env, '/api/items?meus=1', { como: ana });
  afirmarSemContatos(meus.texto, 'meus itens do autor');
});

test('privacidade: o detalhe para anônimo e para terceiros não traz contatos nem reivindicações', async () => {
  const { env, dani, item } = await cenario();
  for (const como of [undefined, dani]) {
    const r = await GET(env, `/api/items/${item.id}`, como ? { como } : {});
    assert.equal(r.status, 200);
    afirmarSemContatos(r.texto, como ? 'detalhe para terceiro' : 'detalhe anônimo');
    assert.equal(r.json.minha_reivindicacao, null);
    assert.deepEqual(r.json.reivindicacoes, []);
  }
});

test('privacidade: cada reivindicante vê só a própria reivindicação no detalhe', async () => {
  const { env, carla, item, cCarla } = await cenario();
  const r = await GET(env, `/api/items/${item.id}`, { como: carla });
  assert.equal(r.json.minha_reivindicacao.id, cCarla.id);
  assert.deepEqual(r.json.reivindicacoes, []);
  assert.equal(r.texto.includes('beto.contato.secreto'), false);
  assert.equal(r.texto.includes('MENSAGEM-SECRETA-DO-BETO'), false);
  assert.equal(r.texto.includes('Beto'), false, 'nem o nome do outro reivindicante');
});

test('privacidade: o autor do item NÃO vê contato de ninguém enquanto as reivindicações estão pendentes', async () => {
  const { env, ana, item } = await cenario();
  const r = await GET(env, `/api/items/${item.id}`, { como: ana });
  assert.equal(r.json.reivindicacoes.length, 2);
  for (const x of r.json.reivindicacoes) {
    assert.equal(x.status, 'pendente');
    assert.equal(x.contato_reivindicante, null);
    assert.equal(x.contato_autor, null);
  }
  assert.equal(r.texto.includes('.contato.secreto'), false, 'nenhum username na resposta do autor com pendentes');
});

test('privacidade: /api/claims só mostra as reivindicações de quem é parte', async () => {
  const { env, ana, beto, carla, dani, cBeto } = await cenario();
  const deDani = await GET(env, '/api/claims', { como: dani });
  assert.deepEqual(deDani.json, { ok: true, feitas: [], recebidas: [] });

  const deBeto = await GET(env, '/api/claims', { como: beto });
  assert.deepEqual(deBeto.json.feitas.map((x) => x.id), [cBeto.id]);
  assert.deepEqual(deBeto.json.recebidas, []);
  assert.equal(deBeto.texto.includes('carla.contato.secreto'), false);
  assert.equal(deBeto.texto.includes('MENSAGEM-SECRETA-DA-CARLA'), false);

  const deAna = await GET(env, '/api/claims', { como: ana });
  assert.equal(deAna.json.recebidas.length, 2);
  assert.equal(deAna.json.feitas.length, 0);

  const deCarla = await GET(env, '/api/claims', { como: carla });
  assert.equal(deCarla.texto.includes('beto.contato.secreto'), false);
});

test('privacidade: o objeto público de usuário dentro de uma reivindicação não tem username', async () => {
  const { env, ana, beto, cBeto } = await cenario();
  for (const como of [ana, beto]) {
    const r = await GET(env, '/api/claims', { como });
    const c = [...r.json.feitas, ...r.json.recebidas].find((x) => x.id === cBeto.id);
    assert.deepEqual(Object.keys(c.reivindicante).sort(), ['avatar_url', 'id', 'nome']);
    assert.deepEqual(Object.keys(c.autor).sort(), ['avatar_url', 'id', 'nome']);
  }
});

test('privacidade: depois de aceitar, recusar ou concluir os contatos continuam restritos às partes', async () => {
  const { env, ana, beto, carla, dani, item, cBeto, cCarla } = await cenario();
  await acaoReivindicacao(env, ana, cBeto.id, 'aceitar');
  // a Carla foi recusada automaticamente: ainda vê só a sua, mas o item agora está em devolução
  const deCarla = await GET(env, `/api/items/${item.id}`, { como: carla });
  assert.equal(deCarla.json.minha_reivindicacao.id, cCarla.id);
  assert.equal(deCarla.json.minha_reivindicacao.status, 'recusada');
  assert.equal(deCarla.texto.includes('beto.contato.secreto'), false, 'a recusada não ganha o contato de quem foi aceito');

  const deDani = await GET(env, `/api/items/${item.id}`, { como: dani });
  afirmarSemContatos(deDani.texto, 'terceiro com o item em devolução');
  afirmarSemContatos((await GET(env, '/api/items')).texto, 'listagem com o item em devolução');

  await acaoReivindicacao(env, beto, cBeto.id, 'concluir');
  afirmarSemContatos((await GET(env, `/api/items/${item.id}`)).texto, 'detalhe anônimo do item encerrado');
  afirmarSemContatos((await GET(env, '/api/items?status=encerrado')).texto, 'listagem de encerrados');
});

test('privacidade: /api/me só mostra o próprio usuário', async () => {
  const { env, beto } = await cenario();
  const r = await GET(env, '/api/me', { como: beto });
  assert.equal(r.json.usuario.username, 'beto.contato.secreto');
  assert.equal(r.texto.includes('ana.contato.secreto'), false);
  assert.equal(r.texto.includes('sessao'), false);
  assert.equal(r.texto.includes('token'), false);
});

// ---------------------------------------------------------------------------------------------
// Contatos só depois do aceite (regras 6 e 11) e nome público sem username
// ---------------------------------------------------------------------------------------------

test('privacidade: pendente -> contatos null para o reivindicante e para o autor em todas as rotas', async () => {
  const { env, ana, beto, item, cBeto } = await cenario();
  const rotas = [
    ['/api/claims', beto],
    ['/api/claims', ana],
    [`/api/items/${item.id}`, beto],
    [`/api/items/${item.id}`, ana],
  ];
  for (const [rota, como] of rotas) {
    const r = await GET(env, rota, { como });
    assert.equal(r.status, 200);
    const todas = [
      ...(r.json.feitas ?? []),
      ...(r.json.recebidas ?? []),
      ...(r.json.reivindicacoes ?? []),
      ...(r.json.minha_reivindicacao ? [r.json.minha_reivindicacao] : []),
    ].filter((x) => x.id === cBeto.id);
    assert.ok(todas.length > 0, `${rota} deveria trazer a reivindicação do Beto para ${como.global_name}`);
    for (const x of todas) {
      assert.equal(x.status, 'pendente');
      assert.equal(x.contato_reivindicante, null);
      assert.equal(x.contato_autor, null);
    }
    assert.equal(r.texto.includes('.contato.secreto'), false);
  }
  // o banco continua guardando os contatos das duas partes (exigência do enunciado)
  const gravada = linha(env, 'SELECT contato_reivindicante, contato_autor FROM claims WHERE id = ?', cBeto.id);
  assert.deepEqual(gravada, { contato_reivindicante: 'beto.contato.secreto', contato_autor: 'ana.contato.secreto' });
});

test('privacidade: a resposta de abrir reivindicação (201) também não traz contatos', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env, { username: 'ana.contato.secreto', global_name: 'Ana Publica' });
  const beto = await criarUsuarioComSessao(env, { username: 'beto.contato.secreto', global_name: 'Beto Publico' });
  const item = await criarItem(env, ana);
  const r = await POST(env, `/api/items/${item.id}/claims`, { como: beto, corpo: { mensagem: MSG_B } });
  assert.equal(r.status, 201);
  assert.equal(r.json.reivindicacao.contato_autor, null);
  assert.equal(r.json.reivindicacao.contato_reivindicante, null);
  assert.equal(r.texto.includes('.contato.secreto'), false);
});

test('privacidade: aceita -> as duas partes veem os dois contatos; terceiros e recusadas nunca', async () => {
  const { env, ana, beto, carla, dani, item, cBeto, cCarla } = await cenario();
  const ok = await acaoReivindicacao(env, ana, cBeto.id, 'aceitar');
  assert.equal(ok.status, 200);
  // a resposta do próprio aceite já traz os contatos
  assert.equal(ok.json.reivindicacao.contato_reivindicante, 'beto.contato.secreto');
  assert.equal(ok.json.reivindicacao.contato_autor, 'ana.contato.secreto');

  for (const como of [ana, beto]) {
    const r = await GET(env, '/api/claims', { como });
    const c = [...r.json.feitas, ...r.json.recebidas].find((x) => x.id === cBeto.id);
    assert.equal(c.status, 'aceita');
    assert.equal(c.contato_reivindicante, 'beto.contato.secreto');
    assert.equal(c.contato_autor, 'ana.contato.secreto');
  }
  const detalheBeto = await GET(env, `/api/items/${item.id}`, { como: beto });
  assert.equal(detalheBeto.json.minha_reivindicacao.contato_autor, 'ana.contato.secreto');
  const detalheAna = await GET(env, `/api/items/${item.id}`, { como: ana });
  const doBeto = detalheAna.json.reivindicacoes.find((x) => x.id === cBeto.id);
  assert.equal(doBeto.contato_reivindicante, 'beto.contato.secreto');
  const daCarla = detalheAna.json.reivindicacoes.find((x) => x.id === cCarla.id);
  assert.equal(daCarla.status, 'recusada');
  assert.equal(daCarla.contato_reivindicante, null, 'recusada continua sem contato');
  assert.equal(daCarla.contato_autor, null);

  // terceiros: nada
  for (const como of [carla, dani, undefined]) {
    const r = await GET(env, `/api/items/${item.id}`, como ? { como } : {});
    assert.equal(r.texto.includes('beto.contato.secreto'), false);
    assert.equal(r.texto.includes('ana.contato.secreto'), false);
  }
  const deDani = await GET(env, '/api/claims', { como: dani });
  assert.deepEqual(deDani.json, { ok: true, feitas: [], recebidas: [] });
  const deCarla = await GET(env, '/api/claims', { como: carla });
  assert.equal(deCarla.texto.includes('beto.contato.secreto'), false);
});

test('privacidade: concluida mantém os contatos para as partes; cancelada e recusada ficam sem contato', async () => {
  const { env, ana, beto, cBeto } = await cenario();
  await acaoReivindicacao(env, ana, cBeto.id, 'aceitar');
  const concluida = await acaoReivindicacao(env, beto, cBeto.id, 'concluir');
  assert.equal(concluida.json.reivindicacao.status, 'concluida');
  assert.equal(concluida.json.reivindicacao.contato_autor, 'ana.contato.secreto');
  assert.equal(concluida.json.reivindicacao.contato_reivindicante, 'beto.contato.secreto');

  const env2 = criarEnv();
  const a2 = await criarUsuarioComSessao(env2, { username: 'a2.contato.secreto' });
  const b2 = await criarUsuarioComSessao(env2, { username: 'b2.contato.secreto' });
  const item2 = await criarItem(env2, a2);
  const c2 = await reivindicar(env2, b2, item2.id);
  const cancel = await acaoReivindicacao(env2, b2, c2.id, 'cancelar');
  assert.equal(cancel.json.reivindicacao.status, 'cancelada');
  assert.equal(cancel.json.reivindicacao.contato_autor, null);
  assert.equal(cancel.json.reivindicacao.contato_reivindicante, null);

  const c3 = await reivindicar(env2, b2, item2.id);
  const recusa = await acaoReivindicacao(env2, a2, c3.id, 'recusar');
  assert.equal(recusa.json.reivindicacao.status, 'recusada');
  assert.equal(recusa.json.reivindicacao.contato_autor, null);
  assert.equal(recusa.json.reivindicacao.contato_reivindicante, null);
});

test('privacidade: global_name nulo -> nome público "Estudante" + 4 últimos dígitos do id, sem o username em lugar nenhum', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env, {
    id: '123456789012345678',
    username: 'ana.sem.nome.secreto',
    global_name: null,
  });
  const beto = await criarUsuarioComSessao(env, { username: 'beto.reivindicante.secreto', global_name: null });
  const item = await criarItem(env, ana);
  const claim = await reivindicar(env, beto, item.id, MSG_B);

  const lista = await GET(env, '/api/items');
  assert.equal(lista.json.itens[0].autor.nome, 'Estudante 5678');
  assert.equal(lista.texto.includes('.secreto'), false, 'listagem pública sem username');
  assert.equal(lista.texto.includes('username'), false);

  const detalhe = await GET(env, `/api/items/${item.id}`);
  assert.equal(detalhe.json.item.autor.nome, 'Estudante 5678');
  assert.equal(detalhe.texto.includes('.secreto'), false, 'detalhe público sem username');

  // global_name vazio ou só espaços também cai no nome genérico
  env.DB.raw.prepare('UPDATE users SET global_name = ? WHERE id = ?').run('   ', ana.id);
  const vazio = await GET(env, '/api/items');
  assert.equal(vazio.json.itens[0].autor.nome, 'Estudante 5678');

  // dentro da reivindicação (pendente) também não aparece username; o nome dos dois é genérico
  const feitas = await GET(env, '/api/claims', { como: beto });
  const c = feitas.json.feitas.find((x) => x.id === claim.id);
  assert.equal(c.autor.nome, 'Estudante 5678');
  assert.equal(c.reivindicante.nome, `Estudante ${beto.id.slice(-4)}`);
  assert.equal(feitas.texto.includes('.secreto'), false);
});
