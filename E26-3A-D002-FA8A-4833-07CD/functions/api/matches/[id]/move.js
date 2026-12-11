import {
  applyMatchOutcomeToRanking,
  checkWinner,
  chooseBestMove,
  ensureGameSchema,
  getSessionUser,
  upsertRankingUser,
} from "../../../lib/ttt.js";

export async function onRequestPost(context) {
  const { request, env, params } = context;
  const db = env.db_e26_3a_d002_fa8a_4833_07cd;

  if (!db) {
    return Response.json({ ok: false, error: "Binding db_e26_3a_d002_fa8a_4833_07cd ausente." }, { status: 500 });
  }

  await ensureGameSchema(db);
  const matchId = String(params?.id || "").trim();
  const body = await request.json().catch(() => ({}));
  const sessionUser = getSessionUser(request);

  const actorId = sessionUser?.userId || String(body.userId || "").trim().slice(0, 64);
  const actorName = sessionUser?.username || String(body.username || actorId).trim().slice(0, 80);
  const actorAvatar = sessionUser?.avatar || "https://cdn.discordapp.com/embed/avatars/0.png";
  const cellIndex = Number(body.cellIndex);

  if (!actorId) {
    return Response.json({ ok: false, error: "Usuário não autenticado." }, { status: 401 });
  }
  if (!Number.isInteger(cellIndex) || cellIndex < 0 || cellIndex > 8) {
    return Response.json({ ok: false, error: "Posição de jogada inválida (deve ser 0 a 8)." }, { status: 400 });
  }

  const match = await db.prepare("SELECT * FROM ttt_matches WHERE id = ?").bind(matchId).first();
  if (!match) {
    return Response.json({ ok: false, error: "Partida não encontrada." }, { status: 404 });
  }
  if (match.status !== "in_progress") {
    return Response.json({ ok: false, error: "Esta partida já foi encerrada." }, { status: 409 });
  }

  const expectedPlayerId = match.current_turn === "X" ? match.player_x_id : match.player_o_id;
  if (actorId !== expectedPlayerId) {
    return Response.json({
      ok: false,
      error: `Não é o seu turno. Turno atual: ${match.current_turn} (${expectedPlayerId}).`,
    }, { status: 403 });
  }

  const boardArr = match.board.split("");
  if (boardArr[cellIndex] !== "-") {
    return Response.json({ ok: false, error: "Casa já ocupada no tabuleiro." }, { status: 409 });
  }

  await upsertRankingUser(db, actorId, actorName, actorAvatar);

  const humanSymbol = match.current_turn;
  boardArr[cellIndex] = humanSymbol;
  let boardStr = boardArr.join("");

  await db.prepare(
    "INSERT INTO ttt_moves (match_id, player_id, cell_index, symbol) VALUES (?, ?, ?, ?)"
  ).bind(matchId, actorId, cellIndex, humanSymbol).run();

  let status = "in_progress";
  let winnerId = null;
  let nextTurn = humanSymbol === "X" ? "O" : "X";
  let aiMoveIndex = null;

  let outcome = checkWinner(boardStr);
  if (outcome.winner === "X") {
    status = "won_x";
    winnerId = match.player_x_id;
  } else if (outcome.winner === "O") {
    status = "won_o";
    winnerId = match.player_o_id;
  } else if (outcome.winner === "draw") {
    status = "draw";
  } else if (match.mode === "minimax") {
    const aiSymbol = humanSymbol === "X" ? "O" : "X";
    const aiPlayerId = aiSymbol === "O" ? match.player_o_id : match.player_x_id;
    const chosen = chooseBestMove(boardStr, aiSymbol);
    if (chosen >= 0 && boardStr[chosen] === "-") {
      aiMoveIndex = chosen;
      const afterAi = boardStr.split("");
      afterAi[chosen] = aiSymbol;
      boardStr = afterAi.join("");

      await db.prepare(
        "INSERT INTO ttt_moves (match_id, player_id, cell_index, symbol) VALUES (?, ?, ?, ?)"
      ).bind(matchId, aiPlayerId, chosen, aiSymbol).run();

      outcome = checkWinner(boardStr);
      if (outcome.winner === "X") {
        status = "won_x";
        winnerId = match.player_x_id;
      } else if (outcome.winner === "O") {
        status = "won_o";
        winnerId = match.player_o_id;
      } else if (outcome.winner === "draw") {
        status = "draw";
      } else {
        nextTurn = humanSymbol;
      }
    }
  }

  await db.prepare(
    `UPDATE ttt_matches
     SET board = ?, current_turn = ?, status = ?, winner_id = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`
  ).bind(boardStr, nextTurn, status, winnerId, matchId).run();

  if (status !== "in_progress") {
    await applyMatchOutcomeToRanking(db, match.player_x_id, match.player_o_id, status);
  }

  const updatedMatch = await db.prepare("SELECT * FROM ttt_matches WHERE id = ?").bind(matchId).first();
  return Response.json({
    ok: true,
    match: updatedMatch,
    aiMoveIndex,
  });
}
