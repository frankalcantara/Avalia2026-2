// Consultas e regras de reivindicações (docs/CONTRATO.md, seção 3: regras 3 a 9, 11 e 12).
//
// Toda transição de estado leva a condição de status no WHERE e confere meta.changes; os efeitos
// em mais de uma linha vão num único DB.batch (transação no D1). Se outro pedido chegou antes,
// nenhuma linha muda e a resposta é 409.

import { ErroApi, bancoDeDados } from './http.js';
import { agora, usuarioPublico } from './sessao.js';
import { buscarLinhaDoItem, erroItemNaoEncontrado } from './itens.js';

export const LIMITE_REIVINDICACOES_24H = 30;
export const ACOES = ['aceitar', 'recusar', 'cancelar', 'concluir'];
const UM_DIA_MS = 24 * 60 * 60 * 1000;

const SELECT_REIVINDICACAO = `
  SELECT c.id, c.item_id, c.status, c.mensagem, c.created_at, c.updated_at,
         c.reivindicante_id, c.autor_id, c.contato_reivindicante, c.contato_autor,
         ru.username AS rei_username, ru.global_name AS rei_global_name, ru.avatar AS rei_avatar,
         au.username AS aut_username, au.global_name AS aut_global_name, au.avatar AS aut_avatar,
         i.titulo AS item_titulo, i.tipo AS item_tipo, i.categoria AS item_categoria,
         i.status AS item_status
    FROM claims c
    JOIN items i ON i.id = c.item_id
    JOIN users ru ON ru.id = c.reivindicante_id
    JOIN users au ON au.id = c.autor_id`;

/** Estados em que os contatos já podem ser entregues às duas partes (regras 6 e 11). */
const STATUS_COM_CONTATO = ['aceita', 'concluida'];

/**
 * Converte a linha do banco no objeto reivindicação da API (só entregue às duas partes).
 * Os contatos ficam gravados desde a abertura, mas só saem na API depois do aceite do autor;
 * antes disso (pendente) e nos estados sem devolução (recusada, cancelada) vêm null para as duas partes.
 */
export function reivindicacaoParaJson(linha) {
  const liberaContato = STATUS_COM_CONTATO.includes(linha.status);
  return {
    id: linha.id,
    item_id: linha.item_id,
    status: linha.status,
    mensagem: linha.mensagem,
    created_at: linha.created_at,
    updated_at: linha.updated_at,
    reivindicante: usuarioPublico({
      id: linha.reivindicante_id,
      username: linha.rei_username,
      global_name: linha.rei_global_name,
      avatar: linha.rei_avatar,
    }),
    autor: usuarioPublico({
      id: linha.autor_id,
      username: linha.aut_username,
      global_name: linha.aut_global_name,
      avatar: linha.aut_avatar,
    }),
    contato_reivindicante: liberaContato ? linha.contato_reivindicante : null,
    contato_autor: liberaContato ? linha.contato_autor : null,
    item: {
      id: linha.item_id,
      titulo: linha.item_titulo,
      tipo: linha.item_tipo,
      categoria: linha.item_categoria,
      status: linha.item_status,
    },
  };
}

function ehViolacaoDeUnique(e) {
  const texto = `${e?.message ?? ''} ${e?.cause?.message ?? ''}`;
  return /UNIQUE constraint failed/i.test(texto);
}

async function buscarLinha(env, id) {
  const db = bancoDeDados(env);
  return db.prepare(`${SELECT_REIVINDICACAO} WHERE c.id = ?`).bind(id).first();
}

async function buscarJson(env, id) {
  const linha = await buscarLinha(env, id);
  return linha ? reivindicacaoParaJson(linha) : null;
}

/** Regras 3 a 6 e 12: abre uma reivindicação sobre um item. */
export async function abrirReivindicacao(env, usuario, itemId, dados) {
  const db = bancoDeDados(env);
  const item = await buscarLinhaDoItem(env, itemId);
  if (!item) throw erroItemNaoEncontrado();
  if (item.autor_id === usuario.id) {
    throw new ErroApi(403, 'PROPRIO_ITEM', 'Você não pode reivindicar o próprio item.');
  }
  if (item.status !== 'aberto') {
    throw new ErroApi(409, 'ITEM_INDISPONIVEL', 'Este item não está mais disponível para reivindicações.');
  }
  const duplicada = await db
    .prepare(
      `SELECT id FROM claims
        WHERE item_id = ? AND reivindicante_id = ? AND status IN ('pendente', 'aceita')`,
    )
    .bind(itemId, usuario.id)
    .first();
  if (duplicada) throw erroDuplicada();

  const agoraIso = agora();
  const desde = new Date(Date.now() - UM_DIA_MS).toISOString();
  let criada;
  try {
    // Regras 4, 6 e 12 dentro do próprio INSERT: o contato das duas partes vem da tabela users.
    criada = await db
      .prepare(
        `INSERT INTO claims (item_id, reivindicante_id, autor_id, mensagem,
                             contato_reivindicante, contato_autor, status, created_at, updated_at)
         SELECT i.id, ru.id, i.autor_id, ?, ru.username, au.username, 'pendente', ?, ?
           FROM items i
           JOIN users au ON au.id = i.autor_id
           JOIN users ru ON ru.id = ?
          WHERE i.id = ? AND i.status = 'aberto'
            AND (SELECT COUNT(*) FROM claims WHERE reivindicante_id = ? AND created_at >= ?) < ?
         RETURNING id`,
      )
      .bind(
        dados.mensagem,
        agoraIso,
        agoraIso,
        usuario.id,
        itemId,
        usuario.id,
        desde,
        LIMITE_REIVINDICACOES_24H,
      )
      .first();
  } catch (e) {
    if (ehViolacaoDeUnique(e)) throw erroDuplicada();
    throw e;
  }
  if (!criada) {
    // Nenhuma linha inserida: o item deixou de estar aberto agora ou o limite diário foi atingido.
    const atual = await buscarLinhaDoItem(env, itemId);
    if (!atual || atual.status !== 'aberto') {
      throw new ErroApi(409, 'ITEM_INDISPONIVEL', 'Este item não está mais disponível para reivindicações.');
    }
    throw new ErroApi(
      429,
      'LIMITE',
      `Limite de ${LIMITE_REIVINDICACOES_24H} reivindicações em 24 horas atingido. Tente de novo mais tarde.`,
    );
  }
  return buscarJson(env, criada.id);
}

function erroDuplicada() {
  return new ErroApi(
    409,
    'REIVINDICACAO_DUPLICADA',
    'Você já tem uma reivindicação ativa para este item.',
  );
}

function erroEstado(mensagem = 'A reivindicação não está num estado que permita esta ação.') {
  return new ErroApi(409, 'ESTADO_INVALIDO', mensagem);
}

function erroConcorrencia() {
  return erroEstado('O estado mudou enquanto o pedido era processado. Atualize a página e tente de novo.');
}

function mudou(resultado) {
  return Number(resultado?.meta?.changes) > 0;
}

/** Regra 7: o autor aceita uma reivindicação pendente; item em devolução; demais pendentes recusadas. */
async function aceitar(env, usuario, claim) {
  const db = bancoDeDados(env);
  if (claim.autor_id !== usuario.id) throw proibido('Só o autor do item pode aceitar a reivindicação.');
  if (claim.status !== 'pendente') throw erroEstado('Só reivindicações pendentes podem ser aceitas.');
  if (claim.item_status !== 'aberto') throw erroEstado('O item não está mais aberto.');
  const t = agora();
  const resultados = await db.batch([
    db
      .prepare(
        `UPDATE items SET status = 'em_devolucao', updated_at = ?
          WHERE id = ? AND autor_id = ? AND status = 'aberto'
            AND EXISTS (SELECT 1 FROM claims WHERE id = ? AND item_id = ? AND status = 'pendente')`,
      )
      .bind(t, claim.item_id, usuario.id, claim.id, claim.item_id),
    db
      .prepare(
        `UPDATE claims SET status = 'aceita', updated_at = ?
          WHERE id = ? AND status = 'pendente'
            AND (SELECT status FROM items WHERE id = ?) = 'em_devolucao'
            AND (SELECT updated_at FROM items WHERE id = ?) = ?`,
      )
      .bind(t, claim.id, claim.item_id, claim.item_id, t),
    db
      .prepare(
        `UPDATE claims SET status = 'recusada', updated_at = ?
          WHERE item_id = ? AND id <> ? AND status = 'pendente'
            AND (SELECT status FROM claims WHERE id = ?) = 'aceita'
            AND (SELECT updated_at FROM claims WHERE id = ?) = ?`,
      )
      .bind(t, claim.item_id, claim.id, claim.id, claim.id, t),
  ]);
  if (!mudou(resultados[0]) || !mudou(resultados[1])) throw erroConcorrencia();
}

/** O autor recusa uma reivindicação pendente. */
async function recusar(env, usuario, claim) {
  const db = bancoDeDados(env);
  if (claim.autor_id !== usuario.id) throw proibido('Só o autor do item pode recusar a reivindicação.');
  if (claim.status !== 'pendente') throw erroEstado('Só reivindicações pendentes podem ser recusadas.');
  const t = agora();
  const resultado = await db
    .prepare(
      `UPDATE claims SET status = 'recusada', updated_at = ?
        WHERE id = ? AND autor_id = ? AND status = 'pendente'`,
    )
    .bind(t, claim.id, usuario.id)
    .run();
  if (!mudou(resultado)) throw erroConcorrencia();
}

/** Regra 8: o reivindicante cancela a própria reivindicação; se estava aceita, o item volta a aberto. */
async function cancelar(env, usuario, claim) {
  const db = bancoDeDados(env);
  if (claim.reivindicante_id !== usuario.id) {
    throw proibido('Só quem abriu a reivindicação pode cancelá-la.');
  }
  if (claim.status !== 'pendente' && claim.status !== 'aceita') {
    throw erroEstado('Só reivindicações pendentes ou aceitas podem ser canceladas.');
  }
  const t = agora();
  const resultados = await db.batch([
    db
      .prepare(
        `UPDATE claims SET status = 'cancelada', updated_at = ?
          WHERE id = ? AND reivindicante_id = ? AND status = ?`,
      )
      .bind(t, claim.id, usuario.id, claim.status),
    db
      .prepare(
        `UPDATE items SET status = 'aberto', updated_at = ?
          WHERE id = ? AND status = 'em_devolucao'
            AND (SELECT status FROM claims WHERE id = ?) = 'cancelada'
            AND (SELECT updated_at FROM claims WHERE id = ?) = ?
            AND ? = 'aceita'`,
      )
      .bind(t, claim.item_id, claim.id, claim.id, t, claim.status),
  ]);
  if (!mudou(resultados[0])) throw erroConcorrencia();
}

/** Regra 9: qualquer das duas partes conclui uma reivindicação aceita; o item é encerrado. */
async function concluir(env, usuario, claim) {
  const db = bancoDeDados(env);
  if (claim.autor_id !== usuario.id && claim.reivindicante_id !== usuario.id) {
    throw proibido('Só as partes da reivindicação podem concluí-la.');
  }
  if (claim.status !== 'aceita') throw erroEstado('Só reivindicações aceitas podem ser concluídas.');
  const t = agora();
  const resultados = await db.batch([
    db
      .prepare(
        `UPDATE claims SET status = 'concluida', updated_at = ?
          WHERE id = ? AND status = 'aceita'
            AND EXISTS (SELECT 1 FROM items WHERE id = ? AND status = 'em_devolucao')`,
      )
      .bind(t, claim.id, claim.item_id),
    db
      .prepare(
        `UPDATE items SET status = 'encerrado', encerrado_em = ?, updated_at = ?
          WHERE id = ? AND status = 'em_devolucao'
            AND (SELECT status FROM claims WHERE id = ?) = 'concluida'
            AND (SELECT updated_at FROM claims WHERE id = ?) = ?`,
      )
      .bind(t, t, claim.item_id, claim.id, claim.id, t),
  ]);
  if (!mudou(resultados[0]) || !mudou(resultados[1])) throw erroConcorrencia();
}

function proibido(mensagem) {
  return new ErroApi(403, 'PROIBIDO', mensagem);
}

const TRANSICOES = { aceitar, recusar, cancelar, concluir };

/** Aplica uma ação (aceitar, recusar, cancelar ou concluir) e devolve a reivindicação atualizada. */
export async function transicionarReivindicacao(env, usuario, id, acao) {
  const transicao = TRANSICOES[acao];
  if (!ACOES.includes(acao) || !transicao) {
    throw new ErroApi(404, 'NAO_ENCONTRADO', 'Ação não encontrada.');
  }
  const claim = await buscarLinha(env, id);
  if (!claim) throw new ErroApi(404, 'NAO_ENCONTRADO', 'Reivindicação não encontrada.');
  await transicao(env, usuario, claim);
  return buscarJson(env, id);
}

/** GET /api/claims: feitas (sou o reivindicante) e recebidas (sou o autor do item). */
export async function listarDoUsuario(env, usuario) {
  const db = bancoDeDados(env);
  const [feitas, recebidas] = await Promise.all([
    db
      .prepare(`${SELECT_REIVINDICACAO} WHERE c.reivindicante_id = ? ORDER BY c.id DESC`)
      .bind(usuario.id)
      .all(),
    db
      .prepare(`${SELECT_REIVINDICACAO} WHERE c.autor_id = ? ORDER BY c.id DESC`)
      .bind(usuario.id)
      .all(),
  ]);
  return {
    feitas: (feitas.results || []).map(reivindicacaoParaJson),
    recebidas: (recebidas.results || []).map(reivindicacaoParaJson),
  };
}

/** A reivindicação mais recente do usuário sobre o item, ou null. */
export async function minhaReivindicacaoNoItem(env, usuario, itemId) {
  const db = bancoDeDados(env);
  const linha = await db
    .prepare(`${SELECT_REIVINDICACAO} WHERE c.item_id = ? AND c.reivindicante_id = ? ORDER BY c.id DESC LIMIT 1`)
    .bind(itemId, usuario.id)
    .first();
  return linha ? reivindicacaoParaJson(linha) : null;
}

/** Todas as reivindicações de um item (só para o autor do item). */
export async function reivindicacoesDoItem(env, itemId) {
  const db = bancoDeDados(env);
  const resultado = await db
    .prepare(`${SELECT_REIVINDICACAO} WHERE c.item_id = ? ORDER BY c.id DESC`)
    .bind(itemId)
    .all();
  return (resultado.results || []).map(reivindicacaoParaJson);
}
