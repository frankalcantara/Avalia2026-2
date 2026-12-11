// Filtros cruzados em memória. Módulo PURO (sem DOM), testável no Node.
// Exporta: normalizarTexto, filtrar, contarFacetas (e utilitários de URL).

import { TIPOS, CATEGORIAS } from "./rotulos.js";

export const STATUS_FILTRO = ["ativos", "todos", "aberto", "em_devolucao", "encerrado"];

export const FILTROS_PADRAO = Object.freeze({
  tipo: "", // "" = todos
  categoria: "", // "" = todas
  status: "ativos", // aberto + em_devolucao
  q: "",
  local: "",
  de: "",
  ate: "",
});

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

/** Minúsculas, sem acentos e com espaços reduzidos. */
export function normalizarTexto(s) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Cache do texto pesquisável de cada item (a lista não muda entre teclas digitadas).
const cacheTexto = new WeakMap();

function textoDoItem(item) {
  let t = cacheTexto.get(item);
  if (t === undefined) {
    t = {
      busca: normalizarTexto(`${item.titulo ?? ""} ${item.local ?? ""} ${item.descricao ?? ""}`),
      local: normalizarTexto(item.local),
    };
    cacheTexto.set(item, t);
  }
  return t;
}

function statusPassa(statusDoItem, filtro) {
  if (filtro === "todos") return true;
  if (filtro === "ativos") return statusDoItem === "aberto" || statusDoItem === "em_devolucao";
  return statusDoItem === filtro;
}

/** Prepara os filtros uma vez (completa os padrões e normaliza o texto). */
function preparar(filtros) {
  const f = { ...FILTROS_PADRAO, ...(filtros ?? {}) };
  f.tokens = normalizarTexto(f.q).split(" ").filter(Boolean);
  f.localN = normalizarTexto(f.local);
  return f;
}

function passa(item, f) {
  if (f.tipo && item.tipo !== f.tipo) return false;
  if (f.categoria && item.categoria !== f.categoria) return false;
  if (!statusPassa(item.status, f.status)) return false;
  if (f.de && !(item.data_ocorrencia >= f.de)) return false;
  if (f.ate && !(item.data_ocorrencia <= f.ate)) return false;
  if (f.tokens.length || f.localN) {
    const t = textoDoItem(item);
    if (f.localN && !t.local.includes(f.localN)) return false;
    for (const token of f.tokens) if (!t.busca.includes(token)) return false;
  }
  return true;
}

/** Itens que passam por TODOS os filtros ao mesmo tempo (ordem preservada). */
export function filtrar(itens, filtros) {
  const f = preparar(filtros);
  return (itens ?? []).filter((item) => passa(item, f));
}

/**
 * Contadores por faceta: para cada opção, quantos itens passariam com os OUTROS
 * filtros ativos e aquela opção escolhida.
 * Retorna { tipo: {"": n, perdi: n, ...}, categoria: {...}, status: {ativos: n, todos: n, ...} }.
 */
export function contarFacetas(itens, filtros) {
  const f = preparar(filtros);
  const lista = itens ?? [];
  const facetas = [
    ["tipo", ["", ...TIPOS]],
    ["categoria", ["", ...CATEGORIAS]],
    ["status", STATUS_FILTRO],
  ];
  const resultado = { tipo: {}, categoria: {}, status: {} };
  for (const [faceta, valores] of facetas) {
    for (const valor of valores) {
      const g = { ...f, [faceta]: valor };
      let n = 0;
      for (const item of lista) if (passa(item, g)) n += 1;
      resultado[faceta][valor] = n;
    }
  }
  return resultado;
}

/** Os filtros atuais diferem do padrão? */
export function temFiltrosAtivos(filtros) {
  const f = { ...FILTROS_PADRAO, ...(filtros ?? {}) };
  return Object.keys(FILTROS_PADRAO).some((k) => f[k] !== FILTROS_PADRAO[k]);
}

/** "?tipo=perdi&categoria=garrafas" -> filtros válidos (valor inválido vira o padrão). */
export function filtrosDaQuery(search) {
  const p = new URLSearchParams(search ?? "");
  const f = { ...FILTROS_PADRAO };
  const tipo = p.get("tipo");
  if (TIPOS.includes(tipo)) f.tipo = tipo;
  const categoria = p.get("categoria");
  if (CATEGORIAS.includes(categoria)) f.categoria = categoria;
  const status = p.get("status");
  if (STATUS_FILTRO.includes(status)) f.status = status;
  f.q = (p.get("q") ?? "").slice(0, 100);
  f.local = (p.get("local") ?? "").slice(0, 120);
  const de = p.get("de");
  if (de && DATA_ISO.test(de)) f.de = de;
  const ate = p.get("ate");
  if (ate && DATA_ISO.test(ate)) f.ate = ate;
  return f;
}

/** Filtros -> query string (sem "?"), só com o que difere do padrão. */
export function filtrosParaQuery(filtros) {
  const f = { ...FILTROS_PADRAO, ...(filtros ?? {}) };
  const p = new URLSearchParams();
  for (const chave of Object.keys(FILTROS_PADRAO)) {
    if (f[chave] !== FILTROS_PADRAO[chave]) p.set(chave, f[chave]);
  }
  return p.toString();
}
