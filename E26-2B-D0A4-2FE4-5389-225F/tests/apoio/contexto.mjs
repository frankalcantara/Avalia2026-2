// Ajudantes dos testes: ambiente (env), usuários e sessões, chamada direta das Functions e fetch falso do Discord.
// Nada aqui vai para produção; só os testes e o servidor local importam estes arquivos.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { criarBanco } from './d1.mjs';
import { criarSessao, hashToken, salvarUsuario } from '../../src/lib/sessao.js';

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const ORIGEM = 'https://vitrine.teste';
export const CHAVE = 'E26-2B-D0A4-2FE4-5389-225F';
export const URL_TOKEN_DISCORD = 'https://discord.com/api/oauth2/token';
export const URL_ME_DISCORD = 'https://discord.com/api/users/@me';
export const URL_AUTORIZAR_DISCORD = 'https://discord.com/api/oauth2/authorize';

// ---------------------------------------------------------------------------------------------
// Ambiente e banco
// ---------------------------------------------------------------------------------------------

/** env como o das Functions. Passe { DISCORD_CLIENT_ID: undefined } para simular configuração ausente. */
export function criarEnv(extra = {}) {
  return {
    DB: criarBanco(),
    DISCORD_CLIENT_ID: 'cliente-teste',
    DISCORD_CLIENT_SECRET: 'segredo-teste',
    ...extra,
  };
}

/** Todas as linhas de uma consulta direta ao SQLite (objetos comuns). */
export function linhas(env, sql, ...valores) {
  return env.DB.raw
    .prepare(sql)
    .all(...valores)
    .map((l) => ({ ...l }));
}

/** Primeira linha (ou undefined). */
export function linha(env, sql, ...valores) {
  return linhas(env, sql, ...valores)[0];
}

export function agoraISO(deslocamentoMs = 0) {
  return new Date(Date.now() + deslocamentoMs).toISOString();
}

/** Data AAAA-MM-DD (UTC) de hoje deslocada em dias (negativo = passado). */
export function dataRelativa(dias = 0) {
  return new Date(Date.now() + dias * 86_400_000).toISOString().slice(0, 10);
}

export const HORA = 3_600_000;
export const DIA = 86_400_000;

// ---------------------------------------------------------------------------------------------
// Usuários e sessões
// ---------------------------------------------------------------------------------------------

let sequencia = 0;

/**
 * Cria um usuário no banco (via salvarUsuario). O username é diferente do global_name de propósito:
 * assim os testes de privacidade detectam qualquer vazamento do username.
 */
export async function criarUsuario(env, dados = {}) {
  sequencia += 1;
  const usuario = {
    id: dados.id ?? String(900_000_000_000_000_000n + BigInt(sequencia)),
    username: dados.username ?? `user${sequencia}.teste`,
    global_name: 'global_name' in dados ? dados.global_name : `Pessoa ${sequencia}`,
    avatar: 'avatar' in dados ? dados.avatar : `hashavatar${sequencia}`,
  };
  await salvarUsuario(env, usuario);
  return usuario;
}

/** Usuário + sessão válida. `cookie` é o valor do cabeçalho Cookie; `setCookie` é o Set-Cookie completo. */
export async function criarUsuarioComSessao(env, dados = {}) {
  const usuario = await criarUsuario(env, dados);
  const { token, cookie } = await criarSessao(env, usuario.id);
  return { ...usuario, token, setCookie: cookie, cookie: `ap_session=${token}` };
}

/** Marca a sessão como vencida diretamente no banco. */
export async function vencerSessao(env, token) {
  const hash = await hashToken(token);
  env.DB.raw.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?').run(agoraISO(-DIA), hash);
}

// ---------------------------------------------------------------------------------------------
// Chamada direta das Functions
// ---------------------------------------------------------------------------------------------

const TABELA_ROTAS = [
  [/^\/api\/auth\/discord$/, 'api/auth/discord.js', []],
  [/^\/api\/auth\/discord\/callback$/, 'api/auth/discord/callback.js', []],
  [/^\/api\/auth\/logout$/, 'api/auth/logout.js', []],
  [/^\/api\/me$/, 'api/me.js', []],
  [/^\/api\/items$/, 'api/items/index.js', []],
  [/^\/api\/items\/([^/]+)$/, 'api/items/[id]/index.js', ['id']],
  [/^\/api\/items\/([^/]+)\/claims$/, 'api/items/[id]/claims.js', ['id']],
  [/^\/api\/items\/([^/]+)\/encerrar$/, 'api/items/[id]/encerrar.js', ['id']],
  [/^\/api\/claims$/, 'api/claims/index.js', []],
  [/^\/api\/claims\/([^/]+)\/([^/]+)$/, 'api/claims/[id]/[acao].js', ['id', 'acao']],
];

export function resolverRota(caminhoSemQuery) {
  for (const [regex, arquivo, nomes] of TABELA_ROTAS) {
    const m = regex.exec(caminhoSemQuery);
    if (m) {
      const params = {};
      nomes.forEach((nome, i) => {
        params[nome] = decodeURIComponent(m[i + 1]);
      });
      return { arquivo, params };
    }
  }
  throw new Error(`Rota sem arquivo no layout fixo: ${caminhoSemQuery}`);
}

export const ARQUIVOS_DE_ROTA = TABELA_ROTAS.map(([, arquivo]) => arquivo);

export async function carregarFuncao(arquivo) {
  return import(pathToFileURL(path.join(RAIZ, 'functions', arquivo)).href);
}

/** Lista de Set-Cookie -> { nome, valor, atributos } do cookie pedido (ou undefined). */
export function lerSetCookie(setCookies, nome) {
  for (const bruto of setCookies) {
    const partes = bruto.split(';').map((p) => p.trim());
    const [par, ...resto] = partes;
    const igual = par.indexOf('=');
    if (igual < 0 || par.slice(0, igual) !== nome) continue;
    const atributos = {};
    for (const parte of resto) {
      const i = parte.indexOf('=');
      if (i < 0) atributos[parte.toLowerCase()] = true;
      else atributos[parte.slice(0, i).toLowerCase()] = parte.slice(i + 1);
    }
    return { nome, valor: par.slice(igual + 1), atributos, bruto };
  }
  return undefined;
}

/** Um cookie apagado tem valor vazio e Max-Age <= 0 ou Expires no passado. */
export function cookieApagado(cookie) {
  if (!cookie) return false;
  if (cookie.valor !== '') return false;
  const maxAge = cookie.atributos['max-age'];
  if (maxAge !== undefined) return Number(maxAge) <= 0;
  const expires = cookie.atributos.expires;
  return typeof expires === 'string' && Date.parse(expires) < Date.now();
}

/**
 * Monta a Request e chama a Function certa (onRequestGet/onRequestPost... ou onRequest).
 *
 * Opções:
 *   como       usuário de criarUsuarioComSessao (envia o cookie ap_session)
 *   cookie     valor bruto do cabeçalho Cookie (substitui `como`)
 *   corpo      objeto -> JSON.stringify; bruto: string enviada como está
 *   tipo       Content-Type (padrão application/json quando há corpo; null = não enviar)
 *   origem     cabeçalho Origin (padrão ORIGEM nos métodos que não são GET; null = não enviar)
 *   headers    cabeçalhos extras
 */
export async function chamar(env, metodo, caminho, opcoes = {}) {
  const [caminhoSemQuery] = caminho.split('?');
  const { arquivo, params } = resolverRota(caminhoSemQuery);
  const modulo = await carregarFuncao(arquivo);
  const verbo = metodo.toUpperCase();
  const nomeHandler = `onRequest${verbo[0]}${verbo.slice(1).toLowerCase()}`;
  const handler = modulo[nomeHandler] ?? modulo.onRequest;
  if (typeof handler !== 'function') {
    throw new Error(`${arquivo} não exporta ${nomeHandler} nem onRequest`);
  }

  const headers = new Headers(opcoes.headers ?? {});
  const cookie = opcoes.cookie ?? (opcoes.como ? opcoes.como.cookie : undefined);
  if (cookie) headers.set('Cookie', cookie);

  let corpo;
  if (opcoes.bruto !== undefined) corpo = opcoes.bruto;
  else if (opcoes.corpo !== undefined) corpo = JSON.stringify(opcoes.corpo);
  else if (verbo === 'POST' && opcoes.padraoJson !== false) corpo = '{}';

  const comCorpo = corpo !== undefined && verbo !== 'GET' && verbo !== 'HEAD';
  if (comCorpo) {
    const tipo = 'tipo' in opcoes ? opcoes.tipo : 'application/json';
    if (tipo !== null) headers.set('Content-Type', tipo);
  }
  const origem = 'origem' in opcoes ? opcoes.origem : verbo === 'GET' || verbo === 'HEAD' ? null : ORIGEM;
  if (origem !== null) headers.set('Origin', origem);

  const request = new Request(`${ORIGEM}${caminho}`, { method: verbo, headers, body: comCorpo ? corpo : undefined });
  const resp = await handler({
    request,
    env,
    params: { ...params, ...(opcoes.params ?? {}) },
    data: {},
    waitUntil() {},
    next() {
      throw new Error('next() não existe nos testes');
    },
    functionPath: caminhoSemQuery,
  });
  if (!(resp instanceof Response)) throw new Error(`${arquivo} (${nomeHandler}) não devolveu uma Response`);
  return embrulhar(resp);
}

async function embrulhar(resp) {
  const texto = await resp.text();
  let json = null;
  try {
    json = JSON.parse(texto);
  } catch {
    // resposta que não é JSON (redirecionamentos)
  }
  return {
    resp,
    status: resp.status,
    headers: resp.headers,
    texto,
    json,
    setCookies: resp.headers.getSetCookie(),
    cookie(nome) {
      return lerSetCookie(resp.headers.getSetCookie(), nome);
    },
    /** URL absoluta do Location (resolvida contra a origem de teste). */
    destino() {
      const loc = resp.headers.get('location');
      return loc ? new URL(loc, ORIGEM) : null;
    },
  };
}

export const GET = (env, caminho, opcoes) => chamar(env, 'GET', caminho, opcoes);
export const POST = (env, caminho, opcoes) => chamar(env, 'POST', caminho, opcoes);

// ---------------------------------------------------------------------------------------------
// Atalhos de negócio
// ---------------------------------------------------------------------------------------------

export function corpoItem(sobrescrever = {}) {
  return {
    tipo: 'perdi',
    categoria: 'garrafas',
    titulo: 'Garrafa térmica azul',
    local: 'Biblioteca central, 2º andar',
    data_ocorrencia: dataRelativa(-1),
    descricao: 'Garrafa térmica azul com adesivo de gato na tampa.',
    ...sobrescrever,
  };
}

/** Cria um item pela API (exige 201). */
export async function criarItem(env, autor, sobrescrever = {}) {
  const r = await POST(env, '/api/items', { como: autor, corpo: corpoItem(sobrescrever) });
  if (r.status !== 201) throw new Error(`criarItem esperava 201 e recebeu ${r.status}: ${r.texto}`);
  return r.json.item;
}

/** Insere um item direto no banco (rápido, sem passar pela API nem pelos limites). Devolve o id. */
export function inserirItem(env, autorId, sobrescrever = {}) {
  const base = {
    tipo: 'perdi',
    categoria: 'garrafas',
    titulo: 'Item de teste',
    local: 'Local de teste',
    data_ocorrencia: dataRelativa(-1),
    descricao: 'Descrição do item de teste.',
    status: 'aberto',
    created_at: agoraISO(),
    updated_at: agoraISO(),
    encerrado_em: null,
    ...sobrescrever,
  };
  const info = env.DB.raw
    .prepare(
      `INSERT INTO items (tipo, categoria, titulo, local, data_ocorrencia, descricao, autor_id, status, created_at, updated_at, encerrado_em)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(base.tipo, base.categoria, base.titulo, base.local, base.data_ocorrencia, base.descricao, autorId, base.status, base.created_at, base.updated_at, base.encerrado_em);
  return Number(info.lastInsertRowid);
}

/** Insere uma reivindicação direto no banco. Devolve o id. */
export function inserirReivindicacao(env, { item_id, reivindicante, autor, ...resto }) {
  const base = {
    mensagem: 'Mensagem de teste com detalhes.',
    status: 'pendente',
    created_at: agoraISO(),
    updated_at: agoraISO(),
    ...resto,
  };
  const info = env.DB.raw
    .prepare(
      `INSERT INTO claims (item_id, reivindicante_id, autor_id, mensagem, contato_reivindicante, contato_autor, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(item_id, reivindicante.id, autor.id, base.mensagem, reivindicante.username, autor.username, base.status, base.created_at, base.updated_at);
  return Number(info.lastInsertRowid);
}

export const MENSAGEM_PADRAO = 'É minha: tem um adesivo de gato na tampa e um arranhão no fundo.';

/** Abre uma reivindicação pela API (exige 201). */
export async function reivindicar(env, usuario, itemId, mensagem = MENSAGEM_PADRAO) {
  const r = await POST(env, `/api/items/${itemId}/claims`, { como: usuario, corpo: { mensagem } });
  if (r.status !== 201) throw new Error(`reivindicar esperava 201 e recebeu ${r.status}: ${r.texto}`);
  return r.json.reivindicacao;
}

/** POST /api/claims/:id/:acao (aceitar, recusar, cancelar, concluir). */
export function acaoReivindicacao(env, usuario, id, acao, opcoes = {}) {
  return POST(env, `/api/claims/${id}/${acao}`, { como: usuario, ...opcoes });
}

export function encerrarItem(env, usuario, id, opcoes = {}) {
  return POST(env, `/api/items/${id}/encerrar`, { como: usuario, ...opcoes });
}

export function statusDoItem(env, id) {
  return linha(env, 'SELECT status, encerrado_em FROM items WHERE id = ?', id);
}

export function statusDaReivindicacao(env, id) {
  return linha(env, 'SELECT status FROM claims WHERE id = ?', id)?.status;
}

// ---------------------------------------------------------------------------------------------
// Fetch falso do Discord
// ---------------------------------------------------------------------------------------------

/**
 * Troca globalThis.fetch por um falso que só conhece os dois endpoints do Discord.
 * Configuração (mutável depois de instalar, via `falso.config`):
 *   codigoValido  código aceito no endpoint de token (outros -> 400 invalid_grant)
 *   tokenAcesso   access_token devolvido
 *   usuario       corpo devolvido por /users/@me
 *   tokenStatus   força um status HTTP no endpoint de token (ex.: 500)
 *   meStatus      força um status HTTP em /users/@me (ex.: 401)
 *   falhaRede     true = o fetch lança erro (rede fora do ar)
 * `falso.chamadas` registra { url, metodo, headers, corpo, params } de cada fetch.
 */
export function instalarDiscordFalso(config = {}) {
  const original = globalThis.fetch;
  const cfg = {
    codigoValido: 'codigo-ok',
    tokenAcesso: 'token-acesso-falso',
    usuario: { id: '123456789012345678', username: 'maria.discord', global_name: 'Maria', avatar: 'abc123' },
    tokenStatus: undefined,
    meStatus: undefined,
    falhaRede: false,
    ...config,
  };
  const chamadas = [];
  const json = (corpo, status = 200) =>
    new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });

  globalThis.fetch = async (entrada, init) => {
    const req = entrada instanceof Request ? entrada : null;
    const url = new URL(String(req ? req.url : entrada));
    const metodo = (req?.method ?? init?.method ?? 'GET').toUpperCase();
    const headers = new Headers(req ? req.headers : init?.headers);
    let corpo = '';
    if (req) corpo = await req.clone().text();
    else if (init?.body !== undefined && init?.body !== null) {
      corpo = init.body instanceof URLSearchParams ? init.body.toString() : String(init.body);
    }
    chamadas.push({
      url: url.origin + url.pathname,
      metodo,
      headers: Object.fromEntries(headers),
      corpo,
      params: new URLSearchParams(corpo),
    });
    if (cfg.falhaRede) throw new TypeError('falha de rede simulada');

    const alvo = url.origin + url.pathname;
    if (alvo === URL_TOKEN_DISCORD) {
      if (cfg.tokenStatus && cfg.tokenStatus !== 200) return json({ error: 'server_error' }, cfg.tokenStatus);
      const params = new URLSearchParams(corpo);
      if (metodo !== 'POST' || params.get('code') !== cfg.codigoValido) return json({ error: 'invalid_grant' }, 400);
      return json({ access_token: cfg.tokenAcesso, token_type: 'Bearer', expires_in: 604800, scope: 'identify' });
    }
    if (alvo === URL_ME_DISCORD) {
      if (cfg.meStatus && cfg.meStatus !== 200) return json({ message: '401: Unauthorized' }, cfg.meStatus);
      if (headers.get('authorization') !== `Bearer ${cfg.tokenAcesso}`) return json({ message: '401: Unauthorized' }, 401);
      return json(cfg.usuario);
    }
    throw new Error(`fetch inesperado durante o teste: ${url.href}`);
  };

  return {
    config: cfg,
    chamadas,
    restaurar() {
      globalThis.fetch = original;
    },
  };
}

/** Faz GET /api/auth/discord e devolve a resposta e o state gerado. */
export async function iniciarLogin(env) {
  const r = await GET(env, '/api/auth/discord');
  const destino = r.destino();
  const state = destino?.searchParams.get('state') ?? null;
  return { r, state };
}

/** Chama o callback com o cookie de state; por padrão usa um state válido e o código aceito pelo fetch falso. */
export function callback(env, { code = 'codigo-ok', state, cookieState = state, extra = '', headers } = {}) {
  const query = new URLSearchParams();
  if (code !== null) query.set('code', code);
  if (state !== null && state !== undefined) query.set('state', state);
  const sufixo = extra ? `&${extra}` : '';
  return GET(env, `/api/auth/discord/callback?${query.toString()}${sufixo}`, {
    cookie: cookieState ? `ap_oauth_state=${cookieState}` : undefined,
    headers,
  });
}
