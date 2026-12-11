"use strict";
/* Frontend vanilla. Regra de ouro: texto do usuario SEMPRE com textContent, nunca innerHTML. */

const $ = (sel) => document.querySelector(sel);

const LISTAS = {
  experiencias: { rotulo: "Experiencia", campos: [["empresa", "Empresa"], ["cargo", "Cargo"], ["inicio", "Inicio"], ["fim", "Fim"], ["descricao", "Descrição", "area"]] },
  formacoes:    { rotulo: "Formacao", campos: [["instituicao", "Instituicao"], ["curso", "Curso"], ["inicio", "Inicio"], ["fim", "Fim"]] },
  projetos:     { rotulo: "Projeto", campos: [["nome", "Nome"], ["descricao", "Descricao", "area"], ["url", "URL (https://...)"]] },
  habilidades:  { rotulo: "Habilidade", campos: [["nome", "Nome"], ["nivel", "Nivel"]] },
  links:        { rotulo: "Link", campos: [["rotulo", "Rotulo"], ["url", "URL (https://...)"]] },
};

const estado = { usuario: null, publico: false };

function mostrarAviso(texto, tipo = "") {
  const el = $("#aviso");
  el.textContent = texto;
  el.className = tipo;
}

function el(tag, texto, classe) {
  const e = document.createElement(tag);
  if (texto) e.textContent = texto;
  if (classe) e.className = classe;
  return e;
}

function linkSeguro(url, texto) {
  try {
    const u = new URL(url);
    if (u.protocol === "http:" || u.protocol === "https:") {
      const a = el("a", texto || url);
      a.href = u.href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      return a;
    }
  } catch { /* URL invalida */ }
  return el("span", texto || url);
}

function adicionarItem(lista, valores = {}) {
  const def = LISTAS[lista];
  const caixa = el("div", "", "item");
  caixa.dataset.lista = lista;
  for (const [nome, rotulo, tipo] of def.campos) {
    const label = el("label", rotulo + " ");
    const campo = tipo === "area" ? document.createElement("textarea") : document.createElement("input");
    if (tipo === "area") campo.rows = 3;
    campo.dataset.campo = nome;
    campo.value = valores[nome] || "";
    label.appendChild(campo);
    caixa.appendChild(label);
  }
  const rem = el("button", "Remover", "botao secundario");
  rem.type = "button";
  rem.addEventListener("click", () => { caixa.remove(); renderizar(); });
  caixa.appendChild(rem);
  $("#lista-" + lista).appendChild(caixa);
}

function coletarDados() {
  const f = $("#form");
  const dados = {
    nome_completo: f.nome_completo.value,
    titulo: f.titulo.value,
    email: f.email.value,
    localizacao: f.localizacao.value,
    resumo: f.resumo.value,
    tema: f.tema.value,
  };
  for (const lista of Object.keys(LISTAS)) {
    dados[lista] = [...document.querySelectorAll(`#lista-${lista} .item`)].map((item) => {
      const obj = {};
      item.querySelectorAll("[data-campo]").forEach((c) => { obj[c.dataset.campo] = c.value; });
      return obj;
    });
  }
  return dados;
}

function preencherFormulario(resp) {
  const f = $("#form");
  const c = resp.curriculo || {};
  for (const k of ["nome_completo", "titulo", "email", "localizacao", "resumo"]) f[k].value = c[k] || "";
  f.tema.value = c.tema || "classico";
  for (const lista of Object.keys(LISTAS)) {
    $("#lista-" + lista).replaceChildren();
    (resp[lista] || []).forEach((v) => adicionarItem(lista, v));
  }
}

function secao(titulo, filhos) {
  const s = el("section");
  s.appendChild(el("h3", titulo));
  filhos.forEach((x) => s.appendChild(x));
  return s;
}

function desenharCurriculo(dados) {
  const c = dados.curriculo || dados;
  const tema = ["classico", "moderno", "minimalista"].includes(c.tema) ? c.tema : "classico";
  const raiz = $("#preview");
  raiz.className = "tema-" + tema;
  raiz.replaceChildren();

  const cabecalho = el("header");
  cabecalho.appendChild(el("h2", c.nome_completo || "Seu nome"));
  if (c.titulo) cabecalho.appendChild(el("p", c.titulo, "sub"));
  const contato = [c.email, c.localizacao].filter(Boolean).join(" · ");
  if (contato) cabecalho.appendChild(el("p", contato, "sub"));
  if (c.resumo) cabecalho.appendChild(el("p", c.resumo));

  const principal = [];
  if ((dados.experiencias || []).length) {
    principal.push(secao("Experiencia", dados.experiencias.map((x) => {
      const b = el("div", "", "bloco");
      b.appendChild(el("strong", `${x.cargo} — ${x.empresa}`));
      b.appendChild(el("p", [x.inicio, x.fim].filter(Boolean).join(" – "), "sub"));
      if (x.descricao) b.appendChild(el("p", x.descricao));
      return b;
    })));
  }
  if ((dados.formacoes || []).length) {
    principal.push(secao("Formacao", dados.formacoes.map((x) => {
      const b = el("div", "", "bloco");
      b.appendChild(el("strong", `${x.curso} — ${x.instituicao}`));
      b.appendChild(el("p", [x.inicio, x.fim].filter(Boolean).join(" – "), "sub"));
      return b;
    })));
  }
  if ((dados.projetos || []).length) {
    principal.push(secao("Projetos", dados.projetos.map((x) => {
      const b = el("div", "", "bloco");
      b.appendChild(el("strong", x.nome));
      if (x.descricao) b.appendChild(el("p", x.descricao));
      if (x.url) { const p = el("p"); p.appendChild(linkSeguro(x.url)); b.appendChild(p); }
      return b;
    })));
  }

  const lateral = [];
  if ((dados.habilidades || []).length) {
    const ul = el("ul");
    dados.habilidades.forEach((x) => ul.appendChild(el("li", x.nivel ? `${x.nome} (${x.nivel})` : x.nome)));
    lateral.push(secao("Habilidades", [ul]));
  }
  if ((dados.links || []).length) {
    const ul = el("ul");
    dados.links.forEach((x) => { const li = el("li"); li.appendChild(linkSeguro(x.url, x.rotulo)); ul.appendChild(li); });
    lateral.push(secao("Links", [ul]));
  }

  if (tema === "moderno") {
    const col = el("aside", "", "coluna-lateral");
    col.appendChild(cabecalho);
    lateral.forEach((s) => col.appendChild(s));
    const corpo = el("div");
    principal.forEach((s) => corpo.appendChild(s));
    raiz.append(col, corpo);
  } else {
    raiz.appendChild(cabecalho);
    principal.forEach((s) => raiz.appendChild(s));
    lateral.forEach((s) => raiz.appendChild(s));
  }
}

function renderizar() {
  desenharCurriculo(coletarDados());
}

async function api(caminho, opcoes) {
  const r = await fetch(caminho, { credentials: "same-origin", ...opcoes });
  let corpo = null;
  try { corpo = await r.json(); } catch { /* sem corpo JSON */ }
  return { status: r.status, ok: r.ok, corpo };
}

async function salvar(ev) {
  ev.preventDefault();
  mostrarAviso("Salvando alteracoes...");
  const r = await api("/api/curriculo", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(coletarDados()),
  });
  if (r.ok) return mostrarAviso("Alteracoes salvas.", "ok");
  const det = r.corpo && r.corpo.detalhes ? " " + r.corpo.detalhes.join(" | ") : "";
  mostrarAviso(((r.corpo && r.corpo.error) || "Erro ao salvar.") + det, "erro");
}

async function sair() {
  await api("/api/auth/logout", { method: "POST" });
  location.href = "/";
}

function mostrarUsuario(u) {
  $("#btnLogin").hidden = true;
  $("#usuario").hidden = false;
  $("#nomeUsuario").textContent = u.username;
  if (typeof u.avatar === "string" && u.avatar.startsWith("https://cdn.discordapp.com/")) $("#avatar").src = u.avatar;
}

async function iniciarPublico(id) {
  const r = await api("/api/curriculo?user=" + encodeURIComponent(id));
  if (!r.ok) return mostrarAviso((r.corpo && r.corpo.error) || "Curriculo nao encontrado.", "erro");
  desenharCurriculo(r.corpo);
}

async function iniciarEditor() {
  const me = await api("/api/me");
  if (!me.ok || !me.corpo.authenticated) {
    mostrarAviso("Entre com sua conta do Discord e crie seu curriculo.");
    $("#preview").hidden = true;
    return;
  }
  estado.usuario = me.corpo.user;
  mostrarUsuario(estado.usuario);
  $("#layout").classList.add("com-editor");
  $("#editor").hidden = false;
  const link = $("#linkPublico");
  link.href = "/?user=" + encodeURIComponent(estado.usuario.userId);
  link.hidden = false;

  const r = await api("/api/curriculo");
  if (r.ok) preencherFormulario(r.corpo);
  renderizar();
}

function iniciar() {
  const params = new URLSearchParams(location.search);
  const alvo = params.get("user");
  if (params.get("auth_error")) mostrarAviso("Falha no login: " + params.get("auth_error"), "erro");

  $("#btnSair").addEventListener("click", sair);
  $("#btnImprimir").addEventListener("click", () => window.print());
  $("#form").addEventListener("submit", salvar);
  $("#form").addEventListener("input", renderizar);
  document.querySelectorAll("[data-add]").forEach((b) =>
    b.addEventListener("click", () => { adicionarItem(b.dataset.add); renderizar(); }));

  if (alvo !== null) iniciarPublico(alvo);   // rota publica /?user=id
  else iniciarEditor();
}

iniciar();