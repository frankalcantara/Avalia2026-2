// Lógica de partidas sobre o D1: serialização pública, jogadas e recordes.
import {
  abrirCelula, alternarBandeira, celulasPublicas, chaveConfig, contarBandeiras, coordenadaValida,
  estadoInicial, gerarMinas, indicesDeMinas, indiceDe, posicaoDe, venceu,
} from "./minesweeper.js";
import { exigirUsuario } from "./auth.js";
import { erro, json, lerJson } from "./http.js";

const COLUNAS_JOGO =
  "id, usuario_id, linhas, colunas, minas, minas_mapa, estado, status, versao, criado_em, iniciado_em, finalizado_em, tempo_ms";

export async function buscarJogoDoUsuario(env, jogoId, usuarioId) {
  return env.DB
    .prepare(`SELECT ${COLUNAS_JOGO} FROM jogos WHERE id = ?1 AND usuario_id = ?2`)
    .bind(jogoId, usuarioId)
    .first();
}

export async function buscarJogoAtual(env, usuarioId) {
  return env.DB
    .prepare(
      `SELECT ${COLUNAS_JOGO} FROM jogos WHERE usuario_id = ?1 AND status IN ('ativo','venceu','perdeu') ORDER BY (status = 'ativo') DESC, criado_em DESC LIMIT 1`,
    )
    .bind(usuarioId)
    .first();
}

/** Posição (1 = melhor) no ranking da configuração; desempate por quem chegou primeiro. */
async function posicaoNoRanking(env, chave, tempoMs, alcancadoEm) {
  const r = await env.DB
    .prepare(
      "SELECT COUNT(*) AS n FROM recordes WHERE config_chave = ?1 AND (tempo_ms < ?2 OR (tempo_ms = ?2 AND alcancado_em < ?3))",
    )
    .bind(chave, tempoMs, alcancadoEm)
    .first();
  return ((r && r.n) || 0) + 1;
}

/** Grava o recorde só se melhorar o tempo do jogador na configuração. */
export async function registrarRecorde(env, jogo, tempoMs, agora) {
  const chave = chaveConfig(jogo);
  const atual = await env.DB
    .prepare("SELECT tempo_ms, alcancado_em, jogo_id FROM recordes WHERE usuario_id = ?1 AND config_chave = ?2")
    .bind(jogo.usuario_id, chave)
    .first();
  let novoRecorde = false;
  let melhorMs = tempoMs;
  let alcancadoEm = agora;
  if (!atual) {
    await env.DB
      .prepare(
        "INSERT INTO recordes (usuario_id, config_chave, linhas, colunas, minas, tempo_ms, jogo_id, alcancado_em) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
      )
      .bind(jogo.usuario_id, chave, jogo.linhas, jogo.colunas, jogo.minas, tempoMs, jogo.id, agora)
      .run();
    novoRecorde = true;
  } else if (tempoMs < atual.tempo_ms) {
    await env.DB
      .prepare(
        "UPDATE recordes SET tempo_ms = ?1, jogo_id = ?2, alcancado_em = ?3 WHERE usuario_id = ?4 AND config_chave = ?5",
      )
      .bind(tempoMs, jogo.id, agora, jogo.usuario_id, chave)
      .run();
    novoRecorde = true;
  } else {
    melhorMs = atual.tempo_ms;
    alcancadoEm = atual.alcancado_em;
  }
  const posicao = await posicaoNoRanking(env, chave, melhorMs, alcancadoEm);
  return { novoRecorde, melhorMs, posicao };
}

/** Objeto `jogo` do contrato. Nunca expõe minas enquanto a partida está ativa. */
export function serializarJogo(row, { recorde, agora = Date.now() } = {}) {
  const { linhas, colunas, minas } = row;
  const status = row.status === "abandonado" ? "perdeu" : row.status;
  const iniciado = row.iniciado_em != null;
  let decorridoMs = 0;
  if (iniciado) {
    if (row.status === "venceu" && row.tempo_ms != null) decorridoMs = row.tempo_ms;
    else decorridoMs = Math.max(0, (row.finalizado_em ?? agora) - row.iniciado_em);
  }
  const jogo = {
    id: row.id,
    linhas,
    colunas,
    minas,
    status: row.status === "abandonado" ? "perdeu" : status,
    iniciado,
    decorridoMs,
    bandeirasRestantes: minas - contarBandeiras(row.estado),
    celulas: celulasPublicas(row.estado, row.minas_mapa, linhas, colunas),
  };
  if (row.status === "perdeu" && row.minas_mapa) {
    let explodiu = -1;
    for (let i = 0; i < row.estado.length; i++) {
      if (row.estado[i] === "a" && row.minas_mapa[i] === "1") { explodiu = i; break; }
    }
    jogo.explodiu = explodiu;
    jogo.minasReveladas = indicesDeMinas(row.minas_mapa);
  }
  if (row.status === "venceu") {
    jogo.tempoFinalMs = row.tempo_ms;
    if (recorde) jogo.recorde = recorde;
  }
  return jogo;
}

/** Para uma partida vencida lida do D1: reconstrói o objeto `recorde`. */
export async function recordeDaVitoria(env, row) {
  const chave = chaveConfig(row);
  const r = await env.DB
    .prepare("SELECT tempo_ms, alcancado_em, jogo_id FROM recordes WHERE usuario_id = ?1 AND config_chave = ?2")
    .bind(row.usuario_id, chave)
    .first();
  if (!r) return undefined;
  return {
    novoRecorde: r.jogo_id === row.id,
    melhorMs: r.tempo_ms,
    posicao: await posicaoNoRanking(env, chave, r.tempo_ms, r.alcancado_em),
  };
}

export async function jogoParaResposta(env, row) {
  const recorde = row.status === "venceu" ? await recordeDaVitoria(env, row) : undefined;
  return serializarJogo(row, { recorde });
}

export async function criarJogo(env, usuarioId, config, agora = Date.now()) {
  const id = globalThis.crypto.randomUUID();
  // Uma partida ativa por usuário: a anterior é abandonada e as antigas são apagadas.
  await env.DB.prepare("UPDATE jogos SET status = 'abandonado', finalizado_em = ?2 WHERE usuario_id = ?1 AND status = 'ativo'")
    .bind(usuarioId, agora).run();
  await env.DB.prepare("DELETE FROM jogos WHERE usuario_id = ?1").bind(usuarioId).run();
  await env.DB
    .prepare(
      "INSERT INTO jogos (id, usuario_id, linhas, colunas, minas, minas_mapa, estado, status, versao, criado_em) VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6, 'ativo', 0, ?7)",
    )
    .bind(id, usuarioId, config.linhas, config.colunas, config.minas, estadoInicial(config.linhas, config.colunas), agora)
    .run();
  return buscarJogoDoUsuario(env, id, usuarioId);
}

/** Auth + corpo + jogo do usuário + estado ativo. Devolve { resposta } em falha ou { usuario, jogo, linha, coluna, idx }. */
async function prepararJogada(request, env) {
  const { usuario, resposta } = await exigirUsuario(request, env);
  if (resposta) return { resposta };
  const corpo = await lerJson(request);
  if (!corpo || typeof corpo.jogoId !== "string" || !corpo.jogoId || corpo.jogoId.length > 64) {
    return { resposta: erro(400, "REQUISICAO_INVALIDA", "Corpo inválido: informe jogoId, linha e coluna.") };
  }
  const { linha, coluna } = corpo;
  if (!Number.isInteger(linha) || !Number.isInteger(coluna)) {
    return { resposta: erro(400, "REQUISICAO_INVALIDA", "linha e coluna devem ser inteiros.") };
  }
  const jogo = await buscarJogoDoUsuario(env, corpo.jogoId, usuario.id);
  if (!jogo) return { resposta: erro(404, "JOGO_NAO_ENCONTRADO", "Partida não encontrada.") };
  if (!coordenadaValida(linha, coluna, jogo.linhas, jogo.colunas)) {
    return { resposta: erro(400, "REQUISICAO_INVALIDA", "Coordenada fora do tabuleiro.") };
  }
  if (jogo.status !== "ativo") return { resposta: erro(409, "JOGO_ENCERRADO", "Esta partida já terminou.") };
  return { usuario, jogo, linha, coluna, idx: indiceDe(linha, coluna, jogo.colunas) };
}

const conflito = () => erro(409, "CONFLITO", "Jogada concorrente; tente novamente.");

export async function executarReveal(request, env, agora = Date.now()) {
  const p = await prepararJogada(request, env);
  if (p.resposta) return p.resposta;
  const { jogo, idx } = p;

  if (jogo.estado[idx] !== "o") {
    return json({ jogo: serializarJogo(jogo, { agora }), mudancas: [] });
  }

  let minasMapa = jogo.minas_mapa;
  let iniciadoEm = jogo.iniciado_em;
  if (!minasMapa) {
    minasMapa = gerarMinas(jogo.linhas, jogo.colunas, jogo.minas, idx);
    iniciadoEm = agora;
  }

  const r = abrirCelula(jogo.estado, minasMapa, idx, jogo.linhas, jogo.colunas);
  let status = "ativo";
  let finalizadoEm = null;
  let tempoMs = null;
  if (r.explodiu) {
    status = "perdeu";
    finalizadoEm = agora;
  } else if (venceu(r.estado, minasMapa)) {
    status = "venceu";
    finalizadoEm = agora;
    tempoMs = Math.max(0, agora - iniciadoEm);
  }

  const upd = await env.DB
    .prepare(
      "UPDATE jogos SET minas_mapa = ?1, estado = ?2, status = ?3, versao = versao + 1, iniciado_em = ?4, finalizado_em = ?5, tempo_ms = ?6 WHERE id = ?7 AND usuario_id = ?8 AND versao = ?9 AND status = 'ativo'",
    )
    .bind(minasMapa, r.estado, status, iniciadoEm, finalizadoEm, tempoMs, jogo.id, jogo.usuario_id, jogo.versao)
    .run();
  if (!upd || !upd.meta || upd.meta.changes !== 1) return conflito();

  const novo = { ...jogo, minas_mapa: minasMapa, estado: r.estado, status, iniciado_em: iniciadoEm, finalizado_em: finalizadoEm, tempo_ms: tempoMs, versao: jogo.versao + 1 };
  let recorde;
  if (status === "venceu") recorde = await registrarRecorde(env, novo, tempoMs, agora);

  const mudancas = r.abertas.map(({ idx: i, valor }) => ({ ...posicaoDe(i, jogo.colunas), valor }));
  return json({ jogo: serializarJogo(novo, { recorde, agora }), mudancas });
}

export async function executarFlag(request, env, agora = Date.now()) {
  const p = await prepararJogada(request, env);
  if (p.resposta) return p.resposta;
  const { jogo, idx, linha, coluna } = p;

  const r = alternarBandeira(jogo.estado, idx);
  if (!r.alterou) {
    return json({ bandeira: false, bandeirasRestantes: jogo.minas - contarBandeiras(jogo.estado), linha, coluna });
  }
  const upd = await env.DB
    .prepare(
      "UPDATE jogos SET estado = ?1, versao = versao + 1 WHERE id = ?2 AND usuario_id = ?3 AND versao = ?4 AND status = 'ativo'",
    )
    .bind(r.estado, jogo.id, jogo.usuario_id, jogo.versao)
    .run();
  if (!upd || !upd.meta || upd.meta.changes !== 1) return conflito();
  return json({ bandeira: r.bandeira, bandeirasRestantes: jogo.minas - contarBandeiras(r.estado), linha, coluna });
}
