// Login com Discord (OAuth2), sessões, /api/me e logout (seção 4 do contrato e item 3 da skill).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { criarSessao, hashToken, salvarUsuario, usuarioDaSessao } from '../src/lib/sessao.js';
import {
  DIA,
  GET,
  ORIGEM,
  POST,
  URL_AUTORIZAR_DISCORD,
  callback,
  cookieApagado,
  criarEnv,
  criarItem,
  criarUsuario,
  criarUsuarioComSessao,
  inserirItem,
  instalarDiscordFalso,
  iniciarLogin,
  linha,
  linhas,
  vencerSessao,
} from './apoio/contexto.mjs';

function comDiscordFalso(config) {
  const falso = instalarDiscordFalso(config);
  return falso;
}

function afirmarErroLogin(r, esperado = 'login') {
  assert.equal(r.status, 302, `esperava redirecionamento, veio ${r.status}: ${r.texto}`);
  const destino = r.destino();
  assert.equal(destino.origin, ORIGEM);
  assert.equal(destino.pathname, '/');
  assert.equal(destino.searchParams.get('erro'), esperado);
}

function afirmarSemSessaoNova(env) {
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM sessions').n, 0, 'nenhuma sessão deveria ter sido criada');
}

// ---------------------------------------------------------------------------------------------
// src/lib/sessao.js
// ---------------------------------------------------------------------------------------------

test('sessao: hashToken é SHA-256 em hexadecimal', async () => {
  assert.equal(await hashToken('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const token = 'token-qualquer-123';
  assert.equal(await hashToken(token), createHash('sha256').update(token).digest('hex'));
});

test('sessao: salvarUsuario faz upsert sem apagar o que referencia o usuário', async () => {
  const env = criarEnv();
  const ana = await criarUsuario(env, { id: '111', username: 'ana.velha', global_name: 'Ana', avatar: 'a1' });
  const itemId = inserirItem(env, ana.id);
  const sessao = await criarSessao(env, ana.id);
  assert.ok(sessao.token);
  const antes = linha(env, 'SELECT created_at, updated_at FROM users WHERE id = ?', '111');

  await salvarUsuario(env, { id: '111', username: 'ana.nova', global_name: null, avatar: null });

  const depois = linha(env, 'SELECT * FROM users WHERE id = ?', '111');
  assert.equal(depois.username, 'ana.nova');
  assert.equal(depois.global_name, null);
  assert.equal(depois.avatar, null);
  assert.equal(depois.created_at, antes.created_at, 'created_at não pode mudar no upsert');
  assert.ok(depois.updated_at >= antes.updated_at);
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM users').n, 1);
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', '111').n, 1, 'a sessão do usuário não pode sumir (INSERT OR REPLACE apagaria)');
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM items WHERE id = ?', itemId).n, 1, 'o item do usuário não pode sumir');
});

test('sessao: criarSessao guarda só o hash, dura 7 dias e devolve o Set-Cookie completo', async () => {
  const env = criarEnv();
  const u = await criarUsuario(env);
  const { token, cookie } = await criarSessao(env, u.id);

  assert.match(token, /^[A-Za-z0-9_-]{43,}$/, 'token com pelo menos 32 bytes de entropia, em base64url ou hex');
  const linhaSessao = linha(env, 'SELECT * FROM sessions');
  assert.equal(linhaSessao.token_hash, await hashToken(token));
  assert.notEqual(linhaSessao.token_hash, token);
  assert.equal(linhaSessao.user_id, u.id);
  assert.equal(JSON.stringify(linhas(env, 'SELECT * FROM sessions')).includes(token), false, 'o token puro não pode ir para o banco');
  const duracao = Date.parse(linhaSessao.expires_at) - Date.parse(linhaSessao.created_at);
  assert.ok(Math.abs(duracao - 7 * DIA) < 60_000, `validade deveria ser de 7 dias, foi ${duracao} ms`);

  assert.match(cookie, new RegExp(`^ap_session=${token}`));
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /Secure/i);
  assert.match(cookie, /SameSite=Lax/i);
  assert.match(cookie, /Path=\/(;|$)/);
  assert.match(cookie, /Max-Age=604800|Expires=/i);
});

test('sessao: dois logins geram tokens diferentes', async () => {
  const env = criarEnv();
  const u = await criarUsuario(env);
  const a = await criarSessao(env, u.id);
  const b = await criarSessao(env, u.id);
  assert.notEqual(a.token, b.token);
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM sessions').n, 2);
});

test('sessao: usuarioDaSessao devolve o usuário, ou null sem cookie, com cookie falso ou vencido', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env, { username: 'ana.dev', global_name: 'Ana', avatar: 'av' });
  const req = (cookie) => new Request(`${ORIGEM}/api/me`, { headers: cookie ? { Cookie: cookie } : {} });

  const u = await usuarioDaSessao(req(ana.cookie), env);
  assert.equal(u.id, ana.id);
  assert.equal(u.username, 'ana.dev');
  assert.equal(u.global_name, 'Ana');
  assert.equal(u.avatar, 'av');

  assert.equal(await usuarioDaSessao(req(), env), null);
  assert.equal(await usuarioDaSessao(req('ap_session=token-que-nao-existe'), env), null);
  assert.equal(await usuarioDaSessao(req(`outro=1; ap_session=${ana.token}; mais=2`), env).then((x) => x?.id), ana.id, 'o cookie certo no meio de outros');
  assert.equal(await usuarioDaSessao(req(`ap_session=${await hashToken(ana.token)}`), env), null, 'o hash guardado no banco não é um token válido');

  await vencerSessao(env, ana.token);
  assert.equal(await usuarioDaSessao(req(ana.cookie), env), null, 'sessão vencida');
});

// ---------------------------------------------------------------------------------------------
// GET /api/auth/discord
// ---------------------------------------------------------------------------------------------

test('oauth: início redireciona ao Discord com client_id, redirect_uri, escopo identify e state', async () => {
  const env = criarEnv();
  const { r, state } = await iniciarLogin(env);
  assert.equal(r.status, 302);
  const destino = r.destino();
  assert.equal(destino.origin + destino.pathname, URL_AUTORIZAR_DISCORD);
  assert.equal(destino.searchParams.get('client_id'), 'cliente-teste');
  assert.equal(destino.searchParams.get('redirect_uri'), `${ORIGEM}/api/auth/discord/callback`);
  assert.equal(destino.searchParams.get('response_type'), 'code');
  assert.equal(destino.searchParams.get('scope'), 'identify');
  assert.ok(state, 'state ausente na URL');
  assert.equal(r.texto.includes('segredo-teste') || r.headers.get('location').includes('segredo-teste'), false, 'o client secret não pode vazar');
});

test('oauth: o state tem 32 bytes em base64url e é gravado em cookie seguro de 10 minutos', async () => {
  const env = criarEnv();
  const { r, state } = await iniciarLogin(env);
  assert.match(state, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(Buffer.from(state, 'base64url').length, 32);
  const c = r.cookie('ap_oauth_state');
  assert.ok(c, 'cookie ap_oauth_state ausente');
  assert.equal(c.valor, state);
  assert.ok('httponly' in c.atributos, 'HttpOnly');
  assert.ok('secure' in c.atributos, 'Secure');
  assert.equal(String(c.atributos.samesite).toLowerCase(), 'lax');
  assert.equal(c.atributos.path, '/api/auth');
  assert.equal(c.atributos['max-age'], '600');
});

test('oauth: cada início gera um state diferente', async () => {
  const env = criarEnv();
  const a = await iniciarLogin(env);
  const b = await iniciarLogin(env);
  assert.notEqual(a.state, b.state);
});

test('oauth: sem DISCORD_CLIENT_ID redireciona para /?erro=config', async () => {
  const env = criarEnv({ DISCORD_CLIENT_ID: undefined });
  const r = await GET(env, '/api/auth/discord');
  afirmarErroLogin(r, 'config');
  assert.equal(r.cookie('ap_oauth_state'), undefined);
});

test('oauth: POST no início da autenticação dá 405', async () => {
  const r = await POST(criarEnv(), '/api/auth/discord');
  assert.equal(r.status, 405);
});

// ---------------------------------------------------------------------------------------------
// GET /api/auth/discord/callback
// ---------------------------------------------------------------------------------------------

test('callback: sem cookie de state falha e nem chama o Discord', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso();
  t.after(falso.restaurar);
  const r = await callback(env, { state: 'state-qualquer', cookieState: null });
  afirmarErroLogin(r);
  assert.equal(falso.chamadas.length, 0, 'sem state válido o código não pode ser trocado');
  afirmarSemSessaoNova(env);
});

test('callback: state diferente do cookie falha e nem chama o Discord', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso();
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  const r = await callback(env, { state: `${state.slice(0, -1)}${state.endsWith('A') ? 'B' : 'A'}`, cookieState: state });
  afirmarErroLogin(r);
  assert.equal(falso.chamadas.length, 0);
  afirmarSemSessaoNova(env);
});

test('callback: state ausente na URL falha', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso();
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  const r = await callback(env, { state: null, cookieState: state });
  afirmarErroLogin(r);
  assert.equal(falso.chamadas.length, 0);
});

test('callback: state vazio no cookie e na URL não vale', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso();
  t.after(falso.restaurar);
  const r = await callback(env, { state: '', cookieState: '' });
  afirmarErroLogin(r);
  assert.equal(falso.chamadas.length, 0);
  afirmarSemSessaoNova(env);
});

test('callback: o Discord devolvendo error=access_denied vira /?erro=cancelado', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso();
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  const r = await callback(env, { code: null, state, extra: 'error=access_denied&error_description=O+usuario+negou' });
  afirmarErroLogin(r, 'cancelado');
  afirmarSemSessaoNova(env);
});

test('callback: sem code falha', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso();
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  const r = await callback(env, { code: null, state });
  afirmarErroLogin(r);
  afirmarSemSessaoNova(env);
});

test('callback: código inválido (a troca falha no Discord) vira /?erro=login sem criar usuário nem sessão', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso();
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  const r = await callback(env, { code: 'codigo-forjado', state });
  afirmarErroLogin(r);
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM users').n, 0);
  afirmarSemSessaoNova(env);
});

test('callback: erro 500 no endpoint de token vira /?erro=login', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso({ tokenStatus: 500 });
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  afirmarErroLogin(await callback(env, { state }));
  afirmarSemSessaoNova(env);
});

test('callback: falha ao ler /users/@me vira /?erro=login', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso({ meStatus: 401 });
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  afirmarErroLogin(await callback(env, { state }));
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM users').n, 0);
  afirmarSemSessaoNova(env);
});

test('callback: rede fora do ar (fetch lança) vira /?erro=login e não estoura 500', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso({ falhaRede: true });
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  afirmarErroLogin(await callback(env, { state }));
  afirmarSemSessaoNova(env);
});

test('callback: resposta do Discord sem id ou com id não numérico não cria usuário', async (t) => {
  for (const usuario of [{ username: 'sem.id' }, { id: 'abc', username: 'id.ruim' }, { id: '123456789012345678' }, null]) {
    const env = criarEnv();
    const falso = comDiscordFalso({ usuario });
    const { state } = await iniciarLogin(env);
    const r = await callback(env, { state });
    falso.restaurar();
    afirmarErroLogin(r);
    assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM users').n, 0, `usuário criado indevidamente para ${JSON.stringify(usuario)}`);
    afirmarSemSessaoNova(env);
  }
  void t;
});

test('callback: sucesso cria o usuário, guarda só o hash do token e entrega o cookie de sessão seguro', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso();
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  const r = await callback(env, { state });

  assert.equal(r.status, 302);
  const destino = r.destino();
  assert.equal(destino.origin, ORIGEM);
  assert.equal(destino.pathname, '/');
  assert.equal(destino.searchParams.get('erro'), null);

  assert.deepEqual(linha(env, 'SELECT id, username, global_name, avatar FROM users'), {
    id: '123456789012345678',
    username: 'maria.discord',
    global_name: 'Maria',
    avatar: 'abc123',
  });

  const sessao = r.cookie('ap_session');
  assert.ok(sessao, 'cookie ap_session ausente');
  assert.match(sessao.valor, /^[A-Za-z0-9_-]{43,}$/);
  assert.ok('httponly' in sessao.atributos, 'HttpOnly');
  assert.ok('secure' in sessao.atributos, 'Secure');
  assert.equal(String(sessao.atributos.samesite).toLowerCase(), 'lax');
  assert.equal(sessao.atributos.path, '/');
  assert.ok(sessao.atributos['max-age'] === '604800' || sessao.atributos.expires, 'validade de 7 dias (Max-Age ou Expires)');

  const guardada = linha(env, 'SELECT * FROM sessions');
  assert.equal(guardada.user_id, '123456789012345678');
  assert.equal(guardada.token_hash, createHash('sha256').update(sessao.valor).digest('hex'));
  assert.equal(JSON.stringify(linhas(env, 'SELECT * FROM sessions')).includes(sessao.valor), false);

  assert.equal(cookieApagado(r.cookie('ap_oauth_state')), true, 'o cookie de state deve ser apagado');
  assert.equal(r.headers.get('location').includes(sessao.valor), false, 'o token não pode ir na URL');
  assert.equal(r.texto.includes('token-acesso-falso'), false);
});

test('callback: a troca de código usa grant_type, code, redirect_uri e as credenciais do app', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso();
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  await callback(env, { state });

  assert.equal(falso.chamadas.length, 2, 'uma troca de código e uma leitura de /users/@me');
  const [troca, me] = falso.chamadas;
  assert.equal(troca.metodo, 'POST');
  assert.match(troca.headers['content-type'] ?? '', /application\/x-www-form-urlencoded/);
  assert.equal(troca.params.get('grant_type'), 'authorization_code');
  assert.equal(troca.params.get('code'), 'codigo-ok');
  assert.equal(troca.params.get('redirect_uri'), `${ORIGEM}/api/auth/discord/callback`);
  const basic = `Basic ${Buffer.from('cliente-teste:segredo-teste').toString('base64')}`;
  const noCorpo = troca.params.get('client_id') === 'cliente-teste' && troca.params.get('client_secret') === 'segredo-teste';
  assert.ok(noCorpo || troca.headers.authorization === basic, 'client_id/client_secret no corpo ou em Basic auth');
  assert.equal(me.metodo, 'GET');
  assert.equal(me.headers.authorization, 'Bearer token-acesso-falso');
});

test('callback: a sessão criada funciona em /api/me', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso();
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  const r = await callback(env, { state });
  const me = await GET(env, '/api/me', { cookie: `ap_session=${r.cookie('ap_session').valor}` });
  assert.equal(me.status, 200);
  assert.equal(me.json.usuario.id, '123456789012345678');
  assert.equal(me.json.usuario.username, 'maria.discord');
  assert.equal(me.json.usuario.nome, 'Maria');
});

test('callback: login repetido atualiza o usuário, preserva os itens e cria outra sessão', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso();
  t.after(falso.restaurar);
  const maria = await criarUsuarioComSessao(env, { id: '123456789012345678', username: 'maria.antiga', global_name: 'Antiga', avatar: null });
  const item = await criarItem(env, maria);
  const createdAntes = linha(env, 'SELECT created_at FROM users WHERE id = ?', maria.id).created_at;

  const { state } = await iniciarLogin(env);
  const r = await callback(env, { state });
  assert.equal(r.status, 302);
  assert.equal(r.destino().searchParams.get('erro'), null, `o login repetido não pode falhar: ${r.headers.get('location')}`);

  const u = linha(env, 'SELECT * FROM users WHERE id = ?', maria.id);
  assert.equal(u.username, 'maria.discord');
  assert.equal(u.global_name, 'Maria');
  assert.equal(u.avatar, 'abc123');
  assert.equal(u.created_at, createdAntes);
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM users').n, 1);
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM items WHERE id = ?', item.id).n, 1, 'o item do usuário não pode sumir');
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM sessions').n, 2);
});

test('callback: avatar e global_name nulos são aceitos', async (t) => {
  const env = criarEnv();
  const falso = comDiscordFalso({ usuario: { id: '555', username: 'sem.perfil', global_name: null, avatar: null } });
  t.after(falso.restaurar);
  const { state } = await iniciarLogin(env);
  const r = await callback(env, { state });
  assert.equal(r.destino().searchParams.get('erro'), null);
  assert.deepEqual(linha(env, 'SELECT username, global_name, avatar FROM users'), { username: 'sem.perfil', global_name: null, avatar: null });
});

test('callback: POST dá 405', async () => {
  const r = await POST(criarEnv(), '/api/auth/discord/callback');
  assert.equal(r.status, 405);
});

// ---------------------------------------------------------------------------------------------
// GET /api/me
// ---------------------------------------------------------------------------------------------

test('me: sem sessão devolve { ok: true, usuario: null }', async () => {
  const r = await GET(criarEnv(), '/api/me');
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true, usuario: null });
});

test('me: com sessão devolve o usuário público mais o username', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env, { username: 'ana.dev', global_name: 'Ana Souza', avatar: 'hash123' });
  const r = await GET(env, '/api/me', { como: ana });
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
  assert.deepEqual(r.json.usuario, {
    id: ana.id,
    nome: 'Ana Souza',
    avatar_url: `https://cdn.discordapp.com/avatars/${ana.id}/hash123.png?size=64`,
    username: 'ana.dev',
  });
});

test('me: sem global_name o nome é "Estudante" + 4 últimos dígitos do id (o username só vai no campo username); sem avatar o avatar_url é null', async () => {
  const env = criarEnv();
  const u = await criarUsuarioComSessao(env, { username: 'so.username', global_name: null, avatar: null });
  const r = await GET(env, '/api/me', { como: u });
  assert.equal(r.json.usuario.nome, `Estudante ${u.id.slice(-4)}`);
  assert.equal(r.json.usuario.username, 'so.username');
  assert.equal(r.json.usuario.avatar_url, null);
});

test('me: sessão vencida ou token falso valem como anônimo', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env);
  await vencerSessao(env, ana.token);
  assert.deepEqual((await GET(env, '/api/me', { como: ana })).json, { ok: true, usuario: null });
  assert.deepEqual((await GET(env, '/api/me', { cookie: 'ap_session=forjado' })).json, { ok: true, usuario: null });
});

test('me: remove as sessões vencidas do usuário e mantém as válidas', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env);
  const velha = await criarSessao(env, ana.id);
  await vencerSessao(env, velha.token);
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM sessions').n, 2);

  const r = await GET(env, '/api/me', { como: ana });
  assert.equal(r.json.usuario.id, ana.id);
  const restantes = linhas(env, 'SELECT token_hash FROM sessions');
  assert.equal(restantes.length, 1);
  assert.equal(restantes[0].token_hash, await hashToken(ana.token));
});

test('me: não vaza sessões vencidas de outro usuário (só limpa as do próprio)', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env);
  const beto = await criarUsuarioComSessao(env);
  await vencerSessao(env, beto.token);
  await GET(env, '/api/me', { como: ana });
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', beto.id).n, 1);
});

test('me: POST dá 405', async () => {
  const r = await POST(criarEnv(), '/api/me');
  assert.equal(r.status, 405);
});

// ---------------------------------------------------------------------------------------------
// POST /api/auth/logout
// ---------------------------------------------------------------------------------------------

test('logout: apaga a sessão do banco e o cookie, e o token deixa de valer', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env);
  const r = await POST(env, '/api/auth/logout', { como: ana });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json, { ok: true });
  assert.equal(cookieApagado(r.cookie('ap_session')), true, 'o cookie ap_session deve ser apagado');
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM sessions').n, 0);
  assert.deepEqual((await GET(env, '/api/me', { como: ana })).json, { ok: true, usuario: null });
  assert.equal((await GET(env, '/api/claims', { como: ana })).status, 401);
});

test('logout: só encerra a sessão usada, não as outras do mesmo usuário', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env);
  const outra = await criarSessao(env, ana.id);
  await POST(env, '/api/auth/logout', { como: ana });
  const r = await GET(env, '/api/me', { cookie: `ap_session=${outra.token}` });
  assert.equal(r.json.usuario.id, ana.id);
});

test('logout: sem sessão também responde ok', async () => {
  const r = await POST(criarEnv(), '/api/auth/logout');
  assert.equal(r.status, 200);
  assert.equal(r.json.ok, true);
});

test('logout: não exige Content-Type JSON, mas exige Origin igual', async () => {
  const env = criarEnv();
  const ana = await criarUsuarioComSessao(env);
  const semTipo = await POST(env, '/api/auth/logout', { como: ana, bruto: '', tipo: null });
  assert.equal(semTipo.status, 200, 'logout dispensa Content-Type');

  const outra = await criarUsuarioComSessao(env);
  const r = await POST(env, '/api/auth/logout', { como: outra, origem: 'https://site-malvado.example' });
  assert.equal(r.status, 403);
  assert.equal(r.json.erro.codigo, 'ORIGEM_INVALIDA');
  assert.equal(linha(env, 'SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?', outra.id).n, 1, 'a sessão não pode ser apagada por outra origem');
});

test('logout: GET dá 405', async () => {
  const r = await GET(criarEnv(), '/api/auth/logout');
  assert.equal(r.status, 405);
});

