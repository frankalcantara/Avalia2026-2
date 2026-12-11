/**
 * tests/game-rules.test.mjs — regras puras do jogo (sem D1, sem HTTP).
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  FLEET_SPEC,
  FLEET_TOTAL_CELLS,
  SHIP_SIZES,
  fleetHash,
  generateGameCode,
  isSunk,
  isValidGameCode,
  parseGameId,
  shipCells,
  validateFleet,
} from "../lib/game-rules.js";

/** Frota legal: 5 navios em linhas separadas, todos na horizontal. */
function validFleet() {
  return {
    ships: [
      { kind: "porta_avioes", row: 0, col: 0, orientation: "H" },
      { kind: "encouracado", row: 1, col: 0, orientation: "H" },
      { kind: "cruzador", row: 2, col: 0, orientation: "H" },
      { kind: "submarino", row: 3, col: 0, orientation: "H" },
      { kind: "destroyer", row: 4, col: 0, orientation: "H" },
    ],
  };
}

function clone(payload) {
  return JSON.parse(JSON.stringify(payload));
}

test("FLEET_SPEC define 5 navios e 17 células", () => {
  assert.equal(FLEET_SPEC.length, 5);
  assert.equal(FLEET_TOTAL_CELLS, 17);
  assert.deepEqual(
    Object.fromEntries(FLEET_SPEC.map((s) => [s.kind, s.size])),
    { porta_avioes: 5, encouracado: 4, cruzador: 3, submarino: 3, destroyer: 2 },
  );
});

test("frota válida é aceita e o servidor deriva o tamanho", () => {
  const result = validateFleet(validFleet());
  assert.equal(result.ok, true);
  assert.equal(result.ships.length, 5);

  const totalCells = result.ships.reduce((sum, ship) => sum + ship.cells.length, 0);
  assert.equal(totalCells, FLEET_TOTAL_CELLS);

  for (const ship of result.ships) {
    assert.equal(ship.size, SHIP_SIZES[ship.kind]);
  }

  // `size` enviado pelo cliente é ignorado (nem é lido).
  const withFakeSize = clone(validFleet());
  withFakeSize.ships[0].size = 99;
  const result2 = validateFleet(withFakeSize);
  assert.equal(result2.ok, true);
  assert.equal(result2.ships[0].size, 5);
});

test("shipCells calcula H e V corretamente", () => {
  assert.deepEqual(shipCells({ row: 0, col: 0, orientation: "H", size: 3 }), [
    [0, 0],
    [0, 1],
    [0, 2],
  ]);
  assert.deepEqual(shipCells({ row: 2, col: 4, orientation: "V", size: 2 }), [
    [2, 4],
    [3, 4],
  ]);
});

test("navio fora dos limites (horizontal) é rejeitado", () => {
  const fleet = clone(validFleet());
  fleet.ships[0] = { kind: "porta_avioes", row: 0, col: 6, orientation: "H" }; // 6..10
  const result = validateFleet(fleet);
  assert.equal(result.ok, false);
  assert.equal(result.code, "FLEET_OUT_OF_BOUNDS");
});

test("navio fora dos limites (vertical) é rejeitado", () => {
  const fleet = clone(validFleet());
  fleet.ships[1] = { kind: "encouracado", row: 7, col: 9, orientation: "V" }; // 7..10
  const result = validateFleet(fleet);
  assert.equal(result.ok, false);
  assert.equal(result.code, "FLEET_OUT_OF_BOUNDS");
});

test("sobreposição de navios é rejeitada", () => {
  const fleet = clone(validFleet());
  fleet.ships[4] = { kind: "destroyer", row: 0, col: 3, orientation: "H" }; // pisa no porta_avioes
  const result = validateFleet(fleet);
  assert.equal(result.ok, false);
  assert.equal(result.code, "FLEET_OVERLAP");
});

test("orientação inválida é rejeitada", () => {
  const fleet = clone(validFleet());
  fleet.ships[2].orientation = "X";
  const result = validateFleet(fleet);
  assert.equal(result.ok, false);
  assert.equal(result.code, "FLEET_BAD_ORIENTATION");

  const fleet2 = clone(validFleet());
  delete fleet2.ships[2].orientation;
  assert.equal(validateFleet(fleet2).code, "FLEET_BAD_ORIENTATION");
});

test("kind duplicado é rejeitado", () => {
  const fleet = clone(validFleet());
  fleet.ships[4] = { kind: "cruzador", row: 4, col: 0, orientation: "H" };
  const result = validateFleet(fleet);
  assert.equal(result.ok, false);
  assert.equal(result.code, "FLEET_DUPLICATE_KIND");
});

test("kind ausente ou desconhecido é rejeitado", () => {
  const fleet = clone(validFleet());
  delete fleet.ships[0].kind;
  assert.equal(validateFleet(fleet).code, "FLEET_BAD_KIND");

  const fleet2 = clone(validFleet());
  fleet2.ships[0].kind = "porta_avioes_gigante";
  assert.equal(validateFleet(fleet2).code, "FLEET_BAD_KIND");
});

test("frota incompleta é rejeitada", () => {
  const fleet = clone(validFleet());
  fleet.ships.pop();
  assert.equal(validateFleet(fleet).code, "FLEET_INCOMPLETE");

  assert.equal(validateFleet({}).code, "FLEET_INVALID_BODY");
  assert.equal(validateFleet(null).code, "FLEET_INVALID_BODY");
  assert.equal(validateFleet({ ships: "nope" }).code, "FLEET_INVALID_BODY");
});

test("coordenadas inválidas (string, float, 10, -1) são rejeitadas", () => {
  const cases = ["0", 1.5, 10, -1, null, true, [0], {}];
  for (const bad of cases) {
    const fleet = clone(validFleet());
    fleet.ships[0].row = bad;
    const result = validateFleet(fleet);
    assert.equal(result.ok, false, `deveria rejeitar row=${JSON.stringify(bad)}`);
    assert.equal(result.code, "INVALID_COORDINATES", `código errado para row=${JSON.stringify(bad)}`);
  }

  const fleetCol = clone(validFleet());
  fleetCol.ships[0].col = 10;
  assert.equal(validateFleet(fleetCol).code, "INVALID_COORDINATES");
});

test("isSunk só é verdadeiro quando todas as células foram atingidas", () => {
  assert.equal(isSunk([[0, 0], [0, 1]], 2), true);
  assert.equal(isSunk([[0, 0]], 2), false);
  assert.equal(isSunk([[0, 0], [0, 0], [0, 0]], 2), false, "célula repetida não conta duas vezes");
  assert.equal(isSunk([[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]], 5), true);
  assert.equal(isSunk([], 2), false);
});

test("fleetHash é estável e independente da ordem de envio", async () => {
  const a = validateFleet(validFleet()).ships;
  const reversed = clone(validFleet());
  reversed.ships.reverse();
  const b = validateFleet(reversed).ships;

  const hashA = await fleetHash(a);
  const hashB = await fleetHash(b);
  assert.equal(hashA, hashB);
  assert.match(hashA, /^[0-9a-f]{64}$/);

  const moved = clone(validFleet());
  moved.ships[0].col = 1;
  const hashC = await fleetHash(validateFleet(moved).ships);
  assert.notEqual(hashA, hashC);
});

test("generateGameCode produz 6 caracteres do alfabeto sem ambíguos", () => {
  for (let i = 0; i < 200; i += 1) {
    const code = generateGameCode();
    assert.match(code, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
    assert.ok(isValidGameCode(code));
  }
  assert.equal(isValidGameCode("abc234"), false, "minúsculas não são aceitas");
  assert.equal(isValidGameCode("ABC23"), false);
  assert.equal(isValidGameCode("ABC2345"), false);
});

test("parseGameId rejeita formatos ambíguos", () => {
  assert.equal(parseGameId("1"), 1);
  assert.equal(parseGameId("42"), 42);
  assert.equal(parseGameId(7), 7);
  assert.equal(parseGameId("0"), null);
  assert.equal(parseGameId("01"), null);
  assert.equal(parseGameId(" 1"), null);
  assert.equal(parseGameId("1e3"), null);
  assert.equal(parseGameId("abc"), null);
  assert.equal(parseGameId(undefined), null);
  assert.equal(parseGameId(-3), null);
});
