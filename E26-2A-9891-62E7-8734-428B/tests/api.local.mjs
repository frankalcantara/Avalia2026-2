const BASE = process.env.BASE_URL || 'http://localhost:8788';
const TOKEN = process.env.SESSION_TOKEN;
const TOKEN_OTHER = process.env.SESSION_TOKEN_OUTRO;

if (!TOKEN || !TOKEN_OTHER) {
  console.error('Defina SESSION_TOKEN e SESSION_TOKEN_OUTRO (veja o README, seção Testes).');
  process.exit(2);
}

let passed = 0;
let failed = 0;

async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
  const init = { method, headers: { ...headers }, redirect: 'manual' };
  if (token) {
    init.headers.Cookie = `session=${token}`;
  }
  if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }
  const response = await fetch(BASE + path, init);
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  return { status: response.status, data, headers: response.headers };
}

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`PASSOU  ${name}`);
  } else {
    failed += 1;
    console.log(`FALHOU  ${name} ${detail}`);
  }
}

const me = await call('/api/me', { token: TOKEN });
check('GET /api/me devolve o usuário logado', me.status === 200 && me.data.user && me.data.user.username);

const anon = await call('/api/me');
check('GET /api/me sem cookie devolve user null', anon.status === 200 && anon.data.user === null);

check('GET /api/links sem login devolve 401', (await call('/api/links')).status === 401);
check('GET /api/collections sem login devolve 401', (await call('/api/collections')).status === 401);

const login = await call('/api/auth/login');
check(
  'GET /api/auth/login redireciona para o Discord com state',
  login.status === 302 &&
    login.headers.get('location').startsWith('https://discord.com/oauth2/authorize?') &&
    login.headers.get('location').includes('scope=identify') &&
    (login.headers.get('set-cookie') || '').includes('oauth_state='),
  String(login.status)
);

const badCallback = await call('/api/auth/callback?code=abc&state=falso');
check(
  'Callback com state inválido é recusado',
  badCallback.status === 302 && badCallback.headers.get('location') === '/?erro=estado'
);

const collections = await call('/api/collections', { token: TOKEN });
check('GET /api/collections lista a coleção Geral', collections.status === 200 && collections.data.collections.some((c) => c.name === 'Geral'));

const created = await call('/api/collections', { method: 'POST', token: TOKEN, body: { name: 'Compiladores' } });
check('POST /api/collections cria coleção', created.status === 201 && created.data.collection.is_public === 0);
const compId = created.data.collection.id;

const duplicate = await call('/api/collections', { method: 'POST', token: TOKEN, body: { name: 'compiladores' } });
check('Nome de coleção repetido (sem diferenciar maiúsculas) dá 409', duplicate.status === 409);
check('Coleção sem nome dá 400', (await call('/api/collections', { method: 'POST', token: TOKEN, body: { name: '   ' } })).status === 400);
check('is_public que não é booleano dá 400', (await call('/api/collections', { method: 'POST', token: TOKEN, body: { name: 'X', is_public: 'sim' } })).status === 400);

const base = { title: 'Crafting Interpreters', summary: 'Livro online sobre interpretadores', collection_id: compId };
check('Link com javascript: dá 400', (await call('/api/links', { method: 'POST', token: TOKEN, body: { ...base, url: 'javascript:alert(1)' } })).status === 400);
check('Link com texto solto dá 400', (await call('/api/links', { method: 'POST', token: TOKEN, body: { ...base, url: 'abc' } })).status === 400);
check('Link sem título dá 400', (await call('/api/links', { method: 'POST', token: TOKEN, body: { ...base, title: '', url: 'https://craftinginterpreters.com' } })).status === 400);
check('Link com status inválido dá 400', (await call('/api/links', { method: 'POST', token: TOKEN, body: { ...base, url: 'https://craftinginterpreters.com', status: 'Talvez' } })).status === 400);
check('Link sem login dá 401', (await call('/api/links', { method: 'POST', body: { ...base, url: 'https://craftinginterpreters.com' } })).status === 401);

const first = await call('/api/links', { method: 'POST', token: TOKEN, body: { ...base, url: 'https://craftinginterpreters.com' } });
check('POST /api/links cria link com status padrão Para Ler', first.status === 201 && first.data.link.status === 'Para Ler');
const firstId = first.data.link.id;

const second = await call('/api/links', {
  method: 'POST',
  token: TOKEN,
  body: { title: 'Dragon Book resumo', url: 'https://example.com/dragon', collection_id: compId, status: 'Lendo' },
});
check('POST /api/links aceita status Lendo', second.status === 201 && second.data.link.status === 'Lendo');

const geral = collections.data.collections.find((c) => c.name === 'Geral');
const third = await call('/api/links', {
  method: 'POST',
  token: TOKEN,
  body: { title: 'Artigo avulso', url: 'https://example.com/avulso', collection_id: geral.id, status: 'Lendo' },
});
check('POST /api/links em outra coleção funciona', third.status === 201);

const combined = await call(`/api/links?collection_id=${compId}&status=Lendo`, { token: TOKEN });
check(
  'Filtro combinado por coleção e status traz só o link certo',
  combined.status === 200 && combined.data.links.length === 1 && combined.data.links[0].title === 'Dragon Book resumo',
  JSON.stringify(combined.data)
);
const byStatus = await call('/api/links?status=Lendo', { token: TOKEN });
check('Filtro só por status traz os dois links Lendo', byStatus.data.links.length === 2);
const byCollection = await call(`/api/links?collection_id=${compId}`, { token: TOKEN });
check('Filtro só por coleção traz os dois links da coleção', byCollection.data.links.length === 2);
check('Filtro de status inválido dá 400', (await call('/api/links?status=Qualquer', { token: TOKEN })).status === 400);
check('Filtro de coleção inválido dá 400', (await call('/api/links?collection_id=abc', { token: TOKEN })).status === 400);

const patched = await call(`/api/links/${firstId}`, { method: 'PATCH', token: TOKEN, body: { status: 'Concluído' } });
check('PATCH muda o status para Concluído', patched.status === 200 && patched.data.link.status === 'Concluído');
check('PATCH sem campos dá 400', (await call(`/api/links/${firstId}`, { method: 'PATCH', token: TOKEN, body: {} })).status === 400);

const collAfter = await call('/api/collections', { token: TOKEN });
const comp = collAfter.data.collections.find((c) => c.id === compId);
check('Contagem da coleção mostra 1 concluído de 2', comp.total === 2 && comp.done === 1, JSON.stringify(comp));

check('Outro usuário não edita meu link (404)', (await call(`/api/links/${firstId}`, { method: 'PATCH', token: TOKEN_OTHER, body: { status: 'Lendo' } })).status === 404);
check('Outro usuário não apaga meu link (404)', (await call(`/api/links/${firstId}`, { method: 'DELETE', token: TOKEN_OTHER })).status === 404);
check('Outro usuário não salva link na minha coleção (404)', (await call('/api/links', { method: 'POST', token: TOKEN_OTHER, body: { ...base, url: 'https://example.com/x' } })).status === 404);
check('Outro usuário não altera minha coleção (404)', (await call(`/api/collections/${compId}`, { method: 'PATCH', token: TOKEN_OTHER, body: { is_public: true } })).status === 404);
const otherLinks = await call('/api/links', { token: TOKEN_OTHER });
check('Outro usuário não enxerga meus links', otherLinks.status === 200 && otherLinks.data.links.length === 0);

const evil = await call('/api/links', {
  method: 'POST',
  token: TOKEN,
  headers: { Origin: 'https://site-malicioso.example' },
  body: { ...base, url: 'https://example.com/evil' },
});
check('Requisição de outra origem é bloqueada (403)', evil.status === 403);

const publicBefore = await call('/api/public/collections');
check('Coleção privada não aparece nas trilhas públicas', publicBefore.status === 200 && !publicBefore.data.collections.some((c) => c.id === compId));
check('Detalhe de coleção privada dá 404 sem login', (await call(`/api/public/collections/${compId}`)).status === 404);

const madePublic = await call(`/api/collections/${compId}`, { method: 'PATCH', token: TOKEN, body: { is_public: true } });
check('PATCH torna a coleção pública', madePublic.status === 200 && madePublic.data.collection.is_public === 1);

const publicAfter = await call('/api/public/collections');
const trail = publicAfter.data.collections.find((c) => c.id === compId);
check('Coleção pública aparece na listagem da turma sem login', Boolean(trail) && trail.total === 2 && trail.owner_name === 'Cracco Teste');
const trailDetail = await call(`/api/public/collections/${compId}`);
check(
  'Detalhe da trilha pública mostra os links em ordem e sem expor status',
  trailDetail.status === 200 && trailDetail.data.links.length === 2 && trailDetail.data.links[0].title === 'Crafting Interpreters' && !('status' in trailDetail.data.links[0])
);

check('DELETE do link funciona', (await call(`/api/links/${firstId}`, { method: 'DELETE', token: TOKEN })).status === 200);
check('DELETE de link que não existe dá 404', (await call(`/api/links/${firstId}`, { method: 'DELETE', token: TOKEN })).status === 404);
check('DELETE da coleção funciona', (await call(`/api/collections/${compId}`, { method: 'DELETE', token: TOKEN })).status === 200);
const afterDelete = await call('/api/links', { token: TOKEN });
check('Excluir a coleção apagou os links dela', afterDelete.data.links.every((l) => l.collection_id !== compId));
check('Trilha pública some depois de excluída', (await call(`/api/public/collections/${compId}`)).status === 404);

const out = await call('/api/auth/logout', { method: 'POST', token: TOKEN_OTHER });
check('Logout responde ok e limpa o cookie', out.status === 200 && (out.headers.get('set-cookie') || '').includes('Max-Age=0'));
const afterLogout = await call('/api/me', { token: TOKEN_OTHER });
check('Depois do logout a sessão deixa de valer', afterLogout.data.user === null);

console.log(`\n${passed} passaram, ${failed} falharam`);
process.exit(failed === 0 ? 0 : 1);
