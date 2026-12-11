// Consultas e regras de itens (docs/CONTRATO.md, seção 3: regras 1, 2, 10, 12 e 13).

import { ErroApi, bancoDeDados } from './http.js';
import { agora, usuarioPublico } from './sessao.js';

export const LIMITE_ITENS_24H = 20;
export const LIMITE_LISTAGEM = 500;
const UM_DIA_MS = 24 * 60 * 60 * 1000;

const SELECT_ITEM = `
  SELECT i.id, i.tipo, i.categoria, i.titulo, i.local, i.data_ocorrencia, i.descricao,
         i.status, i.created_at, i.encerrado_em, i.autor_id,
         u.username AS autor_username, u.global_name AS autor_global_name, u.avatar AS autor_avatar,
         (SELECT COUNT(*) FROM claims c
           WHERE c.item_id = i.id AND c.status IN ('pendente', 'aceita')) AS total_reivindicacoes_ativas
    FROM items i
    JOIN users u ON u.id = i.autor_id`;

/** Converte a linha do banco no objeto item da API (sem nenhum dado de contato). */
export function itemParaJson(linha) {
  return {
    id: linha.id,
    tipo: linha.tipo,
    categoria: linha.categoria,
    titulo: linha.titulo,
    local: linha.local,
    data_ocorrencia: linha.data_ocorrencia,
    descricao: linha.descricao,
    status: linha.status,
    created_at: linha.created_at,
    encerrado_em: linha.encerrado_em ?? null,
    autor: usuarioPublico({
      id: linha.autor_id,
      username: linha.autor_username,
      global_name: linha.autor_global_name,
      avatar: linha.autor_avatar,
    }),
    total_reivindicacoes_ativas: Number(linha.total_reivindicacoes_ativas) || 0,
  };
}

function escaparLike(texto) {
  return texto.replace(/[\\%_]/g, (c) => `\\${c}`);
}

export function erroItemNaoEncontrado() {
  return new ErroApi(404, 'NAO_ENCONTRADO', 'Item não encontrado.');
}

/** Linha crua do item (com autor e contagem) ou null. */
export async function buscarLinhaDoItem(env, id) {
  const db = bancoDeDados(env);
  return db.prepare(`${SELECT_ITEM} WHERE i.id = ?`).bind(id).first();
}

/** Item no formato da API ou null. */
export async function buscarItem(env, id) {
  const linha = await buscarLinhaDoItem(env, id);
  return linha ? itemParaJson(linha) : null;
}

/** Lista até 500 itens, mais recentes primeiro, com os filtros já validados. */
export async function listarItens(env, filtros, usuario) {
  const db = bancoDeDados(env);
  const condicoes = [];
  const valores = [];
  if (filtros.tipo) {
    condicoes.push('i.tipo = ?');
    valores.push(filtros.tipo);
  }
  if (filtros.categoria) {
    condicoes.push('i.categoria = ?');
    valores.push(filtros.categoria);
  }
  if (filtros.status) {
    condicoes.push('i.status = ?');
    valores.push(filtros.status);
  }
  if (filtros.q) {
    const padrao = `%${escaparLike(filtros.q)}%`;
    condicoes.push(
      "(i.titulo LIKE ? ESCAPE '\\' OR i.local LIKE ? ESCAPE '\\' OR i.descricao LIKE ? ESCAPE '\\')",
    );
    valores.push(padrao, padrao, padrao);
  }
  if (filtros.de) {
    condicoes.push('i.data_ocorrencia >= ?');
    valores.push(filtros.de);
  }
  if (filtros.ate) {
    condicoes.push('i.data_ocorrencia <= ?');
    valores.push(filtros.ate);
  }
  if (filtros.meus) {
    if (!usuario) throw new ErroApi(401, 'SEM_SESSAO', 'É preciso entrar com o Discord para ver seus itens.');
    condicoes.push('i.autor_id = ?');
    valores.push(usuario.id);
  }
  const onde = condicoes.length ? ` WHERE ${condicoes.join(' AND ')}` : '';
  const resultado = await db
    .prepare(`${SELECT_ITEM}${onde} ORDER BY i.created_at DESC, i.id DESC LIMIT ${LIMITE_LISTAGEM}`)
    .bind(...valores)
    .all();
  return (resultado.results || []).map(itemParaJson);
}

/**
 * Cria um item do usuário da sessão (regra 2). O limite de 20 itens em 24 horas (regra 12)
 * vai dentro do próprio INSERT, para não perder corrida entre pedidos simultâneos.
 */
export async function criarItem(env, usuario, dados) {
  const db = bancoDeDados(env);
  const agoraIso = agora();
  const desde = new Date(Date.now() - UM_DIA_MS).toISOString();
  const criado = await db
    .prepare(
      `INSERT INTO items (tipo, categoria, titulo, local, data_ocorrencia, descricao,
                          autor_id, status, created_at, updated_at)
       SELECT ?, ?, ?, ?, ?, ?, ?, 'aberto', ?, ?
        WHERE (SELECT COUNT(*) FROM items WHERE autor_id = ? AND created_at >= ?) < ?
       RETURNING id`,
    )
    .bind(
      dados.tipo,
      dados.categoria,
      dados.titulo,
      dados.local,
      dados.data_ocorrencia,
      dados.descricao,
      usuario.id,
      agoraIso,
      agoraIso,
      usuario.id,
      desde,
      LIMITE_ITENS_24H,
    )
    .first();
  if (!criado) {
    throw new ErroApi(
      429,
      'LIMITE',
      `Limite de ${LIMITE_ITENS_24H} itens cadastrados em 24 horas atingido. Tente de novo mais tarde.`,
    );
  }
  return buscarItem(env, criado.id);
}

/**
 * Regra 10: o autor encerra o próprio item enquanto ele não estiver encerrado; as reivindicações
 * pendentes ou aceitas viram recusadas. Tudo num único batch, com condição de status no WHERE.
 */
export async function encerrarItem(env, usuario, id) {
  const db = bancoDeDados(env);
  const atual = await buscarLinhaDoItem(env, id);
  if (!atual) throw erroItemNaoEncontrado();
  if (atual.autor_id !== usuario.id) {
    throw new ErroApi(403, 'PROIBIDO', 'Só o autor do item pode encerrá-lo.');
  }
  if (atual.status === 'encerrado') {
    throw new ErroApi(409, 'ESTADO_INVALIDO', 'O item já está encerrado.');
  }
  const agoraIso = agora();
  const resultados = await db.batch([
    db
      .prepare(
        `UPDATE items SET status = 'encerrado', encerrado_em = ?, updated_at = ?
          WHERE id = ? AND autor_id = ? AND status <> 'encerrado'`,
      )
      .bind(agoraIso, agoraIso, id, usuario.id),
    db
      .prepare(
        `UPDATE claims SET status = 'recusada', updated_at = ?
          WHERE item_id = ? AND status IN ('pendente', 'aceita')
            AND (SELECT status FROM items WHERE id = ?) = 'encerrado'
            AND (SELECT encerrado_em FROM items WHERE id = ?) = ?`,
      )
      .bind(agoraIso, id, id, id, agoraIso),
  ]);
  if (!resultados[0]?.meta?.changes) {
    throw new ErroApi(409, 'ESTADO_INVALIDO', 'O estado do item mudou. Atualize a página e tente de novo.');
  }
  return buscarItem(env, id);
}
