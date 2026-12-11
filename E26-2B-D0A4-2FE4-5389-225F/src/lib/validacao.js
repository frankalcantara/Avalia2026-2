// Validação e normalização dos campos (docs/CONTRATO.md, seções 2, 3 e 4).

import { ErroApi } from './http.js';

export const TIPOS = ['perdi', 'encontrei'];
export const CATEGORIAS = ['eletronicos', 'documentos', 'garrafas', 'vestuario'];
export const STATUS_ITEM = ['aberto', 'em_devolucao', 'encerrado'];
export const DATA_MINIMA = '2020-01-01';

const UM_DIA_MS = 24 * 60 * 60 * 1000;
// Caracteres invisíveis que embaralham a exibição (largura zero e controle de direção do texto).
const INVISIVEIS =
  /[\u200B\u200C\u200E\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF\u3164\u2800\u115F\u1160\uFFA0\u061C\u00AD\u180E\u034F]/g;
// Pelo menos uma letra ou número: texto só de símbolos, espaços especiais ou "vazios" visuais é recusado.
const VISIVEL = /[\p{L}\p{N}]/u;
const CONTROLE = /\p{Cc}/gu;

function erroValidacao(mensagem) {
  return new ErroApi(400, 'VALIDACAO', mensagem);
}

/**
 * Normaliza um texto: remove caracteres de controle, apara e reduz espaços repetidos.
 * Com `multilinha`, preserva quebras de linha (no máximo uma linha em branco seguida).
 */
export function limparTexto(valor, multilinha = false) {
  let texto = String(valor).normalize('NFC').replace(/\r\n?/g, '\n').replace(/\t/g, ' ');
  texto = texto.replace(INVISIVEIS, '');
  if (multilinha) {
    texto = texto.replace(/[^\S\n]/g, ' ').replace(/(?!\n)\p{Cc}/gu, '');
    return texto
      .split('\n')
      .map((linha) => linha.replace(/ {2,}/g, ' ').trim())
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  texto = texto.replace(/\n/g, ' ').replace(CONTROLE, '');
  return texto.replace(/\s+/g, ' ').trim();
}

function comprimento(texto) {
  return Array.from(texto).length;
}

function campoTexto(corpo, nome, rotulo, minimo, maximo, multilinha = false) {
  const bruto = corpo[nome];
  if (typeof bruto !== 'string') throw erroValidacao(`O campo "${rotulo}" é obrigatório.`);
  const texto = limparTexto(bruto, multilinha);
  const tamanho = comprimento(texto);
  if (tamanho < minimo || tamanho > maximo) {
    throw erroValidacao(`O campo "${rotulo}" deve ter de ${minimo} a ${maximo} caracteres.`);
  }
  if (!VISIVEL.test(texto)) {
    throw erroValidacao(`O campo "${rotulo}" deve ter pelo menos uma letra ou um número.`);
  }
  return texto;
}

/** True se o texto é uma data real de calendário no formato AAAA-MM-DD. */
export function dataReal(texto) {
  if (typeof texto !== 'string') return false;
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (!partes) return false;
  const [ano, mes, dia] = [Number(partes[1]), Number(partes[2]), Number(partes[3])];
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return data.getUTCFullYear() === ano && data.getUTCMonth() === mes - 1 && data.getUTCDate() === dia;
}

/** Maior data de ocorrência aceita: hoje (UTC) mais 1 dia de tolerância de fuso. */
export function dataMaxima(agoraMs = Date.now()) {
  return new Date(agoraMs + UM_DIA_MS).toISOString().slice(0, 10);
}

function campoEscolha(corpo, nome, rotulo, validos) {
  const valor = corpo[nome];
  if (typeof valor !== 'string' || !validos.includes(valor)) {
    throw erroValidacao(`O campo "${rotulo}" deve ser um destes valores: ${validos.join(', ')}.`);
  }
  return valor;
}

/** Valida o corpo de POST /api/items. Ignora campos desconhecidos (inclusive autor_id e status). */
export function validarNovoItem(corpo) {
  const tipo = campoEscolha(corpo, 'tipo', 'tipo', TIPOS);
  const categoria = campoEscolha(corpo, 'categoria', 'categoria', CATEGORIAS);
  const titulo = campoTexto(corpo, 'titulo', 'título', 3, 80);
  const local = campoTexto(corpo, 'local', 'local', 3, 120);
  const data = corpo.data_ocorrencia;
  if (typeof data !== 'string' || !dataReal(data)) {
    throw erroValidacao('O campo "data_ocorrencia" deve ser uma data real no formato AAAA-MM-DD.');
  }
  if (data < DATA_MINIMA) {
    throw erroValidacao(`A data de ocorrência não pode ser anterior a ${DATA_MINIMA}.`);
  }
  if (data > dataMaxima()) {
    throw erroValidacao('A data de ocorrência não pode estar no futuro.');
  }
  const descricao = campoTexto(corpo, 'descricao', 'descrição', 10, 1000, true);
  return { tipo, categoria, titulo, local, data_ocorrencia: data, descricao };
}

/** Valida o corpo de POST /api/items/:id/claims. */
export function validarNovaReivindicacao(corpo) {
  return { mensagem: campoTexto(corpo, 'mensagem', 'mensagem', 10, 500, true) };
}

/** Valida os filtros de GET /api/items (query string). Valores inválidos viram 400. */
export function validarFiltrosDeItens(parametros) {
  const filtros = { tipo: null, categoria: null, status: null, q: null, de: null, ate: null, meus: false };
  const escolhas = [
    ['tipo', TIPOS],
    ['categoria', CATEGORIAS],
    ['status', STATUS_ITEM],
  ];
  for (const [nome, validos] of escolhas) {
    const valor = parametros.get(nome);
    if (valor === null || valor === '') continue;
    if (!validos.includes(valor)) {
      throw erroValidacao(`Filtro "${nome}" inválido. Use: ${validos.join(', ')}.`);
    }
    filtros[nome] = valor;
  }
  const q = parametros.get('q');
  if (q !== null) {
    const texto = limparTexto(q);
    if (comprimento(texto) > 100) throw erroValidacao('O filtro "q" aceita até 100 caracteres.');
    filtros.q = texto || null;
  }
  for (const nome of ['de', 'ate']) {
    const valor = parametros.get(nome);
    if (valor === null || valor === '') continue;
    if (!dataReal(valor)) throw erroValidacao(`Filtro "${nome}" deve ser uma data real AAAA-MM-DD.`);
    filtros[nome] = valor;
  }
  const meus = parametros.get('meus');
  if (meus !== null && meus !== '') {
    if (meus !== '1' && meus !== '0') throw erroValidacao('Filtro "meus" deve ser 1 ou 0.');
    filtros.meus = meus === '1';
  }
  return filtros;
}
