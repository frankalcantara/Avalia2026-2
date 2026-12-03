// Campo Minado — interface em JavaScript puro. Contrato: docs/API.md.
// Todo texto externo entra no DOM via textContent; o cliente nunca conhece as minas.

const OCULTA = -1;
const BANDEIRA = -2;
const TOQUE_LONGO_MS = 450;
const AVATAR_PREFIXO = 'https://cdn.discordapp.com/';
const LIMITES = { linhasMin: 5, linhasMax: 30, colunasMin: 5, colunasMax: 40, minasMin: 1 };

const $ = (id) => document.getElementById(id);
const el = {
  erro: $('erro'), btnEntrar: $('btn-entrar'), usuario: $('usuario'),
  avatar: $('usuario-avatar'), nome: $('usuario-nome'), btnSair: $('btn-sair'),
  msgDeslogado: $('msg-deslogado'), formNova: $('form-nova'),
  selDif: $('sel-dificuldade'), personalizado: $('campos-personalizado'),
  inLinhas: $('in-linhas'), inColunas: $('in-colunas'), inMinas: $('in-minas'),
  erroPers: $('erro-personalizado'), btnNova: $('btn-nova'),
  areaJogo: $('area-jogo'), bandeiras: $('bandeiras'), tempo: $('tempo'),
  btnModo: $('btn-modo-bandeira'), status: $('status'), tabuleiro: $('tabuleiro'),
  carregando: $('carregando'),
  rankDif: $('rank-dificuldade'), rankPers: $('rank-personalizado'),
  rankLinhas: $('rank-linhas'), rankColunas: $('rank-colunas'), rankMinas: $('rank-minas'),
  rankBuscar: $('rank-buscar'), rankErro: $('rank-erro'), rankInfo: $('rank-info'),
  rankTabela: $('rank-tabela'), rankCorpo: $('rank-corpo'),
};

const estado = {
  usuario: null,
  jogo: null,
  modoBandeira: false,
  ocupado: false,
  celulas: [],        // elementos <button> indexados por linha*colunas+coluna
  foco: 0,
  base: { ms: 0, em: 0 },
  timer: null,
  rankSeq: 0,
};

/* ---------- Utilidades ---------- */

class ErroApi extends Error {
  constructor(mensagem, codigo, status) {
    super(mensagem);
    this.codigo = codigo;
    this.status = status;
  }
}

async function api(caminho, { metodo = 'GET', corpo } = {}) {
  const opcoes = { method: metodo, credentials: 'same-origin', headers: { Accept: 'application/json' } };
  if (corpo !== undefined) {
    opcoes.headers['Content-Type'] = 'application/json';
    opcoes.body = JSON.stringify(corpo);
  }
  let resposta;
  try {
    resposta = await fetch(caminho, opcoes);
  } catch {
    throw new ErroApi('Sem conexão com o servidor. Verifique sua internet e tente de novo.', 'REDE', 0);
  }
  let dados = null;
  try { dados = await resposta.json(); } catch { /* corpo vazio ou inválido */ }
  if (!resposta.ok) {
    throw new ErroApi(
      (dados && typeof dados.erro === 'string' && dados.erro) || `Erro inesperado do servidor (${resposta.status}).`,
      (dados && dados.codigo) || 'ERRO',
      resposta.status,
    );
  }
  if (dados === null) throw new ErroApi('Resposta inválida do servidor.', 'RESPOSTA_INVALIDA', resposta.status);
  return dados;
}

function mostrarErro(mensagem) {
  el.erro.textContent = mensagem;
  el.erro.hidden = !mensagem;
}

function formatarTempo(ms) {
  const total = Math.max(0, Math.floor(ms / 100));
  const decimos = total % 10;
  const seg = Math.floor(total / 10) % 60;
  const min = Math.floor(total / 600);
  return `${min}:${String(seg).padStart(2, '0')}.${decimos}`;
}

function formatarData(ms) {
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('pt-BR');
}

function avatarSeguro(url) {
  return typeof url === 'string' && url.startsWith(AVATAR_PREFIXO) ? url : '';
}

function definirAvatar(img, url) {
  const seguro = avatarSeguro(url);
  if (seguro) { img.src = seguro; img.hidden = false; } else { img.removeAttribute('src'); img.hidden = true; }
}

/* ---------- Autenticação ---------- */

function renderAuth() {
  const logado = Boolean(estado.usuario);
  el.btnEntrar.hidden = logado;
  el.usuario.hidden = !logado;
  el.msgDeslogado.hidden = logado;
  el.formNova.hidden = !logado;
  if (logado) {
    el.nome.textContent = estado.usuario.nome;
    definirAvatar(el.avatar, estado.usuario.avatarUrl);
  } else {
    el.nome.textContent = '';
    definirAvatar(el.avatar, '');
    el.areaJogo.hidden = true;
  }
}

async function carregarSessao() {
  el.carregando.hidden = false;
  try {
    const { usuario } = await api('/api/me');
    estado.usuario = usuario || null;
    renderAuth();
    if (estado.usuario) {
      const { jogo } = await api('/api/game/current');
      if (jogo) {
        aplicarJogo(jogo);
        sincronizarRanking(jogo);
      }
    }
  } catch (e) {
    renderAuth();
    mostrarErro(e.message);
  } finally {
    el.carregando.hidden = true;
  }
}

async function sair() {
  el.btnSair.disabled = true;
  try {
    await api('/api/auth/logout', { metodo: 'POST' });
    estado.usuario = null;
    estado.jogo = null;
    pararRelogio();
    renderAuth();
    mostrarErro('');
    carregarRanking();
  } catch (e) {
    mostrarErro(e.message);
  } finally {
    el.btnSair.disabled = false;
  }
}

/* ---------- Configuração (validação no cliente; o servidor valida de novo) ---------- */

function lerInteiro(input) {
  const txt = input.value.trim();
  return /^\d+$/.test(txt) ? Number(txt) : NaN;
}

function validarConfig(linhas, colunas, minas) {
  const erros = [];
  if (!Number.isInteger(linhas) || linhas < LIMITES.linhasMin || linhas > LIMITES.linhasMax) {
    erros.push(`Linhas deve ser um número entre ${LIMITES.linhasMin} e ${LIMITES.linhasMax}.`);
  }
  if (!Number.isInteger(colunas) || colunas < LIMITES.colunasMin || colunas > LIMITES.colunasMax) {
    erros.push(`Colunas deve ser um número entre ${LIMITES.colunasMin} e ${LIMITES.colunasMax}.`);
  }
  if (erros.length === 0) {
    const maxMinas = linhas * colunas - 9;
    if (!Number.isInteger(minas) || minas < LIMITES.minasMin || minas > maxMinas) {
      erros.push(`Minas deve ser um número entre ${LIMITES.minasMin} e ${maxMinas} (linhas × colunas − 9).`);
    }
  } else if (!Number.isInteger(minas) || minas < LIMITES.minasMin) {
    erros.push('Minas deve ser um número maior que zero.');
  }
  return erros;
}

function marcarInvalido(inputs, invalido) {
  for (const i of inputs) {
    if (invalido) i.setAttribute('aria-invalid', 'true'); else i.removeAttribute('aria-invalid');
  }
}

function lerConfigPersonalizada(inLinhas, inColunas, inMinas) {
  const linhas = lerInteiro(inLinhas);
  const colunas = lerInteiro(inColunas);
  const minas = lerInteiro(inMinas);
  return { linhas, colunas, minas, erros: validarConfig(linhas, colunas, minas) };
}

/* ---------- Partida ---------- */

async function novaPartida(evento) {
  evento.preventDefault();
  if (estado.ocupado) return;
  mostrarErro('');
  el.erroPers.hidden = true;
  let corpo;
  if (el.selDif.value === 'personalizado') {
    const cfg = lerConfigPersonalizada(el.inLinhas, el.inColunas, el.inMinas);
    marcarInvalido([el.inLinhas, el.inColunas, el.inMinas], cfg.erros.length > 0);
    if (cfg.erros.length) {
      el.erroPers.textContent = cfg.erros.join(' ');
      el.erroPers.hidden = false;
      return;
    }
    corpo = { linhas: cfg.linhas, colunas: cfg.colunas, minas: cfg.minas };
  } else {
    corpo = { dificuldade: el.selDif.value };
  }
  estado.ocupado = true;
  el.btnNova.disabled = true;
  try {
    const { jogo } = await api('/api/game/new', { metodo: 'POST', corpo });
    estado.foco = 0;
    aplicarJogo(jogo);
    sincronizarRanking(jogo);
  } catch (e) {
    tratarErroJogo(e);
  } finally {
    estado.ocupado = false;
    el.btnNova.disabled = false;
  }
}

function tratarErroJogo(e) {
  if (e.status === 401) {
    estado.usuario = null;
    renderAuth();
    mostrarErro('Sua sessão expirou. Entre com o Discord novamente.');
    return;
  }
  mostrarErro(e.message);
}

function aplicarJogo(jogo) {
  estado.jogo = jogo;
  el.areaJogo.hidden = false;
  const ok = estado.celulas.length === jogo.linhas * jogo.colunas
    && Number(el.tabuleiro.style.getPropertyValue('--colunas')) === jogo.colunas
    && el.tabuleiro.dataset.jogoId === jogo.id;
  if (!ok) construirTabuleiro(jogo);
  renderJogo(jogo);
  atualizarRelogio(jogo);
}

function construirTabuleiro(jogo) {
  el.tabuleiro.replaceChildren();
  el.tabuleiro.style.setProperty('--colunas', String(jogo.colunas));
  el.tabuleiro.dataset.jogoId = jogo.id;
  estado.celulas = [];
  const frag = document.createDocumentFragment();
  for (let l = 0; l < jogo.linhas; l += 1) {
    for (let c = 0; c < jogo.colunas; c += 1) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'celula';
      b.dataset.linha = String(l);
      b.dataset.coluna = String(c);
      b.dataset.estado = 'oculta';
      b.tabIndex = -1;
      estado.celulas.push(b);
      frag.appendChild(b);
    }
  }
  el.tabuleiro.appendChild(frag);
  if (estado.foco >= estado.celulas.length) estado.foco = 0;
  estado.celulas[estado.foco].tabIndex = 0;
}

function rotulo(l, c, est, n) {
  const pos = `Linha ${l + 1}, coluna ${c + 1}`;
  if (est === 'bandeira') return `${pos}, bandeira`;
  if (est === 'aberta') return n === 0 ? `${pos}, vazia` : `${pos}, ${n} ${n === 1 ? 'mina vizinha' : 'minas vizinhas'}`;
  return `${pos}, oculta`;
}

// Pinta uma célula como oculta, bandeira ou aberta (valor 0..8).
function pintarCelula(idx, valor) {
  const b = estado.celulas[idx];
  if (!b) return;
  const l = Number(b.dataset.linha);
  const c = Number(b.dataset.coluna);
  b.classList.remove('mina', 'explodiu');
  if (valor === OCULTA) {
    b.dataset.estado = 'oculta';
    delete b.dataset.n;
    b.textContent = '';
    b.setAttribute('aria-label', rotulo(l, c, 'oculta'));
  } else if (valor === BANDEIRA) {
    b.dataset.estado = 'bandeira';
    delete b.dataset.n;
    b.textContent = '⚑';
    b.setAttribute('aria-label', rotulo(l, c, 'bandeira'));
  } else {
    b.dataset.estado = 'aberta';
    b.dataset.n = String(valor);
    b.textContent = valor > 0 ? String(valor) : '';
    b.setAttribute('aria-label', rotulo(l, c, 'aberta', valor));
  }
}

function renderJogo(jogo) {
  const encerrado = jogo.status !== 'ativo';
  el.tabuleiro.classList.toggle('tabuleiro--encerrado', encerrado);
  for (let i = 0; i < jogo.celulas.length; i += 1) pintarCelula(i, jogo.celulas[i]);
  if (jogo.status === 'perdeu') {
    for (const i of jogo.minasReveladas || []) {
      const b = estado.celulas[i];
      if (!b) continue;
      b.classList.add('mina');
      b.dataset.estado = 'mina';
      b.textContent = '✹';
      b.setAttribute('aria-label', `Linha ${Number(b.dataset.linha) + 1}, coluna ${Number(b.dataset.coluna) + 1}, mina`);
    }
    const x = estado.celulas[jogo.explodiu];
    if (x) {
      x.classList.add('explodiu');
      x.setAttribute('aria-label', `${x.getAttribute('aria-label')} (explodiu)`);
    }
  }
  atualizarPlacar(jogo);
  atualizarStatus(jogo);
}

function atualizarPlacar(jogo) {
  el.bandeiras.textContent = String(jogo.bandeirasRestantes);
}

function atualizarStatus(jogo) {
  el.status.className = 'status';
  if (jogo.status === 'venceu') {
    el.status.classList.add('status--venceu');
    let msg = `Você venceu em ${formatarTempo(jogo.tempoFinalMs)}!`;
    if (jogo.recorde) {
      msg += jogo.recorde.novoRecorde
        ? ` Novo recorde pessoal${jogo.recorde.posicao ? ` — posição ${jogo.recorde.posicao} no ranking` : ''}.`
        : ` Seu melhor tempo continua sendo ${formatarTempo(jogo.recorde.melhorMs)}.`;
    }
    el.status.textContent = msg;
  } else if (jogo.status === 'perdeu') {
    el.status.classList.add('status--perdeu');
    el.status.textContent = 'Você pisou em uma mina. Inicie uma nova partida para tentar de novo.';
  } else {
    el.status.textContent = jogo.iniciado ? 'Partida em andamento.' : 'Faça a primeira jogada: ela e as vizinhas são sempre seguras.';
  }
}

/* ---------- Recursão no DOM ---------- */

// `mapa` é um Map "linha,coluna" -> valor, montado a partir de `mudancas` do servidor.
// Pinta a célula e, se o valor for 0 (sem minas no perímetro), chama a si mesma
// para os 8 vizinhos ainda ocultos que o servidor devolveu no mapa.
function abrirNoDom(linha, coluna, mapa) {
  const jogo = estado.jogo;
  if (!jogo || linha < 0 || coluna < 0 || linha >= jogo.linhas || coluna >= jogo.colunas) return;
  const idx = linha * jogo.colunas + coluna;
  const b = estado.celulas[idx];
  const valor = mapa.get(`${linha},${coluna}`);
  if (!b || valor === undefined || b.dataset.estado !== 'oculta') return;
  pintarCelula(idx, valor);
  jogo.celulas[idx] = valor;
  b.classList.add('revelada');
  if (valor !== 0) return;
  for (let dl = -1; dl <= 1; dl += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dl !== 0 || dc !== 0) abrirNoDom(linha + dl, coluna + dc, mapa);
    }
  }
}

function aplicarMudancas(mudancas) {
  const mapa = new Map();
  for (const m of mudancas) mapa.set(`${m.linha},${m.coluna}`, m.valor);
  for (const m of mudancas) abrirNoDom(m.linha, m.coluna, mapa);
}

/* ---------- Jogadas ---------- */

async function jogada(rota, linha, coluna, tentativa = 0) {
  const jogo = estado.jogo;
  if (!jogo || jogo.status !== 'ativo' || estado.ocupado) return;
  estado.ocupado = true;
  mostrarErro('');
  try {
    const corpo = { jogoId: jogo.id, linha, coluna };
    const r = await api(`/api/game/${rota}`, { metodo: 'POST', corpo });
    if (rota === 'reveal') {
      const novo = r.jogo;
      if (novo.status === 'ativo') {
        aplicarMudancas(r.mudancas || []);
        Object.assign(jogo, novo, { celulas: jogo.celulas });
        atualizarPlacar(jogo);
        atualizarStatus(jogo);
        atualizarRelogio(jogo);
        // Garante consistência com o estado oficial do servidor.
        for (let i = 0; i < novo.celulas.length; i += 1) {
          if (novo.celulas[i] !== jogo.celulas[i]) pintarCelula(i, novo.celulas[i]);
        }
        jogo.celulas = novo.celulas;
      } else {
        if (novo.status === 'venceu') aplicarMudancas(r.mudancas || []);
        estado.jogo = novo;
        renderJogo(novo);
        atualizarRelogio(novo);
        if (novo.status === 'venceu') carregarRankingDoJogo(novo);
      }
    } else {
      const idx = linha * jogo.colunas + coluna;
      if (r.bandeira) { jogo.celulas[idx] = BANDEIRA; pintarCelula(idx, BANDEIRA); }
      else if (jogo.celulas[idx] === BANDEIRA) { jogo.celulas[idx] = OCULTA; pintarCelula(idx, OCULTA); }
      jogo.bandeirasRestantes = r.bandeirasRestantes;
      atualizarPlacar(jogo);
    }
  } catch (e) {
    if (e.codigo === 'CONFLITO' && tentativa < 2) {
      estado.ocupado = false;
      return jogada(rota, linha, coluna, tentativa + 1);
    }
    tratarErroJogo(e);
    if (e.status === 404 || e.codigo === 'JOGO_ENCERRADO') await recarregarAtual();
  } finally {
    estado.ocupado = false;
  }
  return undefined;
}

async function recarregarAtual() {
  try {
    const { jogo } = await api('/api/game/current');
    if (jogo) aplicarJogo(jogo);
  } catch { /* o erro original já foi exibido */ }
}

function posicaoDe(alvo) {
  const b = alvo instanceof Element ? alvo.closest('.celula') : null;
  if (!b || !el.tabuleiro.contains(b)) return null;
  return { b, linha: Number(b.dataset.linha), coluna: Number(b.dataset.coluna) };
}

function revelar(linha, coluna) {
  const jogo = estado.jogo;
  if (!jogo) return;
  if (estado.modoBandeira) { alternarBandeira(linha, coluna); return; }
  const b = estado.celulas[linha * jogo.colunas + coluna];
  if (b.dataset.estado !== 'oculta') return;
  jogada('reveal', linha, coluna);
}

function alternarBandeira(linha, coluna) {
  const jogo = estado.jogo;
  if (!jogo) return;
  const b = estado.celulas[linha * jogo.colunas + coluna];
  if (b.dataset.estado === 'aberta') return;
  jogada('flag', linha, coluna);
}

/* ---------- Eventos do tabuleiro (delegação) ---------- */

let toque = { timer: null, disparou: false, x: 0, y: 0 };

function cancelarToque() {
  if (toque.timer) clearTimeout(toque.timer);
  toque.timer = null;
}

el.tabuleiro.addEventListener('pointerdown', (ev) => {
  const p = posicaoDe(ev.target);
  toque.disparou = false;
  if (!p || ev.pointerType === 'mouse' || ev.button > 0) return;
  toque.x = ev.clientX;
  toque.y = ev.clientY;
  cancelarToque();
  toque.timer = setTimeout(() => {
    toque.timer = null;
    toque.disparou = true;
    if (navigator.vibrate) navigator.vibrate(30);
    alternarBandeira(p.linha, p.coluna);
  }, TOQUE_LONGO_MS);
});

el.tabuleiro.addEventListener('pointermove', (ev) => {
  if (toque.timer && Math.hypot(ev.clientX - toque.x, ev.clientY - toque.y) > 10) cancelarToque();
});
for (const nome of ['pointerup', 'pointercancel', 'pointerleave']) {
  el.tabuleiro.addEventListener(nome, cancelarToque);
}

el.tabuleiro.addEventListener('click', (ev) => {
  const p = posicaoDe(ev.target);
  if (!p) return;
  estado.foco = p.linha * estado.jogo.colunas + p.coluna;
  if (toque.disparou) { toque.disparou = false; ev.preventDefault(); return; }
  revelar(p.linha, p.coluna);
});

el.tabuleiro.addEventListener('contextmenu', (ev) => {
  ev.preventDefault();
  const p = posicaoDe(ev.target);
  // Em telas de toque o toque longo já tratou a bandeira; o menu de contexto é só suprimido.
  if (!p || toque.disparou || toque.timer) return;
  if (ev.pointerType === 'touch' || ev.pointerType === 'pen') return;
  alternarBandeira(p.linha, p.coluna);
});

el.tabuleiro.addEventListener('keydown', (ev) => {
  const p = posicaoDe(ev.target);
  const jogo = estado.jogo;
  if (!p || !jogo) return;
  let { linha, coluna } = p;
  switch (ev.key) {
    case 'ArrowUp': linha -= 1; break;
    case 'ArrowDown': linha += 1; break;
    case 'ArrowLeft': coluna -= 1; break;
    case 'ArrowRight': coluna += 1; break;
    case 'Home': coluna = 0; break;
    case 'End': coluna = jogo.colunas - 1; break;
    case 'f': case 'F': case 'b': case 'B':
      ev.preventDefault();
      alternarBandeira(p.linha, p.coluna);
      return;
    default: return;
  }
  ev.preventDefault();
  linha = Math.min(Math.max(linha, 0), jogo.linhas - 1);
  coluna = Math.min(Math.max(coluna, 0), jogo.colunas - 1);
  moverFoco(linha * jogo.colunas + coluna);
});

function moverFoco(idx) {
  const atual = estado.celulas[estado.foco];
  if (atual) atual.tabIndex = -1;
  estado.foco = idx;
  const novo = estado.celulas[idx];
  novo.tabIndex = 0;
  novo.focus();
}

el.btnModo.addEventListener('click', () => {
  estado.modoBandeira = !estado.modoBandeira;
  el.btnModo.setAttribute('aria-pressed', String(estado.modoBandeira));
  el.btnModo.textContent = `Modo bandeira: ${estado.modoBandeira ? 'ligado' : 'desligado'}`;
});

/* ---------- Relógio (exibição; o tempo oficial vem do servidor) ---------- */

function pararRelogio() {
  if (estado.timer) clearInterval(estado.timer);
  estado.timer = null;
}

function atualizarRelogio(jogo) {
  pararRelogio();
  if (jogo.status !== 'ativo') {
    el.tempo.textContent = formatarTempo(jogo.status === 'venceu' && jogo.tempoFinalMs != null ? jogo.tempoFinalMs : jogo.decorridoMs);
    return;
  }
  estado.base = { ms: jogo.decorridoMs, em: performance.now() };
  const desenhar = () => {
    const ms = jogo.iniciado ? estado.base.ms + (performance.now() - estado.base.em) : 0;
    el.tempo.textContent = formatarTempo(ms);
  };
  desenhar();
  if (jogo.iniciado) estado.timer = setInterval(desenhar, 100);
}

/* ---------- Ranking ---------- */

function configDoRanking() {
  const v = el.rankDif.value;
  if (v !== 'personalizado') return { query: `dificuldade=${encodeURIComponent(v)}`, erros: [] };
  const cfg = lerConfigPersonalizada(el.rankLinhas, el.rankColunas, el.rankMinas);
  marcarInvalido([el.rankLinhas, el.rankColunas, el.rankMinas], cfg.erros.length > 0);
  return { query: `linhas=${cfg.linhas}&colunas=${cfg.colunas}&minas=${cfg.minas}`, erros: cfg.erros };
}

async function carregarRanking() {
  const seq = ++estado.rankSeq;
  el.rankErro.hidden = true;
  const cfg = configDoRanking();
  if (cfg.erros.length) {
    el.rankErro.textContent = cfg.erros.join(' ');
    el.rankErro.hidden = false;
    el.rankTabela.hidden = true;
    el.rankInfo.textContent = '';
    return;
  }
  el.rankInfo.textContent = 'Carregando ranking…';
  try {
    const dados = await api(`/api/leaderboard?${cfg.query}`);
    if (seq !== estado.rankSeq) return;
    renderRanking(dados);
  } catch (e) {
    if (seq !== estado.rankSeq) return;
    el.rankTabela.hidden = true;
    el.rankInfo.textContent = '';
    el.rankErro.textContent = e.message;
    el.rankErro.hidden = false;
  }
}

function renderRanking(dados) {
  const { config, recordes } = dados;
  el.rankCorpo.replaceChildren();
  el.rankInfo.textContent = recordes.length
    ? `Tabuleiro ${config.linhas}×${config.colunas} com ${config.minas} minas.`
    : `Ainda não há recordes para ${config.linhas}×${config.colunas} com ${config.minas} minas. Seja o primeiro!`;
  el.rankTabela.hidden = recordes.length === 0;
  for (const r of recordes) {
    const tr = document.createElement('tr');
    if (estado.usuario && r.usuario.id === estado.usuario.id) tr.className = 'eu';

    const tdPos = document.createElement('td');
    tdPos.textContent = String(r.posicao);

    const tdJog = document.createElement('td');
    const wrap = document.createElement('div');
    wrap.className = 'jogador';
    const img = document.createElement('img');
    img.className = 'avatar';
    img.alt = '';
    img.width = 28;
    img.height = 28;
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    definirAvatar(img, r.usuario.avatarUrl);
    const nome = document.createElement('span');
    nome.className = 'jogador__nome';
    nome.textContent = r.usuario.nome;
    wrap.append(img, nome);
    tdJog.appendChild(wrap);

    const tdTempo = document.createElement('td');
    tdTempo.textContent = formatarTempo(r.tempoMs);

    const tdData = document.createElement('td');
    tdData.textContent = formatarData(r.em);

    tr.append(tdPos, tdJog, tdTempo, tdData);
    el.rankCorpo.appendChild(tr);
  }
}

function sincronizarRanking(jogo) {
  const preset = [['facil', 9, 9, 10], ['medio', 16, 16, 40], ['dificil', 16, 30, 99]]
    .find(([, l, c, m]) => l === jogo.linhas && c === jogo.colunas && m === jogo.minas);
  if (preset) {
    el.rankDif.value = preset[0];
  } else {
    el.rankDif.value = 'personalizado';
    el.rankLinhas.value = String(jogo.linhas);
    el.rankColunas.value = String(jogo.colunas);
    el.rankMinas.value = String(jogo.minas);
  }
  el.rankPers.hidden = el.rankDif.value !== 'personalizado';
  carregarRanking();
}

function carregarRankingDoJogo(jogo) { sincronizarRanking(jogo); }

/* ---------- Inicialização ---------- */

el.selDif.addEventListener('change', () => {
  el.personalizado.hidden = el.selDif.value !== 'personalizado';
  el.erroPers.hidden = true;
});
for (const i of [el.inLinhas, el.inColunas, el.inMinas]) {
  i.addEventListener('input', () => { marcarInvalido([el.inLinhas, el.inColunas, el.inMinas], false); el.erroPers.hidden = true; });
}
el.rankDif.addEventListener('change', () => {
  el.rankPers.hidden = el.rankDif.value !== 'personalizado';
  if (el.rankDif.value !== 'personalizado') marcarInvalido([el.rankLinhas, el.rankColunas, el.rankMinas], false);
  carregarRanking();
});
el.rankBuscar.addEventListener('click', carregarRanking);
el.formNova.addEventListener('submit', novaPartida);
el.btnSair.addEventListener('click', sair);

if (new URLSearchParams(location.search).get('erro') === 'login') {
  mostrarErro('Não foi possível entrar com o Discord. Tente novamente.');
  history.replaceState(null, '', location.pathname);
}

renderAuth();
carregarRanking();
carregarSessao();
