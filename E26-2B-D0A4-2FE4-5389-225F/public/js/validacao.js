// Validação e normalização no cliente, espelhando o contrato (seções 2 e 3, regra 13).
// O servidor valida de novo; aqui só damos retorno rápido ao usuário. Módulo puro.

import { TIPOS, CATEGORIAS } from "./rotulos.js";

export const LIMITES = {
  titulo: [3, 80],
  local: [3, 120],
  descricao: [10, 1000],
  mensagem: [10, 500],
};
export const DATA_MINIMA = "2020-01-01";

// Controles, exceto tab, quebra de linha e retorno, tratados à parte.
const CONTROLES = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

// Invisíveis e "vazios" visuais (mesma lista do servidor, src/lib/validacao.js).
const INVISIVEIS =
  /[​‌‎‏‪-‮⁠⁦-⁩﻿ㅤ⠀ᅟᅠﾠ؜­᠎͏]/g;
// Pelo menos uma letra ou número.
const VISIVEL = /[\p{L}\p{N}]/u;

/** Texto de uma linha: sem controles nem invisíveis, espaços reduzidos e aparado. */
export function limparLinha(s) {
  return String(s ?? "")
    .replace(INVISIVEIS, "")
    .replace(/[\t\r\n]+/g, " ")
    .replace(CONTROLES, "")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** Texto de várias linhas: mantém as quebras, reduz espaços e limita linhas em branco seguidas. */
export function limparMultilinha(s) {
  return String(s ?? "")
    .replace(INVISIVEIS, "")
    .replace(/\r\n?/g, "\n")
    .replace(CONTROLES, "")
    .replace(/[ \t]+/g, " ")
    .split("\n")
    .map((linha) => linha.trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Data de hoje (fuso local do navegador) em AAAA-MM-DD, usada no atributo max do input. */
export function hojeISO(agora = new Date()) {
  const dois = (n) => String(n).padStart(2, "0");
  return `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}`;
}

function dataReal(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const [a, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const d = new Date(Date.UTC(a, mes - 1, dia));
  return d.getUTCFullYear() === a && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

function faixa(valor, [min, max], nome) {
  if (valor.length < min) return `${nome}: escreva pelo menos ${min} caracteres.`;
  if (valor.length > max) return `${nome}: no máximo ${max} caracteres.`;
  if (!VISIVEL.test(valor)) return `${nome}: use pelo menos uma letra ou um número.`;
  return null;
}

/** Valida o cadastro de item. Retorna { valores, erros } (erros por nome de campo). */
export function validarItem(dados, hoje = hojeISO()) {
  const valores = {
    tipo: String(dados.tipo ?? ""),
    categoria: String(dados.categoria ?? ""),
    titulo: limparLinha(dados.titulo),
    local: limparLinha(dados.local),
    data_ocorrencia: String(dados.data_ocorrencia ?? "").trim(),
    descricao: limparMultilinha(dados.descricao),
  };
  const erros = {};
  if (!TIPOS.includes(valores.tipo)) erros.tipo = "Escolha se você perdeu ou encontrou o item.";
  if (!CATEGORIAS.includes(valores.categoria)) erros.categoria = "Escolha uma categoria.";
  const eTitulo = faixa(valores.titulo, LIMITES.titulo, "Título");
  if (eTitulo) erros.titulo = eTitulo;
  const eLocal = faixa(valores.local, LIMITES.local, "Local");
  if (eLocal) erros.local = eLocal;
  if (!valores.data_ocorrencia) erros.data_ocorrencia = "Informe a data.";
  else if (!dataReal(valores.data_ocorrencia)) erros.data_ocorrencia = "Data inválida.";
  else if (valores.data_ocorrencia > hoje) erros.data_ocorrencia = "A data não pode ser no futuro.";
  else if (valores.data_ocorrencia < DATA_MINIMA) erros.data_ocorrencia = "A data não pode ser anterior a 01/01/2020.";
  const eDescricao = faixa(valores.descricao, LIMITES.descricao, "Descrição");
  if (eDescricao) erros.descricao = eDescricao;
  return { valores, erros };
}

/** Valida a mensagem de uma reivindicação. Retorna { valor, erro }. */
export function validarMensagem(texto) {
  const valor = limparMultilinha(texto);
  return { valor, erro: faixa(valor, LIMITES.mensagem, "Mensagem") };
}
