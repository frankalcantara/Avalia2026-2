// Helpers de DOM seguros: tudo é criado com createElement/createElementNS e textContent.
// Nenhum dado vira marcação HTML: só nós e texto.

import {
  ROTULO_TIPO,
  ROTULO_CATEGORIA,
  ROTULO_STATUS_ITEM,
  ROTULO_STATUS_CLAIM,
} from "./rotulos.js";

const NS_SVG = "http://www.w3.org/2000/svg";

/**
 * el("button", { classe: "btn", texto: "Oi", type: "button", onclick: fn }, [filhos])
 * Chaves especiais: classe, texto, onXxx (addEventListener). Booleano true vira atributo vazio.
 */
export function el(tag, atributos = {}, filhos = []) {
  const no = document.createElement(tag);
  for (const [chave, valor] of Object.entries(atributos)) {
    if (valor === null || valor === undefined || valor === false) continue;
    if (chave === "classe") no.className = valor;
    else if (chave === "texto") no.textContent = valor;
    else if (chave.startsWith("on") && typeof valor === "function") no.addEventListener(chave.slice(2), valor);
    else no.setAttribute(chave, valor === true ? "" : String(valor));
  }
  anexar(no, filhos);
  return no;
}

/** Anexa filhos (Node, texto ou listas); ignora null/undefined/false. */
export function anexar(pai, filhos) {
  const lista = Array.isArray(filhos) ? filhos : [filhos];
  for (const filho of lista) {
    if (filho === null || filho === undefined || filho === false) continue;
    if (Array.isArray(filho)) anexar(pai, filho);
    else pai.append(filho instanceof Node ? filho : document.createTextNode(String(filho)));
  }
}

// Ícones simples em SVG (traços de 24x24), montados com createElementNS.
const ICONES = {
  eletronicos: ["M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z", "M11 18h2"],
  documentos: ["M6 2h8l5 5v15H6z", "M14 2v5h5", "M9 13h6", "M9 17h6"],
  garrafas: ["M10 2h4v4l1.5 3v11a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2V9L10 6z", "M8.5 13h7"],
  vestuario: ["M8 3 3 7l3 3 2-1v12h8V9l2 1 3-3-5-4a4 4 0 0 1-8 0z"],
  pin: ["M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z", "M12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"],
  calendario: ["M4 5h16v16H4z", "M4 10h16", "M8 3v4", "M16 3v4"],
  usuario: ["M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z", "M4 21a8 8 0 0 1 16 0"],
  mensagem: ["M4 5h16v11H9l-5 4z"],
  busca: ["M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z", "M20 20l-4-4"],
};

export function icone(nome, classe = "icone") {
  const svg = document.createElementNS(NS_SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("class", classe);
  for (const d of ICONES[nome] ?? []) {
    const caminho = document.createElementNS(NS_SVG, "path");
    caminho.setAttribute("d", d);
    svg.append(caminho);
  }
  return svg;
}

/** Avatar do Discord; só aceita URLs do CDN do Discord, senão mostra a inicial do nome. */
export function avatar(usuario, classe = "avatar") {
  const url = usuario && usuario.avatar_url;
  if (typeof url === "string" && url.startsWith("https://cdn.discordapp.com/")) {
    return el("img", {
      classe,
      src: url,
      alt: "",
      width: 64,
      height: 64,
      loading: "lazy",
      decoding: "async",
      referrerpolicy: "no-referrer",
    });
  }
  const nome = (usuario && usuario.nome) || "?";
  const inicial = ([...nome.trim()][0] || "?").toUpperCase();
  return el("span", { classe: `${classe} avatar-inicial`, "aria-hidden": "true", texto: inicial });
}

export function seloTipo(tipo) {
  return el("span", { classe: `selo selo-${tipo}`, texto: ROTULO_TIPO[tipo] ?? tipo });
}

export function seloStatusItem(status) {
  return el("span", { classe: `status status-${status}`, texto: ROTULO_STATUS_ITEM[status] ?? status });
}

export function seloStatusClaim(status) {
  return el("span", { classe: `status status-claim-${status}`, texto: ROTULO_STATUS_CLAIM[status] ?? status });
}

export function chipCategoria(categoria) {
  return el("span", { classe: "chip-categoria" }, [
    icone(categoria),
    ROTULO_CATEGORIA[categoria] ?? categoria,
  ]);
}

/** Texto de contato do Discord: "@usuario" (sem duplicar o @). */
export function contatoDiscord(username) {
  const t = String(username ?? "").trim();
  return t.startsWith("@") ? t : `@${t}`;
}

/** Bloco de carregamento acessível. */
export function carregando(texto = "Carregando…") {
  return el("div", { classe: "estado estado-carregando", role: "status" }, [
    el("span", { classe: "spinner", "aria-hidden": "true" }),
    el("span", { texto }),
  ]);
}

/** Bloco de estado vazio ou de erro, com ação opcional. */
export function blocoEstado({ titulo, texto, tipo = "vazio", acao }) {
  return el("div", { classe: `estado estado-${tipo}`, role: tipo === "erro" ? "alert" : null }, [
    el("strong", { classe: "estado-titulo", texto: titulo }),
    texto ? el("p", { texto }) : null,
    acao
      ? el("button", { type: "button", classe: "btn btn-secundario", texto: acao.rotulo, onclick: acao.aoClicar })
      : null,
  ]);
}

/**
 * Mostra um aviso (ok, info ou erro) dentro de uma região aria-live.
 * substituir=true troca o conteúdo da região; senão empilha (no máximo 3).
 */
export function avisar(regiao, tipo, texto, { substituir = false } = {}) {
  const aviso = el("div", { classe: `aviso aviso-${tipo}`, role: tipo === "erro" ? "alert" : "status" }, [
    el("span", { classe: "aviso-texto", texto }),
    el("button", {
      type: "button",
      classe: "aviso-fechar",
      "aria-label": "Dispensar aviso",
      texto: "×",
      onclick: () => aviso.remove(),
    }),
  ]);
  if (substituir) regiao.replaceChildren(aviso);
  else {
    regiao.append(aviso);
    while (regiao.children.length > 3) regiao.firstElementChild.remove();
  }
  if (tipo !== "erro") setTimeout(() => aviso.remove(), 8000);
  return aviso;
}

/** Executa fn com o botão desabilitado e marcado como ocupado. */
export async function comOcupado(botao, fn) {
  botao.disabled = true;
  botao.setAttribute("aria-busy", "true");
  try {
    return await fn();
  } finally {
    botao.disabled = false;
    botao.removeAttribute("aria-busy");
  }
}

export function debounce(fn, ms) {
  let id = 0;
  return (...args) => {
    clearTimeout(id);
    id = setTimeout(() => fn(...args), ms);
  };
}
