/**
 * lib/game-rules.js — regras puras do Batalha Naval Tático.
 *
 * Sem D1, sem HTTP, sem I/O: 100% testável com `node --test`.
 *
 * Frota (5 navios, 17 células):
 *   porta_avioes = 5, encouracado = 4, cruzador = 3, submarino = 3, destroyer = 2
 *
 * Tabuleiro 10x10. `row`/`col` inteiros 0..9.
 * Orientação 'H' cresce em `col`; 'V' cresce em `row`.
 */

export const BOARD_SIZE = 10;

export const FLEET_SPEC = Object.freeze([
  Object.freeze({ kind: "porta_avioes", size: 5 }),
  Object.freeze({ kind: "encouracado", size: 4 }),
  Object.freeze({ kind: "cruzador", size: 3 }),
  Object.freeze({ kind: "submarino", size: 3 }),
  Object.freeze({ kind: "destroyer", size: 2 }),
]);

export const FLEET_TOTAL_CELLS = FLEET_SPEC.reduce((sum, ship) => sum + ship.size, 0);

/** Tamanho oficial de cada tipo de navio (o cliente NUNCA envia `size`). */
export const SHIP_SIZES = Object.freeze(
  Object.fromEntries(FLEET_SPEC.map((ship) => [ship.kind, ship.size])),
);

/** Alfabeto de código de partida: 32 símbolos, sem ambíguos (I, O, 0, 1). */
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/**
 * Células ocupadas por um navio, ou `null` se sair do tabuleiro.
 * @param {{row: number, col: number, orientation: 'H'|'V', size: number}} ship
 * @returns {Array<[number, number]>|null}
 */
export function shipCells({ row, col, orientation, size }) {
  if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
  if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) return null;
  if (!Number.isInteger(size) || size < 1) return null;
  if (orientation !== "H" && orientation !== "V") return null;

  const cells = [];
  for (let i = 0; i < size; i += 1) {
    const r = orientation === "V" ? row + i : row;
    const c = orientation === "H" ? col + i : col;
    if (r >= BOARD_SIZE || c >= BOARD_SIZE) return null;
    cells.push([r, c]);
  }
  return cells;
}

/**
 * Valida a frota enviada pelo cliente.
 * O cliente envia somente `kind`, `row`, `col` e `orientation`.
 *
 * @param {unknown} payload
 * @returns {{ok: true, ships: Array<{kind:string,size:number,row:number,col:number,orientation:'H'|'V',cells:Array<[number,number]>}>}
 *          | {ok: false, code: string}}
 */
export function validateFleet(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { ok: false, code: "FLEET_INVALID_BODY" };
  }

  const list = payload.ships;
  if (!Array.isArray(list)) return { ok: false, code: "FLEET_INVALID_BODY" };
  if (list.length !== FLEET_SPEC.length) return { ok: false, code: "FLEET_INCOMPLETE" };

  const seenKinds = new Set();
  const occupied = new Set();
  const placed = [];

  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, code: "FLEET_INVALID_BODY" };
    }

    const kind = item.kind;
    if (typeof kind !== "string" || !Object.prototype.hasOwnProperty.call(SHIP_SIZES, kind)) {
      return { ok: false, code: "FLEET_BAD_KIND" };
    }
    if (seenKinds.has(kind)) return { ok: false, code: "FLEET_DUPLICATE_KIND" };
    seenKinds.add(kind);

    const orientation = item.orientation;
    if (orientation !== "H" && orientation !== "V") {
      return { ok: false, code: "FLEET_BAD_ORIENTATION" };
    }

    const { row, col } = item;
    if (!Number.isInteger(row) || !Number.isInteger(col)) {
      return { ok: false, code: "INVALID_COORDINATES" };
    }
    if (row < 0 || row >= BOARD_SIZE || col < 0 || col >= BOARD_SIZE) {
      return { ok: false, code: "INVALID_COORDINATES" };
    }

    const size = SHIP_SIZES[kind];
    const cells = shipCells({ row, col, orientation, size });
    if (!cells) return { ok: false, code: "FLEET_OUT_OF_BOUNDS" };

    for (const [r, c] of cells) {
      const key = `${r}:${c}`;
      if (occupied.has(key)) return { ok: false, code: "FLEET_OVERLAP" };
      occupied.add(key);
    }

    placed.push({ kind, size, row, col, orientation, cells });
  }

  if (seenKinds.size !== FLEET_SPEC.length) return { ok: false, code: "FLEET_INCOMPLETE" };

  return { ok: true, ships: placed };
}

/**
 * Hash estável da frota — usado só para idempotência de reenvio.
 * Ordena canonicamente para que a ordem de envio não importe.
 * @returns {Promise<string>} sha256 hex
 */
export async function fleetHash(ships) {
  const canonical = ships
    .map((ship) => `${ship.kind}:${ship.row}:${ship.col}:${ship.orientation}:${ship.size}`)
    .sort()
    .join("|");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) hex += bytes[i].toString(16).padStart(2, "0");
  return hex;
}

function cellKey(cell) {
  if (Array.isArray(cell)) return `${cell[0]}:${cell[1]}`;
  if (cell && typeof cell === "object") return `${cell.row}:${cell.col}`;
  return String(cell);
}

/**
 * Um navio está afundado quando todas as suas células já foram atingidas.
 * @param {Array<[number,number]|{row:number,col:number}>} hitCells
 * @param {number} size
 */
export function isSunk(hitCells, size) {
  if (!Array.isArray(hitCells) || !Number.isInteger(size) || size <= 0) return false;
  const unique = new Set(hitCells.map(cellKey));
  return unique.size >= size;
}

/** Código de partida de 6 caracteres (32 símbolos -> sem viés de módulo). */
export function generateGameCode(length = 6) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let code = "";
  for (let i = 0; i < length; i += 1) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return code;
}

/** Valida o formato do código de partida. */
export function isValidGameCode(code) {
  return typeof code === "string" && /^[A-Z0-9]{6}$/.test(code);
}

/**
 * Interpreta o `id` de rota. Devolve `null` quando não é um inteiro positivo
 * canônico (sem aceitar "1e3", "01", " 1").
 */
export function parseGameId(raw) {
  if (typeof raw === "number" && Number.isInteger(raw) && raw > 0) return raw;
  if (typeof raw !== "string") return null;
  if (!/^[1-9][0-9]{0,14}$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

/** Rótulo humano do resultado do disparo (única coisa exposta ao cliente). */
export const SHOT_DISPLAY = Object.freeze({
  agua: "Água",
  acerto: "Acerto",
  afundado: "Navio afundado",
});
