// public/js/filtros.js: módulo ES puro, testado no Node (sem DOM).
//
// Formato assumido (o mesmo de FILTROS_PADRAO em filtros.js):
//   filtros = { tipo, categoria, status, q, local, de, ate }  ('' ou ausente = sem filtro)
//   status aceita 'todos' (sem filtro de status), além de 'aberto', 'em_devolucao' e 'encerrado'
//   contarFacetas(itens, filtros) -> { tipo: { '': n, perdi: n, encontrei: n }, categoria: { '': n, garrafas: n, ... },
//                                      status: { todos: n, aberto: n, em_devolucao: n, encerrado: n } }
//   cada contador considera TODOS os outros filtros, mas ignora o filtro da própria faceta.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { RAIZ } from './apoio/contexto.mjs';

const { filtrar, contarFacetas, normalizarTexto } = await import(pathToFileURL(path.join(RAIZ, 'public', 'js', 'filtros.js')).href);

let n = 0;
function item(sobrescrever) {
  n += 1;
  return {
    id: n,
    tipo: 'perdi',
    categoria: 'garrafas',
    titulo: 'Item',
    local: 'Local',
    data_ocorrencia: '2026-12-01',
    descricao: 'Descrição do item',
    status: 'aberto',
    ...sobrescrever,
  };
}

const TODOS = { status: 'todos' };
const ids = (lista) => lista.map((i) => i.id);

function acervo() {
  return {
    garrafa: item({ tipo: 'perdi', categoria: 'garrafas', titulo: 'Garrafa térmica', local: 'Cantina', descricao: 'Cor AZUL com adesivo', data_ocorrencia: '2026-11-10', status: 'aberto' }),
    carregador: item({ tipo: 'encontrei', categoria: 'eletronicos', titulo: 'Carregador de notebook', local: 'Biblioteca Central', descricao: 'Fonte preta com cabo', data_ocorrencia: '2026-11-20', status: 'aberto' }),
    carteira: item({ tipo: 'perdi', categoria: 'documentos', titulo: 'Carteira de estudante', local: 'Bloco A, sala 12', descricao: 'Tem um chaveiro de tartaruga', data_ocorrencia: '2026-11-25', status: 'em_devolucao' }),
    casaco: item({ tipo: 'encontrei', categoria: 'vestuario', titulo: 'Casaco cinza', local: 'Bloco A', descricao: 'Moletom com capuz, ação social do curso', data_ocorrencia: '2026-12-01', status: 'encerrado' }),
    fone: item({ tipo: 'perdi', categoria: 'eletronicos', titulo: 'Fone sem fio', local: 'Cantina', descricao: 'Bluetooth branco', data_ocorrencia: '2026-12-03', status: 'aberto' }),
  };
}

test('normalizarTexto: minúsculas, sem acentos, e aceita valores vazios', () => {
  assert.equal(normalizarTexto('Água'), 'agua');
  assert.equal(normalizarTexto('AÇÃO Ñandú Pão'), 'acao nandu pao');
  assert.equal(normalizarTexto('Biblioteca CENTRAL'), 'biblioteca central');
  assert.equal(normalizarTexto(''), '');
  assert.equal(normalizarTexto(null), '');
  assert.equal(normalizarTexto(undefined), '');
});

test('filtrar: sem filtros devolve todos os itens na mesma ordem e sem alterar o original', () => {
  const a = acervo();
  const lista = Object.values(a);
  const copia = [...lista];
  const r = filtrar(lista, TODOS);
  assert.deepEqual(ids(r), ids(lista));
  assert.notEqual(r, lista, 'deve devolver um array novo');
  assert.deepEqual(lista, copia, 'a lista original não pode mudar');
  assert.deepEqual(filtrar([], TODOS), []);
});

test('filtrar: por tipo, por categoria e por status', () => {
  const a = acervo();
  const lista = Object.values(a);
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, tipo: 'perdi' })), ids([a.garrafa, a.carteira, a.fone]));
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, tipo: 'encontrei' })), ids([a.carregador, a.casaco]));
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, tipo: '' })), ids(lista), 'tipo vazio = Todos');
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, categoria: 'eletronicos' })), ids([a.carregador, a.fone]));
  assert.deepEqual(ids(filtrar(lista, { status: 'aberto' })), ids([a.garrafa, a.carregador, a.fone]));
  assert.deepEqual(ids(filtrar(lista, { status: 'em_devolucao' })), ids([a.carteira]));
  assert.deepEqual(ids(filtrar(lista, { status: 'encerrado' })), ids([a.casaco]));
});

test('filtrar: filtros combinam com E (cruzados)', () => {
  const a = acervo();
  const lista = Object.values(a);
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, tipo: 'perdi', categoria: 'eletronicos' })), ids([a.fone]));
  assert.deepEqual(ids(filtrar(lista, { tipo: 'perdi', categoria: 'eletronicos', status: 'encerrado' })), []);
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, tipo: 'perdi', local: 'cantina', q: 'fone' })), ids([a.fone]));
});

test('filtrar: texto livre ignora acentos e maiúsculas e procura em título, local e descrição', () => {
  const a = acervo();
  const lista = Object.values(a);
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, q: 'TERMICA' })), ids([a.garrafa]), 'título sem acento e em maiúsculas');
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, q: 'biblioteca' })), ids([a.carregador]), 'local');
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, q: 'tartaruga' })), ids([a.carteira]), 'descrição');
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, q: 'azul' })), ids([a.garrafa]), 'descrição em maiúsculas');
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, q: 'acao' })), ids([a.casaco]), '"acao" encontra "ação"');
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, q: 'AÇÃO' })), ids([a.casaco]), '"AÇÃO" também');
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, q: 'inexistente' })), []);
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, q: '   ' })), ids(lista), 'só espaços = sem filtro');
});

test('filtrar: filtro de local ignora acentos e maiúsculas e olha só o local', () => {
  const a = acervo();
  const lista = Object.values(a);
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, local: 'BLOCO a' })), ids([a.carteira, a.casaco]));
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, local: 'biblioteca CENTRAL' })), ids([a.carregador]));
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, local: 'tartaruga' })), [], 'a descrição não conta no filtro de local');
});

test('filtrar: de e ate (datas AAAA-MM-DD) são inclusivos', () => {
  const a = acervo();
  const lista = Object.values(a);
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, de: '2026-11-25' })), ids([a.carteira, a.casaco, a.fone]));
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, ate: '2026-11-20' })), ids([a.garrafa, a.carregador]));
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, de: '2026-11-20', ate: '2026-12-01' })), ids([a.carregador, a.carteira, a.casaco]));
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, de: '2026-12-01', ate: '2026-12-01' })), ids([a.casaco]));
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, de: '2027-01-01' })), []);
  assert.deepEqual(ids(filtrar(lista, { ...TODOS, de: '', ate: '' })), ids(lista));
});

test('filtrar: objeto de filtros ausente ou parcial não quebra', () => {
  const lista = Object.values(acervo());
  assert.doesNotThrow(() => filtrar(lista));
  assert.doesNotThrow(() => filtrar(lista, {}));
  assert.doesNotThrow(() => filtrar(lista, { tipo: 'perdi' }));
});

test('contarFacetas: cada contador considera os outros filtros e ignora o da própria faceta', () => {
  const a = acervo();
  const lista = Object.values(a);

  const semFiltros = contarFacetas(lista, TODOS);
  assert.equal(semFiltros.tipo.perdi, 3);
  assert.equal(semFiltros.tipo.encontrei, 2);
  assert.equal(semFiltros.tipo[''], 5);
  assert.equal(semFiltros.categoria.eletronicos, 2);
  assert.equal(semFiltros.categoria.garrafas, 1);
  assert.equal(semFiltros.categoria.documentos, 1);
  assert.equal(semFiltros.categoria.vestuario, 1);
  assert.equal(semFiltros.status.aberto, 3);
  assert.equal(semFiltros.status.em_devolucao, 1);
  assert.equal(semFiltros.status.encerrado, 1);
  assert.equal(semFiltros.status.todos, 5);

  // tipo=perdi + categoria=eletronicos: o item que passa é o fone
  const cruzado = contarFacetas(lista, { ...TODOS, tipo: 'perdi', categoria: 'eletronicos' });
  assert.equal(cruzado.tipo.perdi, 1, 'tipo: aplica categoria=eletronicos, ignora o tipo');
  assert.equal(cruzado.tipo.encontrei, 1, 'tipo: o carregador (encontrei, eletrônico) entraria se o tipo mudasse');
  assert.equal(cruzado.categoria.eletronicos, 1, 'categoria: aplica tipo=perdi, ignora a categoria');
  assert.equal(cruzado.categoria.documentos, 1, 'categoria: a carteira (perdi, documentos) entraria se a categoria mudasse');
  assert.equal(cruzado.categoria.garrafas, 1);
  assert.equal(cruzado.categoria.vestuario, 0, 'o casaco é "encontrei": não entra com tipo=perdi');
  assert.equal(cruzado.status.aberto, 1, 'status: aplica tipo e categoria');
  assert.equal(cruzado.status.encerrado, 0);
});

test('contarFacetas: texto, local e datas valem para todos os contadores', () => {
  const a = acervo();
  const lista = Object.values(a);
  const r = contarFacetas(lista, { ...TODOS, q: 'cantina' });
  assert.equal(r.tipo.perdi, 2);
  assert.equal(r.tipo.encontrei, 0);
  assert.equal(r.categoria.garrafas, 1);
  assert.equal(r.categoria.eletronicos, 1);
  assert.equal(r.categoria.documentos, 0);

  const datas = contarFacetas(lista, { ...TODOS, de: '2026-11-25', ate: '2026-12-01' });
  assert.equal(datas.tipo.perdi, 1);
  assert.equal(datas.tipo.encontrei, 1);
  assert.equal(datas.status.todos, 2);
});

test('contarFacetas: a soma dos contadores de uma faceta bate com filtrar() sem aquele filtro', () => {
  const lista = Object.values(acervo());
  const filtros = { ...TODOS, categoria: 'eletronicos', q: 'o' };
  const r = contarFacetas(lista, filtros);
  assert.equal(r.tipo.perdi, filtrar(lista, { ...filtros, tipo: 'perdi' }).length);
  assert.equal(r.tipo.encontrei, filtrar(lista, { ...filtros, tipo: 'encontrei' }).length);
  assert.equal(r.tipo[''], filtrar(lista, { ...filtros, tipo: '' }).length);
});

test('contarFacetas: lista vazia dá zeros e não quebra', () => {
  const r = contarFacetas([], TODOS);
  assert.equal(r.tipo.perdi, 0);
  assert.equal(r.categoria.garrafas, 0);
  assert.equal(r.status.aberto, 0);
});

test('filtros.js é puro: importar não toca em document, window nem localStorage', async () => {
  assert.equal(typeof globalThis.document, 'undefined');
  assert.equal(typeof globalThis.window, 'undefined');
  const texto = await import('node:fs').then((fs) => fs.readFileSync(path.join(RAIZ, 'public', 'js', 'filtros.js'), 'utf8'));
  assert.doesNotMatch(texto, /\b(document|window|localStorage|sessionStorage|location)\./, 'filtros.js não deve usar DOM nem navegador');
});
