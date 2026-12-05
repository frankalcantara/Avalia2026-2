// Aplicação da Vitrine de Achados e Perdidos do Campus (JavaScript puro, módulos ES).
// DOM sempre montado com createElement/textContent/replaceChildren, nunca por interpolação de HTML.

import { api } from "./api.js";
import {
  filtrar,
  contarFacetas,
  temFiltrosAtivos,
  filtrosDaQuery,
  filtrosParaQuery,
  FILTROS_PADRAO,
} from "./filtros.js";
import { validarItem, validarMensagem, hojeISO, LIMITES } from "./validacao.js";
import {
  ROTULO_FILTRO_STATUS,
  ROTULO_STATUS_ITEM,
  formatarData,
  formatarDataHora,
} from "./rotulos.js";
import {
  el,
  icone,
  avatar,
  seloTipo,
  seloStatusItem,
  seloStatusClaim,
  chipCategoria,
  contatoDiscord,
  carregando,
  blocoEstado,
  avisar,
  comOcupado,
  debounce,
} from "./ui.js";

const $ = (seletor) => document.querySelector(seletor);

const ref = {
  avisos: $("#avisos"),
  btnEntrar: $("#btn-entrar"),
  perfil: $("#perfil"),
  perfilAvatar: $("#perfil-avatar"),
  perfilNome: $("#perfil-nome"),
  perfilId: $("#perfil-id"),
  btnSair: $("#btn-sair"),
  navMinhas: $("#nav-minhas"),
  convite: $("#convite"),
  btnNovo: $("#btn-novo"),
  filtros: $("#filtros"),
  filtroTipo: $("#filtro-tipo"),
  filtroCategoria: $("#filtro-categoria"),
  fQ: $("#f-q"),
  fLocal: $("#f-local"),
  fStatus: $("#f-status"),
  fDe: $("#f-de"),
  fAte: $("#f-ate"),
  btnLimpar: $("#btn-limpar"),
  resumo: $("#resumo"),
  grade: $("#grade"),
  estadoGrade: $("#estado-grade"),
  minhas: $("#minhas"),
  tituloRecebidas: $("#titulo-recebidas"),
  listaFeitas: $("#lista-feitas"),
  listaRecebidas: $("#lista-recebidas"),
  dlgCadastro: $("#dlg-cadastro"),
  formItem: $("#form-item"),
  cadastroAviso: $("#cadastro-aviso"),
  btnSalvarItem: $("#btn-salvar-item"),
  nData: $("#n-data"),
  nDescricao: $("#n-descricao"),
  contadorDescricao: $("#contador-descricao"),
  dlgDetalhe: $("#dlg-detalhe"),
  detalheTitulo: $("#detalhe-titulo"),
  detalheAviso: $("#detalhe-aviso"),
  detalheCorpo: $("#detalhe-corpo"),
};

const estado = {
  usuario: null,
  itens: [],
  carregandoItens: true,
  erroItens: null,
  filtros: filtrosDaQuery(location.search),
  feitas: [],
  recebidas: [],
  erroClaims: null,
  detalheId: null,
};

const MENSAGENS_URL = {
  login: "Não foi possível entrar com o Discord. Tente novamente.",
  cancelado: "Login cancelado. Você pode tentar de novo quando quiser.",
  config: "O login com Discord ainda não está configurado neste ambiente.",
};

const TEXTO_SUCESSO_ACAO = {
  aceitar: "Reivindicação aceita. O item está em devolução: combinem a entrega pelo Discord.",
  recusar: "Reivindicação recusada.",
  cancelar: "Reivindicação cancelada.",
  concluir: "Devolução concluída. O item foi encerrado.",
};

/* ------------------------------------------------------------------ avisos */

/** Aviso na região visível: dentro do detalhe, se ele estiver aberto; senão, no topo da página. */
function notificar(tipo, texto) {
  if (ref.dlgDetalhe.open) avisar(ref.detalheAviso, tipo, texto, { substituir: true });
  else avisar(ref.avisos, tipo, texto);
}

/* -------------------------------------------------------------- carregamento */

async function carregarUsuario() {
  try {
    const r = await api("/api/me");
    estado.usuario = r.usuario ?? null;
  } catch (e) {
    estado.usuario = null;
    avisar(ref.avisos, "erro", `Não foi possível verificar o login. ${e.message}`);
  }
  renderConta();
}

async function carregarItens({ silencioso = false } = {}) {
  if (!silencioso) {
    estado.carregandoItens = true;
    estado.erroItens = null;
    renderGrade();
  }
  try {
    const r = await api("/api/items");
    estado.itens = Array.isArray(r.itens) ? r.itens : [];
    estado.erroItens = null;
  } catch (e) {
    if (silencioso && estado.itens.length) notificar("erro", `Não foi possível atualizar a lista. ${e.message}`);
    else estado.erroItens = e.message;
  }
  estado.carregandoItens = false;
  renderFiltros();
  renderGrade();
}

async function carregarReivindicacoes() {
  if (!estado.usuario) {
    estado.feitas = [];
    estado.recebidas = [];
    renderMinhas();
    return;
  }
  try {
    const r = await api("/api/claims");
    estado.feitas = r.feitas ?? [];
    estado.recebidas = r.recebidas ?? [];
    estado.erroClaims = null;
  } catch (e) {
    estado.erroClaims = e.message;
  }
  renderMinhas();
}

async function carregarDetalhe(id, { silencioso = false } = {}) {
  if (!silencioso) ref.detalheCorpo.replaceChildren(carregando("Carregando detalhes…"));
  try {
    const r = await api(`/api/items/${id}`);
    if (estado.detalheId !== id) return; // o usuário já abriu outro item ou fechou
    renderDetalhe(r);
  } catch (e) {
    if (estado.detalheId !== id) return;
    ref.detalheCorpo.replaceChildren(
      blocoEstado({
        tipo: "erro",
        titulo: "Não foi possível abrir o item",
        texto: e.message,
        acao: { rotulo: "Tentar de novo", aoClicar: () => carregarDetalhe(id) },
      }),
    );
  }
}

/** Recarrega lista, reivindicações e o detalhe aberto (depois de qualquer mudança). */
async function atualizarTudo() {
  const tarefas = [carregarItens({ silencioso: true })];
  if (estado.usuario) tarefas.push(carregarReivindicacoes());
  if (estado.detalheId !== null && ref.dlgDetalhe.open) {
    tarefas.push(carregarDetalhe(estado.detalheId, { silencioso: true }));
  }
  await Promise.allSettled(tarefas);
}

/* ------------------------------------------------------------------ conta */

function renderConta() {
  const u = estado.usuario;
  ref.btnEntrar.hidden = Boolean(u);
  ref.convite.hidden = Boolean(u);
  ref.perfil.hidden = !u;
  ref.btnNovo.hidden = !u;
  ref.navMinhas.hidden = !u;
  ref.minhas.hidden = !u;
  if (u) {
    ref.perfilAvatar.replaceChildren(avatar(u));
    ref.perfilNome.textContent = u.nome;
    ref.perfilId.textContent = `ID Discord: ${u.id}`;
  } else {
    ref.perfilAvatar.replaceChildren();
    ref.perfilNome.textContent = "";
    ref.perfilId.textContent = "";
  }
}

async function sair() {
  await comOcupado(ref.btnSair, async () => {
    try {
      await api("/api/auth/logout", { metodo: "POST" });
    } catch (e) {
      avisar(ref.avisos, "erro", `Não foi possível sair. ${e.message}`);
      return;
    }
    estado.usuario = null;
    estado.feitas = [];
    estado.recebidas = [];
    if (ref.dlgDetalhe.open) ref.dlgDetalhe.close();
    renderConta();
    renderMinhas();
    avisar(ref.avisos, "ok", "Você saiu da conta.");
  });
}

/* ----------------------------------------------------------------- filtros */

function sincronizarControles() {
  const f = estado.filtros;
  ref.fQ.value = f.q;
  ref.fLocal.value = f.local;
  ref.fStatus.value = f.status;
  ref.fDe.value = f.de;
  ref.fAte.value = f.ate;
}

function atualizarUrl() {
  const consulta = filtrosParaQuery(estado.filtros);
  history.replaceState(null, "", `${location.pathname}${consulta ? `?${consulta}` : ""}${location.hash}`);
}

function renderFiltros() {
  const f = estado.filtros;
  const cont = contarFacetas(estado.itens, f);
  const mostrar = !estado.carregandoItens && !estado.erroItens;

  const marcar = (grupo, faceta) => {
    for (const botao of grupo.querySelectorAll("button[data-valor]")) {
      const valor = botao.dataset.valor;
      const n = cont[faceta][valor];
      botao.setAttribute("aria-pressed", String(f[faceta] === valor));
      botao.classList.toggle("zero", mostrar && n === 0);
      botao.querySelector(".cont").textContent = mostrar ? String(n) : "";
    }
  };
  marcar(ref.filtroTipo, "tipo");
  marcar(ref.filtroCategoria, "categoria");

  for (const opcao of ref.fStatus.options) {
    const base = ROTULO_FILTRO_STATUS[opcao.value] ?? opcao.value;
    opcao.textContent = mostrar ? `${base} (${cont.status[opcao.value]})` : base;
  }
  ref.fStatus.value = f.status;
  ref.btnLimpar.disabled = !temFiltrosAtivos(f);
}

function aplicarFiltros() {
  atualizarUrl();
  renderFiltros();
  renderGrade();
}

function mudarFiltro(parcial) {
  Object.assign(estado.filtros, parcial);
  aplicarFiltros();
}

function limparFiltros() {
  estado.filtros = { ...FILTROS_PADRAO };
  sincronizarControles();
  aplicarFiltros();
}

function ligarFiltros() {
  ref.filtroTipo.addEventListener("click", (ev) => {
    const botao = ev.target.closest("button[data-valor]");
    if (botao) mudarFiltro({ tipo: botao.dataset.valor });
  });
  ref.filtroCategoria.addEventListener("click", (ev) => {
    const botao = ev.target.closest("button[data-valor]");
    if (botao) mudarFiltro({ categoria: botao.dataset.valor });
  });
  const textoComDebounce = (campo, chave) => {
    const aplicar = debounce(() => mudarFiltro({ [chave]: campo.value }), 150);
    campo.addEventListener("input", aplicar);
  };
  textoComDebounce(ref.fQ, "q");
  textoComDebounce(ref.fLocal, "local");
  ref.fStatus.addEventListener("change", () => mudarFiltro({ status: ref.fStatus.value }));
  ref.fDe.addEventListener("input", () => mudarFiltro({ de: ref.fDe.value }));
  ref.fAte.addEventListener("input", () => mudarFiltro({ ate: ref.fAte.value }));
  ref.btnLimpar.addEventListener("click", limparFiltros);
  ref.filtros.addEventListener("submit", (ev) => ev.preventDefault());

  // Ícones nas pílulas de categoria.
  for (const botao of ref.filtroCategoria.querySelectorAll("button[data-valor]")) {
    if (botao.dataset.valor) botao.prepend(icone(botao.dataset.valor));
  }
}

/* ------------------------------------------------------------------- grade */

function cartaoItem(item) {
  const nome = item.autor ? item.autor.nome : "Desconhecido";
  const ativas = item.total_reivindicacoes_ativas ?? 0;
  return el("article", { classe: `cartao cartao-${item.tipo}` }, [
    el("div", { classe: "cartao-topo" }, [seloTipo(item.tipo), seloStatusItem(item.status)]),
    el("div", { classe: "cartao-categoria" }, [chipCategoria(item.categoria)]),
    el("h3", { classe: "cartao-titulo", texto: item.titulo }),
    el("p", { classe: "meta" }, [icone("pin"), el("span", { texto: item.local })]),
    el("p", { classe: "meta" }, [icone("calendario"), el("span", { texto: formatarData(item.data_ocorrencia) })]),
    el("p", { classe: "cartao-descricao", texto: item.descricao }),
    el("div", { classe: "cartao-rodape" }, [
      el("span", { classe: "autor" }, [avatar(item.autor ?? {}, "avatar avatar-pequeno"), el("span", { texto: nome })]),
      ativas > 0
        ? el("span", { classe: "meta meta-claims", title: "Reivindicações ativas" }, [
            icone("mensagem"),
            el("span", { texto: `${ativas} ${ativas === 1 ? "reivindicação" : "reivindicações"}` }),
          ])
        : null,
    ]),
    el("button", {
      type: "button",
      classe: "btn btn-secundario cartao-botao",
      texto: "Ver detalhes",
      "aria-label": `Ver detalhes de ${item.titulo}`,
      onclick: () => abrirDetalhe(item.id),
    }),
  ]);
}

function esqueletos(n = 6) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < n; i += 1) {
    frag.append(
      el("div", { classe: "cartao esqueleto", "aria-hidden": "true" }, [
        el("span", { classe: "barra barra-curta" }),
        el("span", { classe: "barra" }),
        el("span", { classe: "barra" }),
        el("span", { classe: "barra barra-media" }),
      ]),
    );
  }
  return frag;
}

function renderGrade() {
  ref.grade.setAttribute("aria-busy", String(estado.carregandoItens));

  if (estado.carregandoItens) {
    ref.grade.replaceChildren(esqueletos());
    ref.estadoGrade.replaceChildren(carregando("Carregando itens…"));
    ref.resumo.textContent = "";
    return;
  }

  if (estado.erroItens) {
    ref.grade.replaceChildren();
    ref.estadoGrade.replaceChildren(
      blocoEstado({
        tipo: "erro",
        titulo: "Não foi possível carregar os itens",
        texto: estado.erroItens,
        acao: { rotulo: "Tentar de novo", aoClicar: () => carregarItens() },
      }),
    );
    ref.resumo.textContent = "";
    return;
  }

  const lista = filtrar(estado.itens, estado.filtros);
  const frag = document.createDocumentFragment();
  for (const item of lista) frag.append(cartaoItem(item));
  ref.grade.replaceChildren(frag);

  if (estado.itens.length === 0) {
    ref.estadoGrade.replaceChildren(
      blocoEstado({
        titulo: "Nenhum item cadastrado ainda",
        texto: estado.usuario
          ? "Seja o primeiro: cadastre um objeto perdido ou encontrado."
          : "Entre com o Discord para cadastrar o primeiro item.",
      }),
    );
  } else if (lista.length === 0) {
    ref.estadoGrade.replaceChildren(
      blocoEstado({
        titulo: "Nenhum item com esses filtros",
        texto: "Tente remover algum filtro ou buscar por outras palavras.",
        acao: { rotulo: "Limpar filtros", aoClicar: limparFiltros },
      }),
    );
  } else {
    ref.estadoGrade.replaceChildren();
  }

  const total = estado.itens.length;
  ref.resumo.textContent =
    total === 0 ? "" : `Mostrando ${lista.length} de ${total} ${total === 1 ? "item" : "itens"}.`;
}

/* ----------------------------------------------------------------- cadastro */

const CAMPOS_ITEM = ["tipo", "categoria", "titulo", "local", "data_ocorrencia", "descricao"];

function campoDoFormulario(nome) {
  return ref.formItem.querySelector(`[name="${nome}"]`);
}

function limparErrosItem() {
  ref.cadastroAviso.replaceChildren();
  for (const nome of CAMPOS_ITEM) {
    const msg = $(`#erro-${nome}`);
    msg.hidden = true;
    msg.textContent = "";
    for (const campo of ref.formItem.querySelectorAll(`[name="${nome}"]`)) campo.removeAttribute("aria-invalid");
  }
}

function mostrarErrosItem(erros) {
  let primeiro = null;
  for (const nome of CAMPOS_ITEM) {
    if (!erros[nome]) continue;
    const msg = $(`#erro-${nome}`);
    msg.textContent = erros[nome];
    msg.hidden = false;
    for (const campo of ref.formItem.querySelectorAll(`[name="${nome}"]`)) campo.setAttribute("aria-invalid", "true");
    if (!primeiro) primeiro = campoDoFormulario(nome);
  }
  if (primeiro) primeiro.focus();
}

function atualizarContadorDescricao() {
  ref.contadorDescricao.textContent = `${ref.nDescricao.value.length}/${LIMITES.descricao[1]}`;
}

function abrirCadastro() {
  ref.formItem.reset();
  limparErrosItem();
  const hoje = hojeISO();
  ref.nData.max = hoje;
  ref.nData.value = hoje;
  atualizarContadorDescricao();
  ref.dlgCadastro.showModal();
}

async function enviarItem(ev) {
  ev.preventDefault();
  limparErrosItem();
  const dados = {
    tipo: (ref.formItem.querySelector('input[name="tipo"]:checked') ?? {}).value ?? "",
    categoria: campoDoFormulario("categoria").value,
    titulo: campoDoFormulario("titulo").value,
    local: campoDoFormulario("local").value,
    data_ocorrencia: campoDoFormulario("data_ocorrencia").value,
    descricao: campoDoFormulario("descricao").value,
  };
  const { valores, erros } = validarItem(dados, hojeISO());
  if (Object.keys(erros).length) {
    mostrarErrosItem(erros);
    return;
  }
  await comOcupado(ref.btnSalvarItem, async () => {
    try {
      const r = await api("/api/items", { metodo: "POST", corpo: valores });
      ref.dlgCadastro.close();
      const escondido = filtrar([r.item], estado.filtros).length === 0;
      await carregarItens({ silencioso: true });
      avisar(
        ref.avisos,
        "ok",
        escondido
          ? "Item cadastrado! Os filtros atuais o escondem; use “Limpar filtros” para vê-lo."
          : "Item cadastrado com sucesso.",
      );
    } catch (e) {
      avisar(ref.cadastroAviso, "erro", e.message, { substituir: true });
      if (e.status === 401) await carregarUsuario();
    }
  });
}

/* ---------------------------------------------------------------- detalhe */

function abrirDetalhe(id) {
  estado.detalheId = id;
  ref.detalheAviso.replaceChildren();
  ref.detalheTitulo.textContent = "Detalhe do item";
  if (!ref.dlgDetalhe.open) ref.dlgDetalhe.showModal();
  carregarDetalhe(id);
}

function linhaDado(rotulo, conteudo, iconeNome) {
  return el("div", { classe: "dado" }, [
    el("dt", {}, [iconeNome ? icone(iconeNome) : null, rotulo]),
    el("dd", {}, [conteudo]),
  ]);
}

function renderDetalhe({ item, minha_reivindicacao: minha, reivindicacoes }) {
  ref.detalheTitulo.textContent = item.titulo;
  const u = estado.usuario;
  const souAutor = Boolean(u) && item.autor && u.id === item.autor.id;
  const recebidas = Array.isArray(reivindicacoes) ? reivindicacoes : [];

  const blocos = [
    el("div", { classe: "selos" }, [seloTipo(item.tipo), seloStatusItem(item.status), chipCategoria(item.categoria)]),
    el("dl", { classe: "dados" }, [
      linhaDado("Local", item.local, "pin"),
      linhaDado("Data", formatarData(item.data_ocorrencia), "calendario"),
      linhaDado(
        "Cadastrado por",
        el("span", { classe: "autor" }, [avatar(item.autor ?? {}, "avatar avatar-pequeno"), item.autor ? item.autor.nome : "—"]),
        "usuario",
      ),
      linhaDado("Cadastrado em", formatarDataHora(item.created_at)),
      item.encerrado_em ? linhaDado("Encerrado em", formatarDataHora(item.encerrado_em)) : null,
    ]),
    el("p", { classe: "texto-longo", texto: item.descricao }),
  ];

  if (!u) {
    blocos.push(
      el("div", { classe: "caixa" }, [
        el("p", {
          texto:
            "Entre com o Discord para reivindicar este item. Os contatos do Discord aparecem para as duas partes depois que o autor aceitar.",
        }),
        el("a", { classe: "btn btn-discord", href: "/api/auth/discord", texto: "Entrar com Discord" }),
      ]),
    );
  } else if (souAutor) {
    blocos.push(...secaoDoAutor(item, recebidas));
  } else {
    blocos.push(...secaoDoVisitante(item, minha));
  }

  ref.detalheCorpo.replaceChildren(...blocos);
}

function secaoDoVisitante(item, minha) {
  const blocos = [];
  const ativa = minha && (minha.status === "pendente" || minha.status === "aceita");
  if (minha) {
    blocos.push(
      el("h3", { classe: "sub", texto: "Sua reivindicação" }),
      cartaoReivindicacao(minha, "detalhe"),
    );
  }
  if (!ativa) {
    if (item.status === "aberto") blocos.push(formularioReivindicar(item));
    else {
      blocos.push(
        el("p", {
          classe: "caixa",
          texto: `Este item está “${ROTULO_STATUS_ITEM[item.status] ?? item.status}” e não recebe novas reivindicações.`,
        }),
      );
    }
  }
  return blocos;
}

function secaoDoAutor(item, recebidas) {
  const blocos = [
    el("h3", { classe: "sub", texto: `Reivindicações recebidas (${recebidas.length})` }),
  ];
  if (recebidas.length === 0) {
    blocos.push(el("p", { classe: "caixa", texto: "Ninguém reivindicou este item ainda." }));
  } else {
    blocos.push(
      el("div", { classe: "lista-claims" }, recebidas.map((r) => cartaoReivindicacao(r, "detalhe"))),
    );
  }
  if (item.status !== "encerrado") blocos.push(blocoEncerrar(item));
  return blocos;
}

function formularioReivindicar(item) {
  const tituloForm = item.tipo === "perdi" ? "Você encontrou este item?" : "Este item é seu?";
  const erro = el("p", { classe: "erro-campo", id: "erro-mensagem", hidden: true });
  const area = el("textarea", {
    id: "r-mensagem",
    name: "mensagem",
    rows: 4,
    maxlength: LIMITES.mensagem[1],
    "aria-describedby": "ajuda-mensagem erro-mensagem",
    placeholder:
      item.tipo === "perdi"
        ? "Conte onde e quando você encontrou, e como o dono pode confirmar."
        : "Descreva detalhes que só o dono saberia (marcas, conteúdo, cor exata).",
  });
  const botao = el("button", { type: "submit", classe: "btn btn-primario", texto: "Enviar reivindicação" });
  const form = el(
    "form",
    {
      classe: "caixa form-reivindicar",
      novalidate: true,
      onsubmit: async (ev) => {
        ev.preventDefault();
        const { valor, erro: msg } = validarMensagem(area.value);
        erro.hidden = !msg;
        erro.textContent = msg ?? "";
        if (msg) {
          area.setAttribute("aria-invalid", "true");
          area.focus();
          return;
        }
        area.removeAttribute("aria-invalid");
        await comOcupado(botao, async () => {
          try {
            await api(`/api/items/${item.id}/claims`, { metodo: "POST", corpo: { mensagem: valor } });
            await atualizarTudo();
            notificar("ok", "Reivindicação enviada. Os contatos do Discord aparecem para as duas partes depois que o autor aceitar.");
          } catch (e) {
            await tratarErroAcao(e);
          }
        });
      },
    },
    [
      el("h3", { classe: "sub", texto: tituloForm }),
      el("label", { for: "r-mensagem", texto: "Mensagem para o autor" }),
      area,
      el("p", {
        classe: "ajuda",
        id: "ajuda-mensagem",
        texto: `De ${LIMITES.mensagem[0]} a ${LIMITES.mensagem[1]} caracteres. Os contatos do Discord aparecem para as duas partes depois que o autor aceitar.`,
      }),
      erro,
      el("div", { classe: "acoes" }, [botao]),
    ],
  );
  return form;
}

function blocoEncerrar(item) {
  const confirmacao = el("div", { classe: "confirmar", hidden: true }, []);
  const botao = el("button", { type: "button", classe: "btn btn-perigo", texto: "Encerrar item" });
  const sim = el("button", { type: "button", classe: "btn btn-perigo", texto: "Sim, encerrar" });
  const nao = el("button", { type: "button", classe: "btn btn-secundario", texto: "Voltar" });

  botao.addEventListener("click", () => {
    botao.hidden = true;
    confirmacao.hidden = false;
    sim.focus();
  });
  nao.addEventListener("click", () => {
    confirmacao.hidden = true;
    botao.hidden = false;
    botao.focus();
  });
  sim.addEventListener("click", () =>
    comOcupado(sim, async () => {
      try {
        await api(`/api/items/${item.id}/encerrar`, { metodo: "POST" });
        await atualizarTudo();
        notificar("ok", "Item encerrado. As reivindicações em aberto foram recusadas.");
      } catch (e) {
        await tratarErroAcao(e);
      }
    }),
  );
  confirmacao.append(
    el("p", { texto: "Encerrar recusa as reivindicações em aberto e não pode ser desfeito. Confirmar?" }),
    el("div", { classe: "acoes" }, [sim, nao]),
  );
  return el("div", { classe: "caixa" }, [
    el("h3", { classe: "sub", texto: "Gerenciar item" }),
    el("p", { classe: "ajuda", texto: "Já resolveu por fora ou não quer mais anunciar? Encerre o item." }),
    el("div", { classe: "acoes" }, [botao]),
    confirmacao,
  ]);
}

/* -------------------------------------------------------- reivindicações */

/** Ações possíveis conforme o papel do usuário e o status (o servidor valida de novo). */
function acoesDaReivindicacao(r) {
  const u = estado.usuario;
  if (!u) return [];
  const souReivindicante = r.reivindicante && r.reivindicante.id === u.id;
  const souAutor = r.autor && r.autor.id === u.id;
  const acoes = [];
  if (r.status === "pendente") {
    if (souAutor) {
      acoes.push({ acao: "aceitar", rotulo: "Aceitar", classe: "btn-primario" });
      acoes.push({ acao: "recusar", rotulo: "Recusar", classe: "btn-secundario" });
    }
    if (souReivindicante) acoes.push({ acao: "cancelar", rotulo: "Cancelar reivindicação", classe: "btn-secundario" });
  } else if (r.status === "aceita") {
    if (souAutor || souReivindicante) acoes.push({ acao: "concluir", rotulo: "Marcar como devolvido", classe: "btn-primario" });
    if (souReivindicante) acoes.push({ acao: "cancelar", rotulo: "Cancelar reivindicação", classe: "btn-secundario" });
  }
  return acoes;
}

function blocoContatos(r) {
  // O servidor só preenche os contatos depois do aceite; enquanto vierem nulos, nada é mostrado.
  if (!r.contato_reivindicante && !r.contato_autor) return null;
  return el("div", { classe: "contatos" }, [
    el("strong", { texto: "Contatos no Discord" }),
    el("ul", {}, [
      r.contato_reivindicante
        ? el("li", {}, ["Quem reivindicou: ", el("code", { texto: contatoDiscord(r.contato_reivindicante) })])
        : null,
      r.contato_autor
        ? el("li", {}, ["Dono do anúncio: ", el("code", { texto: contatoDiscord(r.contato_autor) })])
        : null,
    ]),
    el("p", {
      classe: "ajuda",
      texto:
        r.status === "concluida"
          ? "Devolução concluída."
          : "Combinem a devolução pelo Discord, procurando um ao outro por esses nomes de usuário. Depois da entrega, marque como devolvido.",
    }),
  ]);
}

function cartaoReivindicacao(r, contexto) {
  const botoes = acoesDaReivindicacao(r).map(({ acao, rotulo, classe }) =>
    el("button", {
      type: "button",
      classe: `btn ${classe}`,
      texto: rotulo,
      onclick: (ev) => executarAcao(ev.currentTarget, acao, r),
    }),
  );
  const item = r.item ?? null;
  return el("article", { classe: `claim claim-${r.status}` }, [
    el("div", { classe: "claim-topo" }, [
      seloStatusClaim(r.status),
      item && contexto === "minhas" ? seloTipo(item.tipo) : null,
      el("span", { classe: "claim-data", texto: `Aberta em ${formatarDataHora(r.created_at)}` }),
    ]),
    item && contexto === "minhas"
      ? el("button", {
          type: "button",
          classe: "btn-link claim-item",
          texto: item.titulo,
          onclick: () => abrirDetalhe(item.id),
        })
      : null,
    el("p", { classe: "claim-pessoas" }, [
      el("strong", { texto: "Reivindicante: " }),
      r.reivindicante ? r.reivindicante.nome : "—",
      " · ",
      el("strong", { texto: "Dono do item: " }),
      r.autor ? r.autor.nome : "—",
    ]),
    el("p", { classe: "texto-longo claim-mensagem", texto: r.mensagem }),
    blocoContatos(r),
    botoes.length ? el("div", { classe: "acoes" }, botoes) : null,
  ]);
}

async function executarAcao(botao, acao, r) {
  await comOcupado(botao, async () => {
    try {
      await api(`/api/claims/${r.id}/${acao}`, { metodo: "POST" });
      await atualizarTudo();
      notificar("ok", TEXTO_SUCESSO_ACAO[acao]);
    } catch (e) {
      await tratarErroAcao(e);
    }
  });
}

/** Erro de uma ação: se o estado mudou no servidor, recarrega antes de avisar. */
async function tratarErroAcao(e) {
  if (e.status === 401) await carregarUsuario();
  if ([401, 403, 404, 409].includes(e.status)) await atualizarTudo();
  notificar("erro", e.message);
}

function listaDeClaims(lista, vazio) {
  if (lista.length === 0) return [el("p", { classe: "caixa", texto: vazio })];
  return lista.map((r) => cartaoReivindicacao(r, "minhas"));
}

function renderMinhas() {
  if (!estado.usuario) {
    ref.listaFeitas.replaceChildren();
    ref.listaRecebidas.replaceChildren();
    return;
  }
  if (estado.erroClaims) {
    const bloco = () =>
      blocoEstado({
        tipo: "erro",
        titulo: "Não foi possível carregar suas reivindicações",
        texto: estado.erroClaims,
        acao: { rotulo: "Tentar de novo", aoClicar: carregarReivindicacoes },
      });
    ref.listaFeitas.replaceChildren(bloco());
    ref.listaRecebidas.replaceChildren();
    return;
  }
  const pendentes = estado.recebidas.filter((r) => r.status === "pendente").length;
  ref.tituloRecebidas.textContent = pendentes
    ? `Recebidas nos meus itens (${pendentes} ${pendentes === 1 ? "pendente" : "pendentes"})`
    : "Recebidas nos meus itens";
  ref.listaFeitas.replaceChildren(
    ...listaDeClaims(estado.feitas, "Você ainda não reivindicou nenhum item."),
  );
  ref.listaRecebidas.replaceChildren(
    ...listaDeClaims(estado.recebidas, "Ninguém reivindicou os seus itens ainda."),
  );
}

/* -------------------------------------------------------------- inicialização */

function ligarDialogos() {
  for (const dlg of [ref.dlgCadastro, ref.dlgDetalhe]) {
    dlg.addEventListener("click", (ev) => {
      // Clique no fundo (fora do quadro) ou em qualquer [data-fechar].
      if (ev.target === dlg || ev.target.closest("[data-fechar]")) dlg.close();
    });
  }
  ref.dlgDetalhe.addEventListener("close", () => {
    estado.detalheId = null;
    ref.detalheAviso.replaceChildren();
    ref.detalheCorpo.replaceChildren();
  });
  ref.btnNovo.addEventListener("click", abrirCadastro);
  ref.formItem.addEventListener("submit", enviarItem);
  ref.nDescricao.addEventListener("input", atualizarContadorDescricao);
  ref.btnSair.addEventListener("click", sair);
}

function mostrarErroDaUrl() {
  const params = new URLSearchParams(location.search);
  const codigo = params.get("erro");
  if (!codigo) return;
  if (Object.hasOwn(MENSAGENS_URL, codigo)) avisar(ref.avisos, "erro", MENSAGENS_URL[codigo]);
  params.delete("erro");
  const resto = params.toString();
  history.replaceState(null, "", `${location.pathname}${resto ? `?${resto}` : ""}${location.hash}`);
}

async function iniciar() {
  ligarDialogos();
  ligarFiltros();
  mostrarErroDaUrl();
  sincronizarControles();
  renderFiltros();
  renderGrade();
  await Promise.all([carregarUsuario(), carregarItens()]);
  renderGrade(); // o texto do estado vazio depende de haver usuário logado
  if (estado.usuario) await carregarReivindicacoes();
}

iniciar();
