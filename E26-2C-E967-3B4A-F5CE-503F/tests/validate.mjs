// Smoke tests do agente qa-validador. Uso: BASE_URL=https://seu.pages.dev node tests/validate.mjs
const base = (process.env.BASE_URL || 'http://localhost:8788').replace(/\/$/, '');
const KEY = 'E26-2C-E967-3B4A-F5CE-503F';
let fail = 0;
const check = (ok, name) => { console.log((ok ? 'PASS' : 'FAIL') + '  ' + name); if (!ok) fail++; };

const html = await (await fetch(base + '/')).text();
check(html.includes(KEY), 'rodapé contém a chave de auditoria');

const p = await fetch(base + '/api/products');
const { products } = await p.json();
check(p.ok && Array.isArray(products) && products.length > 0, 'GET /api/products retorna catálogo');

const me = await (await fetch(base + '/api/me')).json();
check(me.user === null, 'GET /api/me sem login retorna user null');

const post = (body) => fetch(base + '/api/checkout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
check((await post({ items: [{ id: 1, qty: 1 }] })).status === 401, 'checkout sem login → 401');
check((await fetch(base + '/api/orders')).status === 401, 'orders sem login → 401');
const login = await fetch(base + '/api/auth/login', { redirect: 'manual' });
check(login.status === 302 && (login.headers.get('location') || '').includes('discord.com'), 'login redireciona ao Discord');

console.log(fail ? `\n${fail} falha(s)` : '\nTudo certo');
console.log('Casos autenticados (saldo, estoque, abuso): execute manualmente conforme .claude/skills/qa-checkout/SKILL.md');
process.exit(fail ? 1 : 0);
