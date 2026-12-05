// Itens: criação, validação, normalização, listagem com filtros, detalhe e limite de 24 h (seções 3 e 4 do contrato).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GET,
  chamar,
  HORA,
  POST,
  agoraISO,
  corpoItem,
  criarEnv,
  criarItem,
  criarUsuarioComSessao,
  dataRelativa,
  inserirItem,
  linha,
} from './apoio/contexto.mjs';

const CHAVES_ITEM = [
  'autor', 'categoria', 'created_at', 'data_ocorrencia', 'descricao', 'encerrado_em', 'id', 'local', 'status', 'tipo', 'titulo',
  'total_reivindicacoes_ativas',
];

async function cenario() {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env, { username: 'ana.dev', global_name: 'Ana Souza', avatar: 'avana' });
  return { env, ana };
}

function afirmarErro(r, status, codigo) {
  assert.equal(r.status, status, `status esperado ${status}, veio ${r.status}: ${r.texto}`);
  assert.equal(r.json?.ok, false);
  assert.equal(typeof r.json?.erro?.codigo, 'string');
  assert.equal(typeof r.json?.erro?.mensagem, 'string');
  if (codigo) assert.equal(r.json.erro.codigo, codigo);
}

// ---------------------------------------------------------------------------------------------
// Criação
// ---------------------------------------------------------------------------------------------

test('itens: criar devolve 201 com o item completo e o autor da sessão', async () => {
  const { env, ana } = await cenario();
  const r = await POST(env, '/api/items', { como: ana, corpo: corpoItem() });
  assert.equal(r.status, 201);
  assert.equal(r.json.ok, true);
  const item = r.json.item;
  assert.deepEqual(Object.keys(item).sort(), CHAVES_ITEM);
  assert.equal(typeof item.id, 'number');
  assert.equal(item.status, 'aberto');
  assert.equal(item.encerrado_em, null);
  assert.equal(item.total_reivindicacoes_ativas, 0);
  assert.equal(item.tipo, 'perdi');
  assert.equal(item.categoria, 'garrafas');
  assert.equal(item.titulo, 'Garrafa térmica azul');
  assert.match(item.created_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.deepEqual(item.autor, {
    id: ana.id,
    nome: 'Ana Souza',
    avatar_url: `https://cdn.discordapp.com/avatars/${ana.id}/avana.png?size=64`,
  });
  const gravado = linha(env, 'SELECT * FROM items WHERE id = ?', item.id);
  assert.equal(gravado.autor_id, ana.id);
  assert.equal(gravado.status, 'aberto');
  assert.match(gravado.created_at, /^\d{4}-\d{2}-\d{2}T/);
  assert.match(gravado.updated_at, /^\d{4}-\d{2}-\d{2}T/);
});

test('itens: o cliente não escolhe autor_id, status, id nem datas (campos extras são ignorados)', async () => {
  const { env, ana } = await cenario();
  const beto = await criarUsuarioComSessao(env);
  const r = await POST(env, '/api/items', {
    como: ana,
    corpo: {
      ...corpoItem(),
      autor_id: beto.id,
      user_id: beto.id,
      status: 'encerrado',
      id: 777,
      created_at: '2000-01-01T00:00:00.000Z',
      encerrado_em: '2000-01-01T00:00:00.000Z',
      campo_inventado: 'x',
    },
  });
  assert.equal(r.status, 201);
  assert.equal(r.json.item.autor.id, ana.id);
  assert.equal(r.json.item.status, 'aberto');
  assert.notEqual(r.json.item.id, 777);
  assert.equal(r.json.item.encerrado_em, null);
  assert.notEqual(r.json.item.created_at, '2000-01-01T00:00:00.000Z');
  const gravado = linha(env, 'SELECT * FROM items WHERE id = ?', r.json.item.id);
  assert.equal(gravado.autor_id, ana.id);
  assert.equal(gravado.status, 'aberto');
  assert.equal('campo_inventado' in gravado, false);
});

test('itens: aceita as quatro categorias e os dois tipos', async () => {
  const { env, ana } = await cenario();
  for (const categoria of ['eletronicos', 'documentos', 'garrafas', 'vestuario']) {
    for (const tipo of ['perdi', 'encontrei']) {
      const r = await POST(env, '/api/items', { como: ana, corpo: corpoItem({ tipo, categoria }) });
      assert.equal(r.status, 201, `${tipo}/${categoria}: ${r.texto}`);
      assert.equal(r.json.item.tipo, tipo);
      assert.equal(r.json.item.categoria, categoria);
    }
  }
});

test('itens: rejeita tipo e categoria fora da lista (400)', async () => {
  const { env, ana } = await cenario();
  for (const mudanca of [{ tipo: 'achei' }, { tipo: '' }, { tipo: ['perdi'] }, { categoria: 'moveis' }, { categoria: 'GARRAFAS' }, { categoria: null }]) {
    const r = await POST(env, '/api/items', { como: ana, corpo: corpoItem(mudanca) });
    afirmarErro(r, 400);
  }
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM items').n, 0);
});

test('itens: campos obrigatórios ausentes dão 400', async () => {
  const { env, ana } = await cenario();
  for (const campo of ['tipo', 'categoria', 'titulo', 'local', 'data_ocorrencia', 'descricao']) {
    const corpo = corpoItem();
    delete corpo[campo];
    afirmarErro(await POST(env, '/api/items', { como: ana, corpo }), 400);
  }
});

test('itens: limites de tamanho de titulo (3 a 80), local (3 a 120) e descricao (10 a 1000)', async () => {
  const { env, ana } = await cenario();
  const casos = [
    ['titulo', 2, 3, 80, 81],
    ['local', 2, 3, 120, 121],
    ['descricao', 9, 10, 1000, 1001],
  ];
  for (const [campo, curtoDemais, minimo, maximo, longoDemais] of casos) {
    afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ [campo]: 'x'.repeat(curtoDemais) }) }), 400);
    afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ [campo]: 'x'.repeat(longoDemais) }) }), 400);
    const ok1 = await POST(env, '/api/items', { como: ana, corpo: corpoItem({ [campo]: 'x'.repeat(minimo) }) });
    assert.equal(ok1.status, 201, `${campo} com ${minimo} caracteres deveria passar: ${ok1.texto}`);
    const ok2 = await POST(env, '/api/items', { como: ana, corpo: corpoItem({ [campo]: 'x'.repeat(maximo) }) });
    assert.equal(ok2.status, 201, `${campo} com ${maximo} caracteres deveria passar: ${ok2.texto}`);
  }
});

test('itens: o tamanho conta caracteres, não bytes (80 "é" passam; 81 não)', async () => {
  const { env, ana } = await cenario();
  assert.equal((await POST(env, '/api/items', { como: ana, corpo: corpoItem({ titulo: 'é'.repeat(80) }) })).status, 201);
  afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ titulo: 'é'.repeat(81) }) }), 400);
});

test('itens: o tamanho é medido depois de aparar (só espaços não vale)', async () => {
  const { env, ana } = await cenario();
  afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ titulo: '    ab    ' }) }), 400);
  afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ titulo: '          ' }) }), 400);
  afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ local: '   ' }) }), 400);
  afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ descricao: '          \n\n   ' }) }), 400);
});

test('itens: campos de texto com tipo errado (número, lista, objeto) dão 400', async () => {
  const { env, ana } = await cenario();
  for (const valor of [12345, ['Garrafa'], { a: 1 }, true]) {
    afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ titulo: valor }) }), 400);
    afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ descricao: valor }) }), 400);
  }
  afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ data_ocorrencia: 20261201 }) }), 400);
});

test('itens: normaliza os textos (aparar, reduzir espaços, tirar caracteres de controle)', async () => {
  const { env, ana } = await cenario();
  const r = await POST(env, '/api/items', {
    como: ana,
    corpo: corpoItem({
      titulo: '   Garrafa    térmica \u0007azul   ',
      local: '  Prédio   B,   sala  12 ',
      descricao: '  Primeira   linha  do texto\nSegunda   linha\u0000 aqui  ',
    }),
  });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.item.titulo, 'Garrafa térmica azul');
  assert.equal(r.json.item.local, 'Prédio B, sala 12');
  assert.equal(r.json.item.descricao, 'Primeira linha do texto\nSegunda linha aqui');
});

test('itens: quebras de linha não sobrevivem no título e no local, mas sim na descrição', async () => {
  const { env, ana } = await cenario();
  const r = await POST(env, '/api/items', {
    como: ana,
    corpo: corpoItem({ titulo: 'Garrafa\nazul', local: 'Prédio\nB', descricao: 'Linha um do texto\nLinha dois do texto' }),
  });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.item.titulo.includes('\n'), false);
  assert.equal(r.json.item.local.includes('\n'), false);
  assert.equal(r.json.item.descricao.includes('\n'), true);
});

test('itens: HTML e script no texto são guardados como texto puro (a tela usa textContent)', async () => {
  const { env, ana } = await cenario();
  const perigoso = '<img src=x onerror=alert(1)>';
  const r = await POST(env, '/api/items', { como: ana, corpo: corpoItem({ titulo: perigoso, descricao: '<script>alert("x")</script> texto' }) });
  assert.equal(r.status, 201);
  assert.equal(r.json.item.titulo, perigoso);
  const lista = await GET(env, '/api/items');
  assert.equal(lista.json.itens[0].titulo, perigoso);
});

test('itens: valida data_ocorrencia (formato, calendário, futuro e mínimo de 2020-01-01)', async () => {
  const { env, ana } = await cenario();
  const invalidas = ['05/12/2026', '2026-12-5', '2026-02-30', '2026-13-01', '2026-12-05T10:00:00Z', 'ontem', '', '2019-12-31', '1999-01-01', dataRelativa(3), dataRelativa(30), '2999-01-01'];
  for (const data of invalidas) {
    afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ data_ocorrencia: data }) }), 400);
  }
  for (const data of ['2020-01-01', dataRelativa(-400), dataRelativa(0), dataRelativa(1)]) {
    const r = await POST(env, '/api/items', { como: ana, corpo: corpoItem({ data_ocorrencia: data }) });
    assert.equal(r.status, 201, `${data} deveria valer: ${r.texto}`);
    assert.equal(r.json.item.data_ocorrencia, data);
  }
});

test('itens: corpo que não é um objeto JSON dá 400', async () => {
  const { env, ana } = await cenario();
  for (const bruto of ['', 'isto não é json', '{', '[]', '"texto"', 'null', '123']) {
    afirmarErro(await POST(env, '/api/items', { como: ana, bruto }), 400);
  }
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM items').n, 0);
});

// ---------------------------------------------------------------------------------------------
// Limite de 20 itens por usuário em 24 h
// ---------------------------------------------------------------------------------------------

test('itens: o 21º item em 24 horas dá 429 LIMITE, sem afetar outro usuário', async () => {
  const { env, ana } = await cenario();
  const beto = await criarUsuarioComSessao(env);
  for (let i = 1; i <= 20; i += 1) {
    const r = await POST(env, '/api/items', { como: ana, corpo: corpoItem({ titulo: `Item numero ${i}` }) });
    assert.equal(r.status, 201, `o item ${i} deveria passar: ${r.texto}`);
  }
  afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem({ titulo: 'Item numero 21' }) }), 429, 'LIMITE');
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM items WHERE autor_id = ?', ana.id).n, 20);
  assert.equal((await POST(env, '/api/items', { como: beto, corpo: corpoItem() })).status, 201, 'o limite é por usuário');
});

test('itens: itens de mais de 24 horas atrás não contam no limite', async () => {
  const { env, ana } = await cenario();
  for (let i = 0; i < 20; i += 1) inserirItem(env, ana.id, { created_at: agoraISO(-25 * HORA), updated_at: agoraISO(-25 * HORA) });
  const r = await POST(env, '/api/items', { como: ana, corpo: corpoItem() });
  assert.equal(r.status, 201, r.texto);
});

test('itens: 20 criados nas últimas 24 horas (inseridos direto) já bloqueiam o próximo', async () => {
  const { env, ana } = await cenario();
  for (let i = 0; i < 20; i += 1) inserirItem(env, ana.id, { created_at: agoraISO(-23 * HORA) });
  afirmarErro(await POST(env, '/api/items', { como: ana, corpo: corpoItem() }), 429, 'LIMITE');
});

// ---------------------------------------------------------------------------------------------
// Listagem
// ---------------------------------------------------------------------------------------------

test('lista: é pública, traz o formato do contrato e ordena do mais recente para o mais antigo', async () => {
  const { env, ana } = await cenario();
  const ids = [];
  for (let i = 0; i < 3; i += 1) ids.push(inserirItem(env, ana.id, { titulo: `Item ${i}`, created_at: agoraISO((i - 10) * HORA) }));
  const r = await GET(env, '/api/items');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.deepEqual(r.json.itens.map((i) => i.id), [ids[2], ids[1], ids[0]]);
  for (const item of r.json.itens) {
    assert.deepEqual(Object.keys(item).sort(), CHAVES_ITEM);
    assert.deepEqual(Object.keys(item.autor).sort(), ['avatar_url', 'id', 'nome']);
    assert.equal(item.total_reivindicacoes_ativas, 0);
  }
});

test('lista: usuário sem avatar tem avatar_url null e sem global_name aparece como "Estudante" + 4 últimos dígitos do id', async () => {
  const env = criarEnv();
  const semPerfil = await criarUsuarioComSessao(env, { username: 'so.username', global_name: null, avatar: null });
  inserirItem(env, semPerfil.id);
  const r = await GET(env, '/api/items');
  assert.equal(r.json.itens[0].autor.nome, `Estudante ${semPerfil.id.slice(-4)}`);
  assert.equal(r.texto.includes('so.username'), false);
  assert.equal(r.json.itens[0].autor.avatar_url, null);
});

test('lista: vazia devolve itens: []', async () => {
  const r = await GET(criarEnv(), '/api/items');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true, itens: [] });
});

test('lista: devolve no máximo 500 itens', async () => {
  const { env, ana } = await cenario();
  env.DB.raw.exec('BEGIN');
  for (let i = 0; i < 505; i += 1) inserirItem(env, ana.id, { titulo: `Item em massa ${i}` });
  env.DB.raw.exec('COMMIT');
  const r = await GET(env, '/api/items');
  assert.equal(r.json.itens.length, 500);
});

test('lista: sem filtro de status traz itens abertos, em devolução e encerrados', async () => {
  const { env, ana } = await cenario();
  for (const status of ['aberto', 'em_devolucao', 'encerrado']) inserirItem(env, ana.id, { status });
  const r = await GET(env, '/api/items');
  assert.deepEqual(r.json.itens.map((i) => i.status).sort(), ['aberto', 'em_devolucao', 'encerrado']);
});

async function cenarioFiltros() {
  const { env, ana } = await cenario();
  const beto = await criarUsuarioComSessao(env);
  const id = {};
  id.zebra = inserirItem(env, ana.id, { tipo: 'perdi', categoria: 'garrafas', titulo: 'Garrafa zebra', local: 'Cantina', descricao: 'Garrafa listrada preta e branca', data_ocorrencia: '2026-11-10', status: 'aberto' });
  id.biblio = inserirItem(env, ana.id, { tipo: 'encontrei', categoria: 'eletronicos', titulo: 'Carregador', local: 'Biblioteca central', descricao: 'Carregador de notebook preto', data_ocorrencia: '2026-11-20', status: 'aberto' });
  id.chaveiro = inserirItem(env, beto.id, { tipo: 'perdi', categoria: 'documentos', titulo: 'Carteira de estudante', local: 'Bloco A', descricao: 'Com um chaveiro de tartaruga preso', data_ocorrencia: '2026-11-25', status: 'em_devolucao' });
  id.casaco = inserirItem(env, beto.id, { tipo: 'encontrei', categoria: 'vestuario', titulo: 'Casaco cinza', local: 'Bloco A', descricao: 'Casaco de moletom cinza', data_ocorrencia: '2026-12-01', status: 'encerrado' });
  id.fone = inserirItem(env, beto.id, { tipo: 'perdi', categoria: 'eletronicos', titulo: 'Fone sem fio', local: 'Cantina', descricao: 'Fone bluetooth branco', data_ocorrencia: '2026-12-03', status: 'aberto' });
  return { env, ana, beto, id };
}

async function idsDaLista(env, consulta, opcoes) {
  const r = await GET(env, `/api/items${consulta}`, opcoes);
  assert.equal(r.status, 200, `${consulta}: ${r.texto}`);
  return r.json.itens.map((i) => i.id).sort((a, b) => a - b);
}

const ordenar = (...ids) => [...ids].sort((a, b) => a - b);

test('lista: filtros por tipo, categoria e status', async () => {
  const { env, id } = await cenarioFiltros();
  assert.deepEqual(await idsDaLista(env, '?tipo=perdi'), ordenar(id.zebra, id.chaveiro, id.fone));
  assert.deepEqual(await idsDaLista(env, '?tipo=encontrei'), ordenar(id.biblio, id.casaco));
  assert.deepEqual(await idsDaLista(env, '?categoria=eletronicos'), ordenar(id.biblio, id.fone));
  assert.deepEqual(await idsDaLista(env, '?status=aberto'), ordenar(id.zebra, id.biblio, id.fone));
  assert.deepEqual(await idsDaLista(env, '?status=em_devolucao'), ordenar(id.chaveiro));
  assert.deepEqual(await idsDaLista(env, '?status=encerrado'), ordenar(id.casaco));
});

test('lista: filtros combinados', async () => {
  const { env, id } = await cenarioFiltros();
  assert.deepEqual(await idsDaLista(env, '?tipo=perdi&categoria=eletronicos'), ordenar(id.fone));
  assert.deepEqual(await idsDaLista(env, '?tipo=perdi&categoria=eletronicos&status=encerrado'), []);
  assert.deepEqual(await idsDaLista(env, '?tipo=encontrei&status=aberto'), ordenar(id.biblio));
});

test('lista: q procura no título, no local e na descrição', async () => {
  const { env, id } = await cenarioFiltros();
  assert.deepEqual(await idsDaLista(env, '?q=zebra'), ordenar(id.zebra), 'título');
  assert.deepEqual(await idsDaLista(env, '?q=biblioteca'), ordenar(id.biblio), 'local');
  assert.deepEqual(await idsDaLista(env, '?q=tartaruga'), ordenar(id.chaveiro), 'descrição');
  assert.deepEqual(await idsDaLista(env, '?q=nada-disso-existe'), []);
  assert.deepEqual(await idsDaLista(env, '?q=cantina&tipo=perdi'), ordenar(id.zebra, id.fone));
});

test('lista: de e ate filtram a data de ocorrência (inclusive nos extremos)', async () => {
  const { env, id } = await cenarioFiltros();
  assert.deepEqual(await idsDaLista(env, '?de=2026-11-25'), ordenar(id.chaveiro, id.casaco, id.fone));
  assert.deepEqual(await idsDaLista(env, '?ate=2026-11-20'), ordenar(id.zebra, id.biblio));
  assert.deepEqual(await idsDaLista(env, '?de=2026-11-20&ate=2026-12-01'), ordenar(id.biblio, id.chaveiro, id.casaco));
  assert.deepEqual(await idsDaLista(env, '?de=2027-01-01'), []);
});

test('lista: meus=1 devolve só os itens do usuário da sessão', async () => {
  const { env, ana, beto, id } = await cenarioFiltros();
  assert.deepEqual(await idsDaLista(env, '?meus=1', { como: ana }), ordenar(id.zebra, id.biblio));
  assert.deepEqual(await idsDaLista(env, '?meus=1', { como: beto }), ordenar(id.chaveiro, id.casaco, id.fone));
});

test('lista: meus=1 sem sessão não devolve os itens dos outros', async () => {
  const { env } = await cenarioFiltros();
  const r = await GET(env, '/api/items?meus=1');
  if (r.status === 200) assert.deepEqual(r.json.itens, [], 'sem sessão, meus=1 não pode listar tudo');
  else assert.equal(r.status, 401);
});

test('lista: valores de filtro inválidos dão 400', async () => {
  const { env } = await cenarioFiltros();
  for (const consulta of ['?tipo=abc', '?categoria=abc', '?status=abc', '?de=ontem', '?ate=2026-13-45', '?de=2026-02-30', '?de=2026-12-01&ate=lixo', '?tipo=perdi&categoria=xyz']) {
    afirmarErro(await GET(env, `/api/items${consulta}`), 400);
  }
});

test('lista: tentativas de injeção de SQL em q e nos demais filtros não funcionam', async () => {
  const { env } = await cenarioFiltros();
  const antes = linha(env, 'SELECT COUNT(*) AS n FROM items').n;
  for (const q of ["' OR '1'='1", "x'; DROP TABLE items; --", '" OR 1=1 --', "zebra') OR 1=1 --"]) {
    const r = await GET(env, `/api/items?q=${encodeURIComponent(q)}`);
    assert.equal(r.status, 200, `q=${q}: ${r.texto}`);
    assert.deepEqual(r.json.itens, [], `q=${q} não pode listar itens`);
  }
  for (const filtro of [
    { tipo: "perdi' OR '1'='1" },
    { status: "aberto'; DROP TABLE items;--" },
    { categoria: "garrafas' --" },
    { de: "2026-01-01' OR '1'='1" },
  ]) {
    afirmarErro(await GET(env, `/api/items?${new URLSearchParams(filtro)}`), 400);
  }
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM items').n, antes, 'a tabela items continua intacta');
  assert.equal((await GET(env, '/api/items')).json.itens.length, antes);
});

test('lista: total_reivindicacoes_ativas conta só pendentes e aceitas', async () => {
  const { env, ana } = await cenario();
  const itemId = inserirItem(env, ana.id);
  const outros = [];
  for (let i = 0; i < 5; i += 1) outros.push(await criarUsuarioComSessao(env));
  const status = ['pendente', 'aceita', 'recusada', 'cancelada', 'concluida'];
  outros.forEach((u, i) => {
    env.DB.raw
      .prepare(
        `INSERT INTO claims (item_id, reivindicante_id, autor_id, mensagem, contato_reivindicante, contato_autor, status, created_at, updated_at)
         VALUES (?, ?, ?, 'Mensagem de teste', ?, ?, ?, ?, ?)`,
      )
      .run(itemId, u.id, ana.id, u.username, ana.username, status[i], agoraISO(), agoraISO());
  });
  const r = await GET(env, '/api/items');
  assert.equal(r.json.itens[0].total_reivindicacoes_ativas, 2);
  const d = await GET(env, `/api/items/${itemId}`);
  assert.equal(d.json.item.total_reivindicacoes_ativas, 2);
});

test('lista: POST/PUT/DELETE não autorizados caem em 405', async () => {
  const { env, ana } = await cenario();
  for (const metodo of ['PUT', 'DELETE', 'PATCH']) {
    const r = await chamar(env, metodo, '/api/items', { como: ana, bruto: '{}' });
    assert.equal(r.status, 405, `${metodo} /api/items`);
  }
});

// ---------------------------------------------------------------------------------------------
// Detalhe
// ---------------------------------------------------------------------------------------------

test('detalhe: é público e devolve item, minha_reivindicacao null e lista vazia', async () => {
  const { env, ana } = await cenario();
  const item = await criarItem(env, ana);
  const r = await GET(env, `/api/items/${item.id}`);
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.deepEqual(r.json.item, item);
  assert.equal(r.json.minha_reivindicacao, null);
  assert.deepEqual(r.json.reivindicacoes, []);
});

test('detalhe: id inexistente dá 404 NAO_ENCONTRADO', async () => {
  const { env } = await cenario();
  afirmarErro(await GET(env, '/api/items/99999'), 404, 'NAO_ENCONTRADO');
});

test('detalhe: ids que não são inteiros positivos dão 404 NAO_ENCONTRADO', async () => {
  const { env, ana } = await cenario();
  await criarItem(env, ana);
  for (const id of ['abc', '0', '-1', '1.5', '1e2', '%20', 'NaN', '1;DROP', "1'", '0x1']) {
    afirmarErro(await GET(env, `/api/items/${encodeURIComponent(id)}`), 404, 'NAO_ENCONTRADO');
  }
});

test('detalhe: POST/PUT/DELETE caem em 405', async () => {
  const { env, ana } = await cenario();
  const item = await criarItem(env, ana);
  for (const metodo of ['POST', 'PUT', 'DELETE']) {
    const r = await chamar(env, metodo, `/api/items/${item.id}`, { como: ana });
    assert.equal(r.status, 405, `${metodo} /api/items/:id`);
  }
});

