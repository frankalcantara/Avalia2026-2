import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const script = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');

const USER = { id: '1', username: 'Cracco', avatar_url: 'https://cdn.discordapp.com/embed/avatars/0.png' };
const COLLECTIONS = [
  { id: 1, name: 'Geral', is_public: 0, total: 2, done: 1 },
  { id: 2, name: 'Compiladores', is_public: 1, total: 0, done: 0 },
];
const LINKS = [
  { id: 10, collection_id: 1, url: 'https://exemplo.com/a', title: 'Artigo A', summary: 'Resumo A', status: 'Lendo', created_at: 1, updated_at: 1 },
  { id: 11, collection_id: 1, url: 'https://exemplo.com/b', title: '<img src=x onerror=alert(1)>', summary: '', status: 'Concluído', created_at: 1, updated_at: 1 },
];
const TRAILS = [{ id: 2, name: 'Compiladores', total: 3, owner_name: 'Ana', owner_avatar_url: 'https://cdn.discordapp.com/embed/avatars/1.png' }];

const settle = () => new Promise((resolve) => setTimeout(resolve, 30));

async function boot({ user }) {
  const dom = new JSDOM(html, { runScripts: 'outside-only', url: 'http://localhost/', pretendToBeVisual: true });
  const { window } = dom;
  const calls = [];
  window.HTMLDialogElement.prototype.showModal = function showModal() { this.setAttribute('open', ''); };
  window.HTMLDialogElement.prototype.close = function close() { this.removeAttribute('open'); };
  window.scrollTo = () => {};
  window.confirm = () => true;
  window.fetch = async (path, init = {}) => {
    const method = init.method || 'GET';
    calls.push({ path, method, body: init.body ? JSON.parse(init.body) : undefined });
    const respond = (status, data) => ({ ok: status < 400, status, json: async () => data });
    if (path === '/api/me') return respond(200, { user });
    if (path === '/api/collections') return respond(200, { collections: COLLECTIONS });
    if (path.startsWith('/api/links') && method === 'GET') return respond(200, { links: LINKS });
    if (path === '/api/links' && method === 'POST') return respond(201, { link: LINKS[0] });
    if (path === '/api/public/collections') return respond(200, { collections: TRAILS });
    if (path === '/api/public/collections/2') {
      return respond(200, { collection: { id: 2, name: 'Compiladores', owner_name: 'Ana', owner_avatar_url: TRAILS[0].owner_avatar_url }, links: [{ id: 1, url: 'https://exemplo.com/t1', title: 'Primeiro passo', summary: 'Comece aqui' }] });
    }
    return respond(404, { error: 'não encontrado' });
  };
  window.eval(script);
  await settle();
  return { window, document: window.document, calls };
}

test('sem login mostra a chamada para entrar e as trilhas públicas', async () => {
  const { document } = await boot({ user: null });
  assert.equal(document.querySelector('#hero').hidden, false);
  assert.equal(document.querySelector('#view-library').hidden, true);
  assert.equal(document.querySelector('#login').getAttribute('href'), '/api/auth/login');
  assert.equal(document.querySelector('#view-public').hidden, false);
  assert.equal(document.querySelectorAll('.trail-card').length, 1);
});

test('abrir uma trilha pública mostra os links numerados', async () => {
  const { document } = await boot({ user: null });
  document.querySelector('.trail-card').click();
  await settle();
  assert.equal(document.querySelector('#public-detail').hidden, false);
  assert.equal(document.querySelectorAll('.trail-steps li').length, 1);
  assert.match(document.querySelector('#public-detail h2').textContent, /Compiladores/);
});

test('com login mostra usuário, coleções e links', async () => {
  const { document } = await boot({ user: USER });
  assert.equal(document.querySelector('#hero').hidden, true);
  assert.equal(document.querySelector('#view-library').hidden, false);
  assert.equal(document.querySelector('#user-name').textContent, 'Cracco');
  assert.equal(document.querySelectorAll('#collections .collection-row').length, 3);
  assert.equal(document.querySelectorAll('#links .link').length, 2);
  const anchor = document.querySelector('#links .link a');
  assert.equal(anchor.getAttribute('rel'), 'noopener noreferrer');
  assert.equal(anchor.getAttribute('target'), '_blank');
});

test('títulos com HTML aparecem como texto e não viram elementos', async () => {
  const { document } = await boot({ user: USER });
  assert.equal(document.querySelector('#links img'), null);
  assert.ok([...document.querySelectorAll('#links .link-title')].some((a) => a.textContent === '<img src=x onerror=alert(1)>'));
});

test('filtros chamam a API com coleção e status combinados', async () => {
  const { document, calls } = await boot({ user: USER });
  document.querySelector('#status-filter [data-status="Lendo"]').click();
  await settle();
  assert.ok(calls.some((c) => c.path === '/api/links?status=Lendo'));
  document.querySelectorAll('.collection-select')[2].click();
  await settle();
  assert.ok(calls.some((c) => c.path === '/api/links?collection_id=2&status=Lendo'));
});

test('a busca filtra a lista sem nova chamada à API', async () => {
  const { document, calls, window } = await boot({ user: USER });
  const before = calls.length;
  const input = document.querySelector('#search');
  input.value = 'artigo a';
  input.dispatchEvent(new window.Event('input', { bubbles: true }));
  assert.equal(document.querySelectorAll('#links .link').length, 1);
  assert.equal(calls.length, before);
});

test('salvar um novo link envia os dados em JSON para a API', async () => {
  const { document, calls, window } = await boot({ user: USER });
  document.querySelector('#new-link').click();
  assert.equal(document.querySelector('#link-dialog').hasAttribute('open'), true);
  document.querySelector('#link-url').value = 'https://craftinginterpreters.com';
  document.querySelector('#link-title').value = 'Crafting Interpreters';
  document.querySelector('#link-summary').value = 'Livro sobre interpretadores';
  document.querySelector('#link-status').value = 'Lendo';
  document.querySelector('#link-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  const post = calls.find((c) => c.path === '/api/links' && c.method === 'POST');
  assert.ok(post);
  assert.equal(post.body.url, 'https://craftinginterpreters.com');
  assert.equal(post.body.title, 'Crafting Interpreters');
  assert.equal(post.body.status, 'Lendo');
  assert.equal(typeof post.body.collection_id, 'number');
});

test('o rodapé mostra a chave única do trabalho', async () => {
  const { document } = await boot({ user: null });
  assert.match(document.querySelector('.footer').textContent, /E26-2A-9891-62E7-8734-428B/);
});
