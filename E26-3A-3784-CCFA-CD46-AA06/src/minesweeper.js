// Núcleo puro do Campo Minado (sem dependência de DOM, Cloudflare ou Node).
// Roda no servidor (Cloudflare Pages Functions) e nos testes (node --test).
//
// Representação:
//   minasMapa : string de '0'/'1' com length = linhas*colunas ('1' = mina)
//   estado    : string de 'o' (oculta), 'a' (aberta), 'b' (bandeira), mesmo length
//   índice    : linha * colunas + coluna

export const LIMITES = Object.freeze({
  minLinhas: 5,
  maxLinhas: 30,
  minColunas: 5,
  maxColunas: 40,
  minMinas: 1,
});

export const PRESETS = Object.freeze({
  facil: Object.freeze({ linhas: 9, colunas: 9, minas: 10 }),
  medio: Object.freeze({ linhas: 16, colunas: 16, minas: 40 }),
  dificil: Object.freeze({ linhas: 16, colunas: 30, minas: 99 }),
});

/** Valida a configuração do tabuleiro (a regra vale no servidor, nunca só no cliente). */
export function validarConfig(entrada) {
  if (!entrada || typeof entrada !== "object") {
    return { ok: false, erro: "Configuração ausente." };
  }
  if (typeof entrada.dificuldade === "string") {
    // Object.hasOwn evita chaves herdadas como "__proto__" ou "constructor".
    if (!Object.hasOwn(PRESETS, entrada.dificuldade)) return { ok: false, erro: "Dificuldade desconhecida." };
    const p = PRESETS[entrada.dificuldade];
    return { ok: true, config: { ...p } };
  }
  const { linhas, colunas, minas } = entrada;
  for (const [nome, v] of [["linhas", linhas], ["colunas", colunas], ["minas", minas]]) {
    if (!Number.isInteger(v)) return { ok: false, erro: `O campo "${nome}" deve ser um número inteiro.` };
  }
  if (linhas < LIMITES.minLinhas || linhas > LIMITES.maxLinhas) {
    return { ok: false, erro: `Linhas deve estar entre ${LIMITES.minLinhas} e ${LIMITES.maxLinhas}.` };
  }
  if (colunas < LIMITES.minColunas || colunas > LIMITES.maxColunas) {
    return { ok: false, erro: `Colunas deve estar entre ${LIMITES.minColunas} e ${LIMITES.maxColunas}.` };
  }
  // Máximo = total - 9: sempre cabe uma zona 3x3 segura em volta do primeiro clique.
  const maxMinas = linhas * colunas - 9;
  if (minas < LIMITES.minMinas || minas > maxMinas) {
    return { ok: false, erro: `Minas deve estar entre ${LIMITES.minMinas} e ${maxMinas}.` };
  }
  return { ok: true, config: { linhas, colunas, minas } };
}

/** Chave textual da configuração, usada para agrupar os recordes globais. */
export function chaveConfig({ linhas, colunas, minas }) {
  return `${linhas}x${colunas}x${minas}`;
}

export function indiceDe(linha, coluna, colunas) {
  return linha * colunas + coluna;
}

export function posicaoDe(idx, colunas) {
  return { linha: Math.floor(idx / colunas), coluna: idx % colunas };
}

export function coordenadaValida(linha, coluna, linhas, colunas) {
  return Number.isInteger(linha) && Number.isInteger(coluna) &&
    linha >= 0 && linha < linhas && coluna >= 0 && coluna < colunas;
}

export function vizinhosDe(idx, linhas, colunas) {
  const { linha, coluna } = posicaoDe(idx, colunas);
  const lista = [];
  for (let dl = -1; dl <= 1; dl++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dl === 0 && dc === 0) continue;
      const l = linha + dl;
      const c = coluna + dc;
      if (l >= 0 && l < linhas && c >= 0 && c < colunas) lista.push(l * colunas + c);
    }
  }
  return lista;
}

/** Inteiro uniforme em [0, max) usando crypto (sem viés, por rejeição). */
export function inteiroAleatorio(max) {
  if (!Number.isInteger(max) || max <= 0) throw new RangeError("max inválido");
  const limite = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  let x;
  do {
    globalThis.crypto.getRandomValues(buf);
    x = buf[0];
  } while (x >= limite);
  return x % max;
}

/**
 * Sorteia as minas. O primeiro clique (e, se possível, seus vizinhos) é sempre seguro.
 * `aleatorio(max)` é injetável para testes determinísticos.
 */
export function gerarMinas(linhas, colunas, minas, seguroIdx, aleatorio = inteiroAleatorio) {
  const total = linhas * colunas;
  if (minas >= total) throw new RangeError("minas demais");
  const zona = new Set([seguroIdx, ...vizinhosDe(seguroIdx, linhas, colunas)]);
  let proibidos = zona;
  if (total - zona.size < minas) proibidos = new Set([seguroIdx]);
  const candidatos = [];
  for (let i = 0; i < total; i++) if (!proibidos.has(i)) candidatos.push(i);
  if (candidatos.length < minas) throw new RangeError("sem espaço para as minas");
  // Fisher-Yates parcial: só embaralha as primeiras `minas` posições.
  for (let i = 0; i < minas; i++) {
    const j = i + aleatorio(candidatos.length - i);
    [candidatos[i], candidatos[j]] = [candidatos[j], candidatos[i]];
  }
  const mapa = new Array(total).fill("0");
  for (let i = 0; i < minas; i++) mapa[candidatos[i]] = "1";
  return mapa.join("");
}

export function contarVizinhas(minasMapa, idx, linhas, colunas) {
  let n = 0;
  for (const v of vizinhosDe(idx, linhas, colunas)) if (minasMapa[v] === "1") n++;
  return n;
}

export function estadoInicial(linhas, colunas) {
  return "o".repeat(linhas * colunas);
}

function trocar(texto, idx, ch) {
  return texto.slice(0, idx) + ch + texto.slice(idx + 1);
}

/**
 * Abre uma célula. Se o valor for 0, abre em cascata toda a área vazia (busca em
 * largura iterativa — o servidor é a fonte da verdade).
 * Retorna { estado, abertas: [{idx, valor}], explodiu }.
 */
export function abrirCelula(estado, minasMapa, idx, linhas, colunas) {
  if (estado[idx] !== "o") return { estado, abertas: [], explodiu: false };
  if (minasMapa[idx] === "1") {
    return { estado: trocar(estado, idx, "a"), abertas: [], explodiu: true };
  }
  const arr = estado.split("");
  const abertas = [];
  const fila = [idx];
  arr[idx] = "a";
  while (fila.length) {
    const atual = fila.shift();
    const valor = contarVizinhas(minasMapa, atual, linhas, colunas);
    abertas.push({ idx: atual, valor });
    if (valor !== 0) continue;
    for (const v of vizinhosDe(atual, linhas, colunas)) {
      if (arr[v] === "o" && minasMapa[v] !== "1") {
        arr[v] = "a";
        fila.push(v);
      }
    }
  }
  return { estado: arr.join(""), abertas, explodiu: false };
}

/** Alterna bandeira em célula oculta. Células abertas não aceitam bandeira. */
export function alternarBandeira(estado, idx) {
  const atual = estado[idx];
  if (atual === "a") return { estado, bandeira: false, alterou: false };
  if (atual === "b") return { estado: trocar(estado, idx, "o"), bandeira: false, alterou: true };
  return { estado: trocar(estado, idx, "b"), bandeira: true, alterou: true };
}

export function contarBandeiras(estado) {
  let n = 0;
  for (const ch of estado) if (ch === "b") n++;
  return n;
}

/** Vitória = todas as células sem mina estão abertas. */
export function venceu(estado, minasMapa) {
  for (let i = 0; i < estado.length; i++) {
    if (minasMapa[i] === "0" && estado[i] !== "a") return false;
  }
  return true;
}

export function indicesDeMinas(minasMapa) {
  const lista = [];
  for (let i = 0; i < minasMapa.length; i++) if (minasMapa[i] === "1") lista.push(i);
  return lista;
}

/**
 * Visão pública do tabuleiro, sem revelar minas.
 * -1 = oculta · -2 = bandeira · 0..8 = aberta com N minas vizinhas.
 * `minasMapa` pode ser null (jogo ainda sem primeira jogada: nada está aberto).
 */
export function celulasPublicas(estado, minasMapa, linhas, colunas) {
  const saida = new Array(estado.length);
  for (let i = 0; i < estado.length; i++) {
    const ch = estado[i];
    if (ch === "o") saida[i] = -1;
    else if (ch === "b") saida[i] = -2;
    else saida[i] = minasMapa ? contarVizinhas(minasMapa, i, linhas, colunas) : 0;
  }
  return saida;
}
