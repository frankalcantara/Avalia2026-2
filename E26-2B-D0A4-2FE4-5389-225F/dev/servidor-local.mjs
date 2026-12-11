// SERVIDOR SÓ DE DESENVOLVIMENTO. NÃO É PUBLICADO e não faz parte do Cloudflare Pages.
//
// Serve public/ (com os cabeçalhos de public/_headers) e roteia /api/* para as Functions de functions/
// imitando o roteamento por arquivo do Pages ([param].js, index.js, pasta x arquivo), com SQLite local
// (dev/.dados/dev.sqlite) no lugar do D1.
//
// ATENÇÃO: o "login de desenvolvimento" abaixo (GET /dev/login?usuario=ana|beto|carla) existe SOMENTE neste
// servidor local, para testar a interface sem configurar o Discord. As Functions publicadas só aceitam Discord:
// nada disto está em functions/, src/ ou public/.
//
// Uso: npm run dev   (ou: node dev/servidor-local.mjs)   -> http://localhost:8788  (PORT muda a porta)
// Para recomeçar com banco limpo, apague a pasta dev/.dados.
import http from 'node:http';
import path from 'node:path';
import { existsSync, mkdirSync, readFileSync, statSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { criarBanco } from '../tests/apoio/d1.mjs';
import { criarSessao, salvarUsuario } from '../src/lib/sessao.js';

if (process.env.CF_PAGES || process.env.NODE_ENV === 'production') {
  console.error('Este servidor é só para desenvolvimento local. Recusando iniciar.');
  process.exit(1);
}

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(RAIZ, 'public');
const FUNCTIONS = path.join(RAIZ, 'functions');
const PORTA = Number(process.env.PORT) || 8788;
const LIMITE_CORPO = 1024 * 1024; // as Functions aplicam o limite de 16 KiB; aqui só evitamos ler arquivos enormes

// ---------------------------------------------------------------------------------------------
// Banco local
// ---------------------------------------------------------------------------------------------

// DEV_DADOS só serve para os testes usarem uma pasta temporária; no uso normal vale dev/.dados.
const PASTA_DADOS = process.env.DEV_DADOS ? path.resolve(process.env.DEV_DADOS) : path.join(RAIZ, 'dev', '.dados');
const ARQUIVO_BANCO = path.join(PASTA_DADOS, 'dev.sqlite');
mkdirSync(PASTA_DADOS, { recursive: true });
const bancoNovo = !existsSync(ARQUIVO_BANCO);
const DB = criarBanco(ARQUIVO_BANCO, { migrar: bancoNovo }); // migrações só se o banco for novo

const env = {
  DB,
  // valores de fachada: o callback do Discord não é usado aqui (o login é o de desenvolvimento)
  DISCORD_CLIENT_ID: 'dev-local',
  DISCORD_CLIENT_SECRET: 'dev-local',
};

const USUARIOS_DEV = {
  ana: { id: '100000000000000001', username: 'ana.dev', global_name: 'Ana (dev)', avatar: null },
  beto: { id: '100000000000000002', username: 'beto.dev', global_name: 'Beto (dev)', avatar: null },
  carla: { id: '100000000000000003', username: 'carla.dev', global_name: 'Carla (dev)', avatar: null },
};

// ---------------------------------------------------------------------------------------------
// Arquivos estáticos e _headers
// ---------------------------------------------------------------------------------------------

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/** Lê public/_headers: blocos "/padrão" seguidos de linhas indentadas "Nome: valor". */
function lerRegrasDeCabecalhos() {
  const arquivo = path.join(PUBLIC, '_headers');
  if (!existsSync(arquivo)) return [];
  const regras = [];
  let atual = null;
  for (const bruta of readFileSync(arquivo, 'utf8').split(/\r?\n/)) {
    if (!bruta.trim() || bruta.trim().startsWith('#')) continue;
    if (/^\S/.test(bruta)) {
      const escapado = bruta.trim().replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      atual = { regex: new RegExp(`^${escapado}$`), cabecalhos: [] };
      regras.push(atual);
    } else if (atual) {
      const i = bruta.indexOf(':');
      if (i > 0) atual.cabecalhos.push([bruta.slice(0, i).trim(), bruta.slice(i + 1).trim()]);
    }
  }
  return regras;
}

function cabecalhosDe(caminho) {
  const saida = {};
  for (const regra of lerRegrasDeCabecalhos()) {
    if (regra.regex.test(caminho)) for (const [nome, valor] of regra.cabecalhos) saida[nome] = valor;
  }
  return saida;
}

function servirEstatico(req, res, caminhoUrl) {
  let relativo;
  try {
    relativo = decodeURIComponent(caminhoUrl);
  } catch {
    return texto(res, 400, 'Requisição inválida');
  }
  if (relativo.endsWith('/')) relativo += 'index.html';
  const alvo = path.resolve(PUBLIC, `.${relativo}`);
  const nome = path.basename(alvo);
  const dentro = alvo === PUBLIC || alvo.startsWith(PUBLIC + path.sep);
  // _headers e _redirects não são servidos (como no Pages)
  if (!dentro || nome === '_headers' || nome === '_redirects' || !existsSync(alvo) || !statSync(alvo).isFile()) {
    return texto(res, 404, 'Não encontrado');
  }
  const corpo = readFileSync(alvo);
  res.writeHead(200, {
    'Content-Type': MIME[path.extname(alvo).toLowerCase()] ?? 'application/octet-stream',
    'Cache-Control': 'no-cache',
    ...cabecalhosDe(caminhoUrl),
  });
  res.end(req.method === 'HEAD' ? undefined : corpo);
}

function texto(res, status, corpo, extra = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...extra });
  res.end(corpo);
}

function json(res, status, objeto) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(objeto));
}

// ---------------------------------------------------------------------------------------------
// Roteamento por arquivo (functions/)
// ---------------------------------------------------------------------------------------------

/**
 * Procura o arquivo de rota para os segmentos, na ordem do Pages: arquivo estático, pasta estática,
 * depois [param].js e pasta [param]. Devolve { arquivo, params } ou null.
 */
function buscarRota(dir, segmentos, params = {}) {
  if (segmentos.length === 0) {
    const indice = path.join(dir, 'index.js');
    return existsSync(indice) ? { arquivo: indice, params } : null;
  }
  const [segmento, ...resto] = segmentos;
  if (segmento === 'index' || segmento === '') return null;
  const entradas = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }) : [];

  if (resto.length === 0) {
    const arquivo = path.join(dir, `${segmento}.js`);
    if (existsSync(arquivo) && statSync(arquivo).isFile()) return { arquivo, params };
  }
  const pasta = path.join(dir, segmento);
  if (existsSync(pasta) && statSync(pasta).isDirectory()) {
    const achado = buscarRota(pasta, resto, params);
    if (achado) return achado;
  }
  for (const entrada of entradas) {
    const m = /^\[([^\][]+)\](\.js)?$/.exec(entrada.name);
    if (!m) continue;
    const novosParams = { ...params, [m[1]]: segmento };
    if (entrada.isFile() && m[2] && resto.length === 0) return { arquivo: path.join(dir, entrada.name), params: novosParams };
    if (entrada.isDirectory() && !m[2]) {
      const achado = buscarRota(path.join(dir, entrada.name), resto, novosParams);
      if (achado) return achado;
    }
  }
  return null;
}

// Hosts aceitos: só o próprio computador (protege contra DNS rebinding e acesso pela rede).
const HOST_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

function origemDaRequisicao(req) {
  const host = req.headers.host ?? '';
  return HOST_LOCAL.test(host) ? `http://${host}` : `http://localhost:${PORTA}`;
}

async function lerCorpo(req) {
  const partes = [];
  let total = 0;
  for await (const parte of req) {
    total += parte.length;
    if (total > LIMITE_CORPO) return null;
    partes.push(parte);
  }
  return Buffer.concat(partes);
}

function rota404(res) {
  return json(res, 404, { ok: false, erro: { codigo: 'NAO_ENCONTRADO', mensagem: 'Rota inexistente.' } });
}

/** Decodifica os segmentos e devolve null se algum tiver "/", barra invertida ou ".." (fuga de functions/). */
function segmentosSeguros(segmentos) {
  const saida = [];
  for (const bruto of segmentos) {
    let s;
    try {
      s = decodeURIComponent(bruto);
    } catch {
      return null;
    }
    if (s.includes('/') || s.includes('\\') || s.includes('..') || s.includes('\0')) return null;
    saida.push(s);
  }
  return saida;
}

async function chamarFuncao(req, res, url, segmentos) {
  const seguros = segmentosSeguros(segmentos);
  if (!seguros) return rota404(res);
  const rota = buscarRota(FUNCTIONS, seguros);
  // defesa em profundidade: o arquivo resolvido tem de estar dentro de functions/
  if (!rota || !path.resolve(rota.arquivo).startsWith(FUNCTIONS + path.sep)) return rota404(res);

  const modulo = await import(`${pathToFileURL(rota.arquivo).href}?m=${statSync(rota.arquivo).mtimeMs}`);
  const verbo = req.method.toUpperCase();
  const handler = modulo[`onRequest${verbo[0]}${verbo.slice(1).toLowerCase()}`] ?? modulo.onRequest;
  if (typeof handler !== 'function') {
    return json(res, 405, { ok: false, erro: { codigo: 'METODO_NAO_PERMITIDO', mensagem: 'Método não permitido.' } });
  }

  const headers = new Headers();
  for (const [nome, valor] of Object.entries(req.headers)) headers.set(nome, Array.isArray(valor) ? valor.join(', ') : valor);
  let corpo;
  if (verbo !== 'GET' && verbo !== 'HEAD') {
    corpo = await lerCorpo(req);
    if (corpo === null) return json(res, 413, { ok: false, erro: { codigo: 'CORPO_GRANDE', mensagem: 'Corpo grande demais.' } });
  }
  const request = new Request(new URL(url.pathname + url.search, origemDaRequisicao(req)), {
    method: verbo,
    headers,
    body: corpo && corpo.length > 0 ? corpo : undefined,
  });

  let resposta;
  try {
    resposta = await handler({ request, env, params: rota.params, data: {}, waitUntil() {}, next: () => new Response('', { status: 404 }), functionPath: url.pathname });
  } catch (erro) {
    console.error(`Erro em ${verbo} ${url.pathname}:`, erro);
    return json(res, 500, { ok: false, erro: { codigo: 'ERRO_INTERNO', mensagem: 'Erro interno.' } });
  }
  enviarResposta(res, resposta, verbo === 'HEAD');
}

async function enviarResposta(res, resposta, semCorpo) {
  const cabecalhos = {};
  for (const [nome, valor] of resposta.headers) if (nome.toLowerCase() !== 'set-cookie') cabecalhos[nome] = valor;
  const cookies = resposta.headers.getSetCookie();
  if (cookies.length) cabecalhos['set-cookie'] = cookies;
  res.writeHead(resposta.status, cabecalhos);
  res.end(semCorpo ? undefined : Buffer.from(await resposta.arrayBuffer()));
}

// ---------------------------------------------------------------------------------------------
// Login de desenvolvimento (SÓ NESTE SERVIDOR)
// ---------------------------------------------------------------------------------------------

async function loginDeDesenvolvimento(req, res, url) {
  if (!HOST_LOCAL.test(req.headers.host ?? '')) {
    return texto(res, 403, 'O login de desenvolvimento só funciona em localhost.');
  }
  const nome = url.searchParams.get('usuario') ?? '';
  const usuario = Object.hasOwn(USUARIOS_DEV, nome) ? USUARIOS_DEV[nome] : null;
  if (!usuario) {
    return texto(res, 400, `Usuário de desenvolvimento inválido. Use um destes: ${Object.keys(USUARIOS_DEV).join(', ')}.`);
  }
  await salvarUsuario(env, usuario);
  const { cookie } = await criarSessao(env, usuario.id);
  res.writeHead(302, { Location: '/', 'Set-Cookie': cookie, 'Cache-Control': 'no-store' });
  res.end();
}

// ---------------------------------------------------------------------------------------------
// Servidor
// ---------------------------------------------------------------------------------------------

const servidor = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', `http://localhost:${PORTA}`);
    const caminho = url.pathname;

    // atalho de login: o botão "Entrar com Discord" cai aqui em vez de ir ao Discord
    if (req.method === 'GET' && caminho === '/api/auth/discord') {
      res.writeHead(302, { Location: '/dev/login?usuario=ana', 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (req.method === 'GET' && caminho === '/dev/login') return await loginDeDesenvolvimento(req, res, url);

    if (caminho === '/api' || caminho.startsWith('/api/')) {
      return await chamarFuncao(req, res, url, caminho.split('/').filter(Boolean));
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return texto(res, 405, 'Método não permitido', { Allow: 'GET, HEAD' });
    return servirEstatico(req, res, caminho);
  } catch (erro) {
    console.error('Erro no servidor local:', erro);
    if (!res.headersSent) json(res, 500, { ok: false, erro: { codigo: 'ERRO_INTERNO', mensagem: 'Erro interno.' } });
    else res.end();
  }
});

// Só na interface de loopback: o login de desenvolvimento não pode ficar exposto na rede.
servidor.listen(PORTA, '127.0.0.1', () => {
  console.log(`Servidor local (SÓ DESENVOLVIMENTO) em http://localhost:${PORTA}`);
  console.log(`Banco: ${path.relative(RAIZ, ARQUIVO_BANCO)} (${bancoNovo ? 'novo, migrações aplicadas' : 'já existia, migrações não reaplicadas'})`);
  console.log('Login de desenvolvimento:');
  for (const nome of Object.keys(USUARIOS_DEV)) console.log(`  http://localhost:${PORTA}/dev/login?usuario=${nome}`);
});

function encerrar() {
  servidor.close(() => {
    DB.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGINT', encerrar);
process.on('SIGTERM', encerrar);
