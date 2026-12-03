import { test } from "node:test";
import assert from "node:assert/strict";
import {
  LIMITES, PRESETS, validarConfig, chaveConfig, gerarMinas, vizinhosDe, abrirCelula, alternarBandeira,
  venceu, estadoInicial, celulasPublicas, contarVizinhas, contarBandeiras, indiceDe, posicaoDe,
  coordenadaValida, inteiroAleatorio, indicesDeMinas,
} from "../src/minesweeper.js";

const cont = (m) => [...m].filter((c) => c === "1").length;

test("presets válidos", () => {
  assert.deepEqual(validarConfig({ dificuldade: "facil" }), { ok: true, config: { linhas: 9, colunas: 9, minas: 10 } });
  assert.deepEqual(validarConfig({ dificuldade: "medio" }).config, { linhas: 16, colunas: 16, minas: 40 });
  assert.deepEqual(validarConfig({ dificuldade: "dificil" }).config, { linhas: 16, colunas: 30, minas: 99 });
});

test("preset inválido / config ausente / tipos errados", () => {
  for (const e of [null, undefined, "x", 5, { dificuldade: "xyz" },
    { linhas: "9", colunas: 9, minas: 10 }, { linhas: 9.5, colunas: 9, minas: 10 }, { linhas: 9, colunas: 9 },
    { linhas: NaN, colunas: 9, minas: 1 }, { linhas: Infinity, colunas: 9, minas: 1 }, {}]) {
    assert.equal(validarConfig(e).ok, false, JSON.stringify(e));
  }
});

// BUG-1 (produção): PRESETS[chave] sem hasOwn aceita chaves herdadas de Object.prototype.
test("preset com nome herdado de Object.prototype é rejeitado (BUG-1)", () => {
  for (const d of ["__proto__", "toString", "constructor", "hasOwnProperty", "valueOf"]) {
    assert.equal(validarConfig({ dificuldade: d }).ok, false, `dificuldade=${d} deveria ser inválida`);
  }
});

test("limites de linhas, colunas e minas", () => {
  assert.equal(validarConfig({ linhas: 4, colunas: 9, minas: 5 }).ok, false);
  assert.equal(validarConfig({ linhas: 31, colunas: 9, minas: 5 }).ok, false);
  assert.equal(validarConfig({ linhas: 9, colunas: 4, minas: 5 }).ok, false);
  assert.equal(validarConfig({ linhas: 9, colunas: 41, minas: 5 }).ok, false);
  assert.equal(validarConfig({ linhas: 5, colunas: 5, minas: 0 }).ok, false);
  assert.equal(validarConfig({ linhas: 5, colunas: 5, minas: -1 }).ok, false);
  assert.equal(validarConfig({ linhas: 5, colunas: 5, minas: 1 }).ok, true);
  assert.equal(validarConfig({ linhas: 5, colunas: 5, minas: 16 }).ok, true);
  assert.equal(validarConfig({ linhas: 5, colunas: 5, minas: 17 }).ok, false);
  assert.equal(validarConfig({ linhas: 30, colunas: 40, minas: 1191 }).ok, true);
  assert.equal(validarConfig({ linhas: 30, colunas: 40, minas: 1192 }).ok, false);
  assert.equal(validarConfig({ linhas: 5, colunas: 5, minas: 1 }).ok, true);
});

test("chaveConfig e coordenadas", () => {
  assert.equal(chaveConfig({ linhas: 9, colunas: 9, minas: 10 }), "9x9x10");
  assert.equal(indiceDe(2, 3, 9), 21);
  assert.deepEqual(posicaoDe(21, 9), { linha: 2, coluna: 3 });
  assert.equal(coordenadaValida(0, 0, 9, 9), true);
  assert.equal(coordenadaValida(-1, 0, 9, 9), false);
  assert.equal(coordenadaValida(9, 0, 9, 9), false);
  assert.equal(coordenadaValida(0.5, 0, 9, 9), false);
  assert.equal(coordenadaValida("1", 0, 9, 9), false);
});

test("vizinhos: canto 3, borda 5, centro 8", () => {
  assert.equal(vizinhosDe(0, 9, 9).length, 3);
  assert.equal(vizinhosDe(1, 9, 9).length, 5);
  assert.equal(vizinhosDe(40, 9, 9).length, 8);
  assert.equal(vizinhosDe(80, 9, 9).length, 3);
});

test("nº de minas exato e 1º clique (e vizinhos) nunca é mina — 1000 sorteios", () => {
  for (let i = 0; i < 1000; i++) {
    const cfgs = [[9, 9, 10], [16, 16, 40], [16, 30, 99], [5, 5, 16]];
    const [l, c, m] = cfgs[i % cfgs.length];
    const clique = inteiroAleatorio(l * c);
    const mapa = gerarMinas(l, c, m, clique);
    assert.equal(mapa.length, l * c);
    assert.equal(cont(mapa), m);
    assert.equal(mapa[clique], "0");
    if (l * c - 9 >= m) for (const v of vizinhosDe(clique, l, c)) assert.equal(mapa[v], "0", "vizinho do 1º clique é mina");
  }
});

test("1º clique em todas as células, máximo de minas permitido: sempre seguro e zona 3x3 livre", () => {
  const l = 5, c = 5, m = 16;
  for (let idx = 0; idx < l * c; idx++) {
    const mapa = gerarMinas(l, c, m, idx);
    assert.equal(cont(mapa), m);
    assert.equal(mapa[idx], "0");
    for (const v of vizinhosDe(idx, l, c)) assert.equal(mapa[v], "0");
  }
});

test("gerarMinas lança com minas >= total", () => {
  assert.throws(() => gerarMinas(5, 5, 25, 0), RangeError);
});

test("distribuição razoável: todas as células elegíveis podem ter mina", () => {
  const vistos = new Set();
  for (let i = 0; i < 400; i++) { const m = gerarMinas(5, 5, 5, 12); [...m].forEach((ch, k) => ch === "1" && vistos.add(k)); }
  assert.equal(vistos.size, 25 - 9);
});

test("contarVizinhas e celulasPublicas", () => {
  // 5x5 com mina em 0 e 1
  const mapa = "11" + "0".repeat(23);
  assert.equal(contarVizinhas(mapa, 6, 5, 5), 2);
  assert.equal(contarVizinhas(mapa, 24, 5, 5), 0);
  let est = estadoInicial(5, 5);
  assert.equal(est.length, 25);
  const pub0 = celulasPublicas(est, null, 5, 5);
  assert.ok(pub0.every((v) => v === -1));
  est = est.slice(0, 6) + "a" + est.slice(7);
  est = est.slice(0, 7) + "b" + est.slice(8);
  const pub = celulasPublicas(est, mapa, 5, 5);
  assert.equal(pub[6], 2);
  assert.equal(pub[7], -2);
  assert.equal(pub[0], -1, "mina oculta não pode aparecer como número");
});

test("abrir mina explode", () => {
  const mapa = "1" + "0".repeat(24);
  const r = abrirCelula(estadoInicial(5, 5), mapa, 0, 5, 5);
  assert.equal(r.explodiu, true);
});

test("cascata abre exatamente a área vazia e suas bordas", () => {
  // 5x5, única mina no canto 24 → mina em (4,4)
  const mapa = "0".repeat(24) + "1";
  const r = abrirCelula(estadoInicial(5, 5), mapa, 0, 5, 5);
  assert.equal(r.explodiu, false);
  assert.equal(r.abertas.length, 24, "abre tudo menos a mina");
  assert.equal(r.estado[24], "o");
  assert.equal(new Set(r.abertas.map((a) => a.idx)).size, r.abertas.length, "sem duplicatas");
  assert.equal(r.abertas.find((a) => a.idx === 18).valor, 1);
  assert.equal(r.abertas.find((a) => a.idx === 0).valor, 0);
});

test("cascata para na borda numerada e não passa por mina; não abre bandeiras", () => {
  // coluna 2 inteira com minas em 5x5: cascata de (0,0) abre só colunas 0 e 1
  let mapa = "";
  for (let l = 0; l < 5; l++) for (let c = 0; c < 5; c++) mapa += c === 2 ? "1" : "0";
  let est = estadoInicial(5, 5);
  est = est.slice(0, 5) + "b" + est.slice(6); // bandeira em (1,0)
  const r = abrirCelula(est, mapa, 0, 5, 5);
  // (0,0) tem vizinhas minas? col 2 não é vizinha de col 0 -> valor 0, cascata
  assert.equal(r.estado[5], "b", "bandeira preservada");
  for (let l = 0; l < 5; l++) for (let c = 3; c < 5; c++) assert.equal(r.estado[l * 5 + c], "o");
  for (let l = 0; l < 5; l++) assert.equal(r.estado[l * 5 + 2], "o");
  const abertas = r.abertas.map((a) => a.idx);
  assert.ok(!abertas.includes(5));
  assert.ok(abertas.includes(6) && abertas.includes(1));
});

test("bandeira bloqueia abertura; abrir célula já aberta não muda", () => {
  const mapa = "0".repeat(24) + "1";
  let est = estadoInicial(5, 5);
  const f = alternarBandeira(est, 0);
  assert.equal(f.bandeira, true); est = f.estado;
  const r = abrirCelula(est, mapa, 0, 5, 5);
  assert.equal(r.estado, est);
  assert.deepEqual(r.abertas, []);
  assert.equal(r.explodiu, false);
  // mina com bandeira não explode
  const r2 = abrirCelula(alternarBandeira(estadoInicial(5, 5), 24).estado, mapa, 24, 5, 5);
  assert.equal(r2.explodiu, false);
  // aberta
  const aberto = abrirCelula(estadoInicial(5, 5), mapa, 0, 5, 5).estado;
  const r3 = abrirCelula(aberto, mapa, 0, 5, 5);
  assert.deepEqual(r3.abertas, []);
});

test("alternar bandeira: liga, desliga, não vale em aberta", () => {
  let e = estadoInicial(5, 5);
  const a = alternarBandeira(e, 3); assert.deepEqual([a.bandeira, a.alterou], [true, true]);
  const b = alternarBandeira(a.estado, 3); assert.deepEqual([b.bandeira, b.alterou], [false, true]);
  assert.equal(b.estado, e);
  const ab = e.slice(0, 3) + "a" + e.slice(4);
  const c = alternarBandeira(ab, 3); assert.deepEqual([c.bandeira, c.alterou], [false, false]);
  assert.equal(contarBandeiras(a.estado), 1);
});

test("vitória só com todas as seguras abertas", () => {
  const mapa = "1" + "0".repeat(24);
  let est = "o" + "a".repeat(24);
  assert.equal(venceu(est, mapa), true);
  est = "o" + "a".repeat(23) + "o";
  assert.equal(venceu(est, mapa), false);
  est = "o" + "a".repeat(23) + "b";
  assert.equal(venceu(est, mapa), false, "bandeira em célula segura não conta");
  assert.equal(venceu(estadoInicial(5, 5), mapa), false);
  assert.deepEqual(indicesDeMinas(mapa), [0]);
});

test("jogo completo simulado termina em vitória", () => {
  const mapa = gerarMinas(9, 9, 10, 40);
  let est = estadoInicial(9, 9);
  for (let i = 0; i < 81; i++) {
    if (mapa[i] === "0") est = abrirCelula(est, mapa, i, 9, 9).estado;
  }
  assert.equal(venceu(est, mapa), true);
});

test("inteiroAleatorio valida e respeita faixa", () => {
  assert.throws(() => inteiroAleatorio(0));
  assert.throws(() => inteiroAleatorio(1.5));
  for (let i = 0; i < 500; i++) { const x = inteiroAleatorio(7); assert.ok(x >= 0 && x < 7); }
});

test("constantes congeladas", () => {
  assert.ok(Object.isFrozen(PRESETS)); assert.ok(Object.isFrozen(LIMITES));
});
