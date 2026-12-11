/**
 * lib/shot-batch.js — construção do batch atômico de um disparo.
 *
 * Extraído de `functions/api/games/[id]/shots.js` para ser testável sem HTTP.
 * A função é "pura" no sentido de que só monta statements: nenhuma escrita
 * acontece até o chamador executar `db.batch(...)`.
 *
 * ---------------------------------------------------------------------------
 * POR QUE A GUARDA É `row`/`col` (e não só `turn_no`)
 * ---------------------------------------------------------------------------
 * Dois requests concorrentes do MESMO jogador podem ler o mesmo `turn_no`.
 * O vencedor grava o tiro e avança o turno; o perdedor grava 0 linhas no
 * INSERT e devolve 409.
 *
 * Se as statements seguintes se limitassem a
 *     EXISTS (SELECT 1 FROM shots WHERE game_id=? AND shooter_id=? AND turn_no=?)
 * essa condição seria satisfeita pelo tiro do VENCEDOR (mesmo jogador, mesmo
 * turn_no). O perdedor então marcaria um navio como afundado e poderia
 * encerrar a partida com base em um tiro que nunca existiu.
 *
 * Por isso TODA guarda amarra o tiro exato: `game_id + shooter_id + turn_no +
 * row + col`. Sem esse tiro, nada é alterado.
 */

/**
 * @param {any} db            binding D1 (precisa de `.prepare(sql)`)
 * @param {object} params
 * @param {number} params.gameId
 * @param {string} params.me        user_id do atirador (da sessão)
 * @param {string} params.targetId  user_id do alvo
 * @param {number} params.row       0..9
 * @param {number} params.col       0..9
 * @param {number} params.turnNo    turn_no lido ANTES do batch
 * @param {"agua"|"acerto"|"afundado"} params.result
 * @param {string|null} params.shipId
 * @param {boolean} params.sunkNow
 * @param {string} params.nowIso
 * @returns {Array<any>} statements prontos para `db.batch()`
 */
export function buildShotBatch(db, params) {
  const { gameId, me, targetId, row, col, turnNo, result, shipId, sunkNow, nowIso } = params;

  // Tiro exato que este request deveria ter gravado.
  const EXACT_SHOT = `EXISTS (
      SELECT 1 FROM shots
       WHERE game_id = ? AND shooter_id = ? AND turn_no = ? AND row = ? AND col = ?
    )`;

  const statements = [];

  // 1) INSERT do tiro, condicionado ao claim de turno.
  statements.push(
    db
      .prepare(
        `INSERT INTO shots (game_id, shooter_id, target_id, row, col, result, ship_id, turn_no, created_at)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?
          WHERE EXISTS (
            SELECT 1 FROM games
             WHERE id = ? AND status = 'playing' AND current_turn = ? AND turn_no = ?
          )`,
      )
      .bind(gameId, me, targetId, row, col, result, shipId, turnNo, nowIso, gameId, me, turnNo),
  );

  // 2) Avanço do turno — exige o tiro exato deste request.
  statements.push(
    db
      .prepare(
        `UPDATE games
            SET turn_no = turn_no + 1,
                current_turn = (SELECT user_id FROM game_players WHERE game_id = ? AND user_id <> ? LIMIT 1),
                updated_at = ?
          WHERE id = ?
            AND status = 'playing'
            AND current_turn = ?
            AND turn_no = ?
            AND ${EXACT_SHOT}`,
      )
      .bind(gameId, me, nowIso, gameId, me, turnNo, gameId, me, turnNo, row, col),
  );

  // 3) Marca o navio como afundado — exige o tiro exato deste request.
  if (sunkNow && shipId) {
    statements.push(
      db
        .prepare(
          `UPDATE ships
              SET sunk = 1, sunk_at = ?
            WHERE id = ? AND game_id = ? AND owner_id = ? AND sunk = 0
              AND ${EXACT_SHOT}`,
        )
        .bind(nowIso, shipId, gameId, targetId, gameId, me, turnNo, row, col),
    );
  }

  // 4) Fim de partida — exige o tiro exato deste request.
  statements.push(
    db
      .prepare(
        `UPDATE games
            SET status = 'finished',
                winner_id = ?,
                finish_reason = 'fleet_destroyed',
                current_turn = NULL,
                finished_at = ?,
                updated_at = ?
          WHERE id = ?
            AND status = 'playing'
            AND ${EXACT_SHOT}
            AND NOT EXISTS (SELECT 1 FROM ships WHERE game_id = ? AND owner_id = ? AND sunk = 0)`,
      )
      .bind(me, nowIso, nowIso, gameId, gameId, me, turnNo, row, col, gameId, targetId),
  );

  return statements;
}
