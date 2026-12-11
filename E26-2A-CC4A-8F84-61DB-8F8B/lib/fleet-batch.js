/**
 * lib/fleet-batch.js — construção do batch atômico de posicionamento de frota.
 *
 * Extraído de `functions/api/games/[id]/fleet.js` para ser testável sem HTTP:
 * a função só monta statements; nenhuma escrita acontece até `db.batch(...)`.
 *
 * ---------------------------------------------------------------------------
 * POR QUE CADA STATEMENT É CONDICIONADO AO ESTADO
 * ---------------------------------------------------------------------------
 * A rota lê `games.status` e depois monta o batch. Entre a leitura e o batch o
 * oponente pode ficar `ready` e a partida virar `playing`. Se os DELETE/INSERT
 * de `ships`/`ship_cells` não tivessem guarda de estado, o jogador reescreveria
 * a frota DEPOIS do início do combate — efetivamente movendo navios já
 * atingidos.
 *
 * Por isso todo statement carrega
 *     EXISTS (SELECT 1 FROM games WHERE id = ? AND status IN ('waiting','placing'))
 * e, quando a partida já virou `playing`, o batch inteiro grava 0 linhas.
 */

const STATE_GUARD = "EXISTS (SELECT 1 FROM games WHERE id = ? AND status IN ('waiting','placing'))";

/**
 * @param {any} db binding D1 (precisa de `.prepare(sql)`)
 * @param {object} params
 * @param {number} params.gameId
 * @param {string} params.me       user_id do dono da frota (da sessão)
 * @param {number} params.slot     slot do jogador na partida
 * @param {Array<{kind:string,size:number,row:number,col:number,orientation:string,cells:Array<[number,number]>}>} params.ships
 * @param {string} params.hash     fleet_hash calculado no servidor
 * @param {string} params.nowIso
 * @returns {Array<any>} statements prontos para `db.batch()`
 */
export function buildFleetBatch(db, params) {
  const { gameId, me, slot, ships, hash, nowIso } = params;
  const statements = [];

  // 1) Apaga células antigas (somente em waiting/placing).
  statements.push(
    db
      .prepare(
        `DELETE FROM ship_cells
          WHERE game_id = ? AND owner_id = ?
            AND ${STATE_GUARD}`,
      )
      .bind(gameId, me, gameId),
  );

  // 2) Apaga navios antigos (somente em waiting/placing).
  statements.push(
    db
      .prepare(
        `DELETE FROM ships
          WHERE game_id = ? AND owner_id = ?
            AND ${STATE_GUARD}`,
      )
      .bind(gameId, me, gameId),
  );

  // 3) Insere os navios (id determinístico), condicionado ao estado.
  for (const ship of ships) {
    const shipId = `${gameId}:${slot}:${ship.kind}`;
    statements.push(
      db
        .prepare(
          `INSERT INTO ships (id, game_id, owner_id, slot, kind, size, row, col, orientation, sunk, sunk_at)
           SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, NULL
            WHERE ${STATE_GUARD}`,
        )
        .bind(
          shipId,
          gameId,
          me,
          slot,
          ship.kind,
          ship.size,
          ship.row,
          ship.col,
          ship.orientation,
          gameId,
        ),
    );
  }

  // 4) Insere as células, condicionado ao estado.
  for (const ship of ships) {
    const shipId = `${gameId}:${slot}:${ship.kind}`;
    for (const [r, c] of ship.cells) {
      statements.push(
        db
          .prepare(
            `INSERT INTO ship_cells (game_id, owner_id, ship_id, row, col)
             SELECT ?, ?, ?, ?, ?
              WHERE ${STATE_GUARD}`,
          )
          .bind(gameId, me, shipId, r, c, gameId),
      );
    }
  }

  // 5) Marca o jogador como pronto, condicionado ao estado.
  statements.push(
    db
      .prepare(
        `UPDATE game_players
            SET ready = 1, fleet_hash = ?, ready_at = ?
          WHERE game_id = ? AND user_id = ?
            AND ${STATE_GUARD}`,
      )
      .bind(hash, nowIso, gameId, me, gameId),
  );

  // 6) Inicia o combate quando os dois jogadores estão prontos.
  statements.push(
    db
      .prepare(
        `UPDATE games
            SET status = 'playing',
                current_turn = host_id,
                turn_no = 0,
                started_at = COALESCE(started_at, ?),
                updated_at = ?
          WHERE id = ?
            AND status IN ('waiting','placing')
            AND (SELECT COUNT(*) FROM game_players WHERE game_id = ? AND ready = 1) = 2`,
      )
      .bind(nowIso, nowIso, gameId, gameId),
  );

  return statements;
}
