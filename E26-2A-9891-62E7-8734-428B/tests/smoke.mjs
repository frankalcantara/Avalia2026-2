const BASE = (process.argv[2] || process.env.BASE_URL || '').replace(/\/$/, '');

if (!BASE) {
  console.error('Uso: node tests/smoke.mjs https://SEU-PROJETO.pages.dev');
  process.exit(2);
}

let passed = 0;
let failed = 0;

function check(name, condition, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`PASSOU  ${name}`);
  } else {
    failed += 1;
    console.log(`FALHOU  ${name} ${detail}`);
  }
}

const home = await fetch(BASE + '/');
const homeHtml = await home.text();
check('A página inicial responde 200', home.status === 200);
check('A página inicial mostra a chave única no rodapé', homeHtml.includes('E26-2A-9891-62E7-8734-428B'));

const css = await fetch(BASE + '/style.css');
check('style.css carrega', css.status === 200);
const js = await fetch(BASE + '/app.js');
check('app.js carrega', js.status === 200);

const me = await fetch(BASE + '/api/me');
const meData = await me.json();
check('/api/me sem login devolve user null', me.status === 200 && meData.user === null);

const links = await fetch(BASE + '/api/links');
check('/api/links sem login devolve 401', links.status === 401);

const publicList = await fetch(BASE + '/api/public/collections');
const publicData = await publicList.json();
check('/api/public/collections responde com uma lista', publicList.status === 200 && Array.isArray(publicData.collections));

const login = await fetch(BASE + '/api/auth/login', { redirect: 'manual' });
const location = login.headers.get('location') || '';
check('/api/auth/login redireciona para o Discord', login.status === 302 && location.startsWith('https://discord.com/oauth2/authorize?'), `status ${login.status}`);
check('O redirect_uri aponta para o próprio site', location.includes(encodeURIComponent(BASE + '/api/auth/callback')), location);

if (BASE.startsWith('http://localhost')) {
  console.log('(Em localhost o teste de HTTPS é ignorado.)');
} else {
  check('O site é servido por HTTPS', BASE.startsWith('https://'));
}

console.log(`\n${passed} passaram, ${failed} falharam`);
process.exit(failed === 0 ? 0 : 1);
