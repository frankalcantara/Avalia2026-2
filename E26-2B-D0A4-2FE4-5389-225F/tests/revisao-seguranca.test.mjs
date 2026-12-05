// Correções da revisão de segurança: texto invisível, cabeçalhos, ?erro= da URL, servidor local e .gitignore.
// (Os testes de nome público e de contatos só após o aceite ficam em privacidade.test.mjs.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import {
  GET,
  POST,
  RAIZ,
  corpoItem,
  criarEnv,
  criarItem,
  criarUsuarioComSessao,
  iniciarLogin,
  linha,
} from './apoio/contexto.mjs';
import { limparTexto } from '../src/lib/validacao.js';
import { erro, json, redirecionar } from '../src/lib/http.js';
import { validarItem, validarMensagem, limparLinha } from '../public/js/validacao.js';

const ler = (...partes) => readFileSync(path.join(RAIZ, ...partes), 'utf8');

// ---------------------------------------------------------------------------------------------
// Item 4: caracteres invisíveis e texto sem nada visível
// ---------------------------------------------------------------------------------------------

// U+3164, U+2800, U+115F, U+1160, U+FFA0, U+061C, U+00AD, U+180E, U+034F (e os de largura zero já tratados)
const INVISIVEIS = ['ㅤ', '⠀', 'ᅟ', 'ᅠ', 'ﾠ', '؜', '­', '᠎', '͏', '​', '⁠', '﻿'];

test('validação: limparTexto remove os caracteres invisíveis da lista', () => {
  for (const c of INVISIVEIS) {
    assert.equal(limparTexto(`a${c}b`), 'ab', `U+${c.codePointAt(0).toString(16).toUpperCase()} deveria ser removido`);
    assert.equal(limparTexto(`a${c}b`, true), 'ab');
    assert.equal(limparLinha(`a${c}b`), 'ab', 'espelho do cliente');
  }
});

test('validação: "ㅤㅤㅤ" (U+3164) e outros textos invisíveis são recusados em título, local, descrição e mensagem', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env);
  const beto = await criarUsuarioComSessao(env);
  const item = await criarItem(env, ana);
  const vazios = ['ㅤㅤㅤ', '⠀⠀⠀⠀', 'ᅟᅠﾠ', '​​​', '­͏᠎؜'];
  for (const vazio of vazios) {
    for (const campo of ['titulo', 'local', 'descricao']) {
      const r = await POST(env, '/api/items', { como: ana, corpo: corpoItem({ [campo]: vazio.repeat(5) }) });
      assert.equal(r.status, 400, `${campo} com texto invisível deveria dar 400`);
      assert.equal(r.json.erro.codigo, 'VALIDACAO');
    }
    const m = await POST(env, `/api/items/${item.id}/claims`, { como: beto, corpo: { mensagem: vazio.repeat(5) } });
    assert.equal(m.status, 400);
    assert.equal(m.json.erro.codigo, 'VALIDACAO');
  }
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM items').n, 1, 'nenhum item novo foi criado');
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM claims').n, 0);
});

test('validação: título com tamanho certo mas sem letra nem número (só símbolos) é recusado; com letra ou número passa', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env);
  for (const campo of ['titulo', 'local', 'descricao']) {
    const r = await POST(env, '/api/items', { como: ana, corpo: corpoItem({ [campo]: '!!!!!!!!!!!!' }) });
    assert.equal(r.status, 400, `${campo} só com símbolos`);
    assert.equal(r.json.erro.codigo, 'VALIDACAO');
    assert.match(r.json.erro.mensagem, /letra ou um número/);
  }
  const ok = await POST(env, '/api/items', { como: ana, corpo: corpoItem({ titulo: '---123---', local: 'Sala 7 ★', descricao: '(((( 1 ))))  ok ok' }) });
  assert.equal(ok.status, 201, ok.texto);
});

test('validação: invisíveis no meio do texto não escondem a letra visível (texto limpo é gravado)', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env);
  const r = await POST(env, '/api/items', { como: ana, corpo: corpoItem({ titulo: 'Gaㅤrra⠀fa­ azul' }) });
  assert.equal(r.status, 201, r.texto);
  assert.equal(r.json.item.titulo, 'Garrafa azul');
});

test('validação (cliente): public/js/validacao.js espelha invisíveis e exige letra ou número', () => {
  const dados = {
    tipo: 'perdi',
    categoria: 'garrafas',
    titulo: 'ㅤㅤㅤ',
    local: '⠀⠀⠀',
    data_ocorrencia: '2026-12-01',
    descricao: 'ᅟ'.repeat(20),
  };
  const { erros } = validarItem(dados, '2026-12-05');
  assert.ok(erros.titulo, 'título invisível recusado no cliente');
  assert.ok(erros.local, 'local invisível recusado no cliente');
  assert.ok(erros.descricao, 'descrição invisível recusada no cliente');
  assert.ok(validarItem({ ...dados, titulo: '!!!!!!', local: '??????', descricao: '..........' }, '2026-12-05').erros.titulo);
  assert.ok(validarMensagem('ㅤ'.repeat(12)).erro, 'mensagem invisível recusada no cliente');
  assert.equal(validarMensagem('mensagem com detalhes').erro, null);
  assert.equal(validarItem({ ...dados, titulo: 'Garrafa azul', local: 'Biblioteca', descricao: 'Garrafa térmica azul grande' }, '2026-12-05').erros.titulo, undefined);
});

// ---------------------------------------------------------------------------------------------
// Item 5: ?erro= da URL com nomes herdados de Object
// ---------------------------------------------------------------------------------------------

test('interface: ?erro= só consulta MENSAGENS_URL com Object.hasOwn (constructor, toString, __proto__ não viram aviso)', () => {
  const app = ler('public', 'js', 'app.js');
  assert.match(app, /Object\.hasOwn\(MENSAGENS_URL,\s*codigo\)/);
  assert.equal(/if \(MENSAGENS_URL\[codigo\]\)/.test(app), false, 'acesso direto sem hasOwn');
  // mesma lógica, executada: só as chaves próprias passam
  const MENSAGENS_URL = { login: 'a', cancelado: 'b', config: 'c' };
  for (const codigo of ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf']) {
    assert.equal(Object.hasOwn(MENSAGENS_URL, codigo), false);
  }
  for (const codigo of ['login', 'cancelado', 'config']) assert.equal(Object.hasOwn(MENSAGENS_URL, codigo), true);
});

// ---------------------------------------------------------------------------------------------
// Item 6: nosniff e HSTS
// ---------------------------------------------------------------------------------------------

test('cabeçalhos: json(), erro() e redirecionar() levam X-Content-Type-Options: nosniff', () => {
  assert.equal(json({ ok: true }).headers.get('x-content-type-options'), 'nosniff');
  assert.equal(json({ ok: true }, 201, { 'X-Extra': '1' }).headers.get('x-content-type-options'), 'nosniff');
  assert.equal(erro(400, 'X', 'm').headers.get('x-content-type-options'), 'nosniff');
  const r = redirecionar('/', { 'Set-Cookie': ['a=1', 'b=2'] });
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(r.headers.getSetCookie().length, 2, 'os cookies continuam saindo');
});

test('cabeçalhos: respostas reais da API (JSON, erro 4xx e redirecionamento do login) têm nosniff', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env);
  const respostas = [
    await GET(env, '/api/items'),
    await GET(env, '/api/claims'), // 401
    await POST(env, '/api/items', { como: ana, corpo: {} }), // 400
    (await iniciarLogin(env)).r, // 302 para o Discord
    await GET(env, '/api/auth/discord/callback?code=x&state=y'), // 302 de erro
  ];
  assert.deepEqual(respostas.map((r) => r.status), [200, 401, 400, 302, 302]);
  for (const r of respostas) {
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff', `status ${r.status}`);
  }
});

test('cabeçalhos: public/_headers tem Strict-Transport-Security com max-age de 1 ano', () => {
  const h = ler('public', '_headers');
  assert.match(h, /^\s+Strict-Transport-Security:\s*max-age=31536000\s*$/m);
  assert.match(h, /X-Content-Type-Options:\s*nosniff/i, 'o nosniff dos estáticos continua');
});

// ---------------------------------------------------------------------------------------------
// Item 7: .gitignore na pasta do projeto
// ---------------------------------------------------------------------------------------------

test('entrega: .gitignore do projeto ignora node_modules, .wrangler, .dev.vars, .env e dev/.dados', () => {
  assert.ok(existsSync(path.join(RAIZ, '.gitignore')), '.gitignore deveria existir na pasta do projeto');
  const linhas = ler('.gitignore')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const esperado of ['node_modules/', '.wrangler/', '.dev.vars', '.env', 'dev/.dados/']) {
    assert.ok(linhas.includes(esperado), `.gitignore sem "${esperado}"`);
  }
});

// ---------------------------------------------------------------------------------------------
// Item 3: servidor local de desenvolvimento
// ---------------------------------------------------------------------------------------------

async function portaLivre() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

/** Sobe dev/servidor-local.mjs com banco temporário e devolve { porta, parar }. */
async function subirServidorLocal() {
  const porta = await portaLivre();
  const pasta = mkdtempSync(path.join(os.tmpdir(), 'vitrine-dev-'));
  const filho = spawn(process.execPath, [path.join(RAIZ, 'dev', 'servidor-local.mjs')], {
    cwd: RAIZ,
    env: { ...process.env, PORT: String(porta), DEV_DADOS: pasta, CF_PAGES: '', NODE_ENV: 'development' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let saida = '';
  await new Promise((resolve, reject) => {
    const limite = setTimeout(() => reject(new Error(`servidor local não subiu: ${saida}`)), 15000);
    filho.stdout.on('data', (d) => {
      saida += d;
      if (saida.includes('Servidor local')) {
        clearTimeout(limite);
        resolve();
      }
    });
    filho.stderr.on('data', (d) => {
      saida += d;
    });
    filho.once('exit', (codigo) => {
      clearTimeout(limite);
      reject(new Error(`servidor local saiu (${codigo}): ${saida}`));
    });
  });
  return {
    porta,
    async parar() {
      filho.removeAllListeners('exit');
      filho.kill();
      await new Promise((r) => setTimeout(r, 100));
      rmSync(pasta, { recursive: true, force: true });
    },
  };
}

/** GET cru: caminho exatamente como escrito (sem normalização) e Host à escolha. */
function pedir({ host = '127.0.0.1', porta, caminho, hostHeader }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host, port: porta, path: caminho, method: 'GET', headers: hostHeader ? { Host: hostHeader } : undefined, setHost: !hostHeader },
      (res) => {
        let corpo = '';
        res.setEncoding('utf8');
        res.on('data', (d) => {
          corpo += d;
        });
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, corpo }));
      },
    );
    req.once('error', reject);
    req.end();
  });
}

test('servidor local: escuta só em 127.0.0.1, recusa /dev/login com Host de fora e barra segmentos perigosos', async (t) => {
  const srv = await subirServidorLocal();
  t.after(() => srv.parar());

  // funciona em loopback
  const me = await pedir({ porta: srv.porta, caminho: '/api/me' });
  assert.equal(me.status, 200);
  assert.deepEqual(JSON.parse(me.corpo), { ok: true, usuario: null });

  // não escuta nas outras interfaces (se a máquina tiver alguma de rede)
  const externos = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  for (const ip of externos.slice(0, 2)) {
    await assert.rejects(
      pedir({ host: ip, porta: srv.porta, caminho: '/api/me' }),
      (e) => ['ECONNREFUSED', 'ETIMEDOUT', 'EHOSTUNREACH'].includes(e.code),
      `não deveria aceitar conexões em ${ip}`,
    );
  }

  // /dev/login: Host de fora é recusado (sem cookie); Host local segue valendo
  for (const hostHeader of ['evil.example.com', 'evil.example.com:8788', '192.168.0.10:8788', 'localhost.evil.com']) {
    const r = await pedir({ porta: srv.porta, caminho: '/dev/login?usuario=ana', hostHeader });
    assert.equal(r.status, 403, `Host ${hostHeader}`);
    assert.equal(r.headers['set-cookie'], undefined, 'sem cookie de sessão');
  }
  const local = await pedir({ porta: srv.porta, caminho: '/dev/login?usuario=ana', hostHeader: `localhost:${srv.porta}` });
  assert.equal(local.status, 302);
  assert.ok(local.headers['set-cookie'], 'com Host local o login de desenvolvimento funciona');

  // segmentos com "/", "\" ou ".." (já decodificados) viram 404 e nunca chegam ao import
  const perigosos = [
    '/api/..%2f..%2fsrc%2flib%2fhttp',
    '/api/%2e%2e%2f%2e%2e%2fsrc%2flib%2fhttp',
    '/api/..%5c..%5csrc%5clib%5chttp',
    '/api/me%2f..%2f..%2fdev%2fservidor-local',
    '/api/items/..%2f..%2fauth%2flogout',
    '/api/a..b',
    '/api/%00',
  ];
  for (const caminho of perigosos) {
    const r = await pedir({ porta: srv.porta, caminho });
    assert.equal(r.status, 404, `${caminho} deveria dar 404, deu ${r.status}`);
    assert.equal(r.corpo.includes('Erro'), false);
  }
  const rotaInexistente = await pedir({ porta: srv.porta, caminho: '/api/nao-existe' });
  assert.equal(rotaInexistente.status, 404);
  assert.equal(JSON.parse(rotaInexistente.corpo).erro.codigo, 'NAO_ENCONTRADO');
});

test('servidor local: o código tem listen em 127.0.0.1, checagem de Host no login e conferência do caminho em functions/', () => {
  const fonte = ler('dev', 'servidor-local.mjs');
  assert.match(fonte, /servidor\.listen\(PORTA,\s*'127\.0\.0\.1'/);
  assert.match(fonte, /HOST_LOCAL\.test\(req\.headers\.host/);
  assert.match(fonte, /startsWith\(FUNCTIONS \+ path\.sep\)/);
});
