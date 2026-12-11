'use strict';
const $ = (s) => document.querySelector(s);
const state = { user: null, products: [], cart: loadCart() };

function loadCart() {
  try { return JSON.parse(localStorage.getItem('cart') || '{}'); } catch { return {}; }
}
function saveCart() { try { localStorage.setItem('cart', JSON.stringify(state.cart)); } catch {} }

// Helper de DOM: cria elementos sem innerHTML (evita XSS).
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v);
  }
  for (const k of kids.flat()) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
const fmt = (n) => n.toLocaleString('pt-BR');
const fmtDate = (t) => new Date(t).toLocaleString('pt-BR');

async function api(path, opts = {}) {
  const res = await fetch(path, { credentials: 'same-origin', ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Erro inesperado.'), { status: res.status });
  return data;
}
function say(text, kind = '') { const m = $('#msg'); m.textContent = text; m.className = 'msg ' + kind; }

/* ---------- Sessão ---------- */
function renderSession() {
  const box = $('#session'); box.replaceChildren();
  if (!state.user) {
    box.append(h('a', { href: '/api/auth/login' }, h('button', { class: 'primary' }, 'Entrar com Discord')));
    return;
  }
  box.append(
    h('img', { src: state.user.avatar_url, alt: '' }),
    h('span', {}, state.user.username),
    h('span', { class: 'credits', title: 'Saldo' }, fmt(state.user.balance) + ' créditos'),
    h('button', { onclick: openOrders }, 'Pedidos'),
    h('button', { onclick: logout }, 'Sair'),
  );
}
async function logout() {
  await api('/api/auth/logout', { method: 'POST' });
  state.user = null; renderSession(); renderCart();
}

/* ---------- Catálogo e filtros ---------- */
function filtered() {
  const q = $('#q').value.trim().toLowerCase();
  const cat = $('#cat').value, max = Number($('#max').value), sort = $('#sort').value;
  let list = state.products.filter((p) =>
    (!q || (p.name + ' ' + p.description).toLowerCase().includes(q)) &&
    (!cat || p.category === cat) && p.price <= max);
  if (sort === 'asc') list.sort((a, b) => a.price - b.price);
  if (sort === 'desc') list.sort((a, b) => b.price - a.price);
  return list;
}
function renderGrid() {
  $('#maxOut').textContent = fmt(Number($('#max').value));
  const list = filtered(), grid = $('#grid'); grid.replaceChildren();
  if (!list.length) { grid.append(h('p', {}, 'Nenhum produto com esses filtros. Aumente o preço máximo ou limpe a busca.')); return; }
  for (const p of list) {
    const out = p.stock < 1;
    grid.append(h('article', { class: 'card' },
      h('div', { class: 'icon', 'aria-hidden': 'true' }, p.icon),
      h('h3', {}, p.name), h('p', {}, p.description),
      h('div', { class: 'row' },
        h('span', { class: 'price' }, fmt(p.price) + ' cr'),
        h('span', { class: 'stock' }, out ? 'Esgotado' : p.stock + ' em estoque')),
      h('button', { class: 'primary', onclick: () => addToCart(p.id) }, 'Adicionar ao carrinho')));
    if (out) grid.lastChild.querySelector('button').disabled = true;
  }
}
async function loadProducts() {
  const { products } = await api('/api/products');
  state.products = products;
  const cats = [...new Set(products.map((p) => p.category))];
  const sel = $('#cat'); sel.length = 1;
  cats.forEach((c) => sel.append(h('option', { value: c }, c)));
  const top = Math.max(...products.map((p) => p.price), 10);
  $('#max').max = Math.ceil(top / 10) * 10; $('#max').value = $('#max').max;
  renderGrid();
}

/* ---------- Carrinho ---------- */
const prod = (id) => state.products.find((p) => p.id === Number(id));
function addToCart(id) {
  const p = prod(id), cur = state.cart[id] || 0;
  if (cur >= p.stock) return say(`Só há ${p.stock} unidade(s) de "${p.name}".`, 'err');
  state.cart[id] = cur + 1; saveCart(); renderCart(); say(`"${p.name}" adicionado.`, 'ok');
}
function setQty(id, q) {
  const p = prod(id);
  if (q < 1) delete state.cart[id]; else state.cart[id] = Math.min(q, p.stock);
  saveCart(); renderCart();
}
function cartTotal() { return Object.entries(state.cart).reduce((s, [id, q]) => s + (prod(id)?.price || 0) * q, 0); }
function renderCart() {
  // Remove itens que deixaram de existir no catálogo.
  for (const id of Object.keys(state.cart)) if (!prod(id)) delete state.cart[id];
  const box = $('#cartItems'); box.replaceChildren();
  const entries = Object.entries(state.cart);
  $('#cartCount').textContent = entries.reduce((s, [, q]) => s + q, 0);
  if (!entries.length) box.append(h('p', {}, 'Carrinho vazio. Escolha algo no catálogo.'));
  for (const [id, q] of entries) {
    const p = prod(id);
    box.append(h('div', { class: 'line' },
      h('strong', {}, p.icon + ' ' + p.name), h('span', { class: 'price' }, fmt(p.price * q) + ' cr'),
      h('div', { class: 'qty' },
        h('button', { onclick: () => setQty(id, q - 1), 'aria-label': 'Diminuir' }, '−'), h('span', {}, q),
        h('button', { onclick: () => setQty(id, q + 1), 'aria-label': 'Aumentar' }, '+')),
      h('button', { onclick: () => setQty(id, 0) }, 'Remover')));
  }
  $('#cartTotal').textContent = fmt(cartTotal());
  $('#checkout').disabled = !entries.length;
}
async function checkout() {
  if (!state.user) { say('Entre com o Discord para comprar.', 'err'); return; }
  const btn = $('#checkout'); btn.disabled = true;
  try {
    const items = Object.entries(state.cart).map(([id, qty]) => ({ id: Number(id), qty }));
    const { receipt, balance } = await api('/api/checkout', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ items }),
    });
    state.cart = {}; saveCart(); state.user.balance = balance;
    $('#cart').hidden = true; renderSession(); showReceipt(receipt);
    await loadProducts(); renderCart();
  } catch (e) {
    say(e.message, 'err'); if (e.status === 401) { state.user = null; renderSession(); }
    await loadProducts(); renderCart();
  }
}

/* ---------- Recibos e histórico ---------- */
function orderBlock(o) {
  return h('div', { class: 'order' },
    h('strong', {}, 'Pedido ' + o.id.slice(0, 8)), h('div', {}, fmtDate(o.created_at)),
    h('ul', {}, o.items.map((i) => h('li', {}, `${i.qty}× ${i.name} — ${fmt(i.price * i.qty)} cr`))),
    h('div', { class: 'price' }, 'Total: ' + fmt(o.total) + ' créditos'));
}
function showReceipt(r) { $('#receiptBody').replaceChildren(orderBlock(r)); $('#receipt').showModal(); }
async function openOrders() {
  const body = $('#ordersBody'); body.replaceChildren('Carregando…'); $('#orders').showModal();
  try {
    const { orders } = await api('/api/orders');
    body.replaceChildren(...(orders.length ? orders.map(orderBlock) : [h('p', {}, 'Você ainda não fez compras.')]));
  } catch (e) { body.replaceChildren(e.message); }
}

/* ---------- Inicialização ---------- */
async function init() {
  ['q', 'cat', 'max', 'sort'].forEach((id) => $('#' + id).addEventListener('input', renderGrid));
  $('#cartBtn').onclick = () => { $('#cart').hidden = false; };
  $('#closeCart').onclick = () => { $('#cart').hidden = true; };
  $('#closeOrders').onclick = () => $('#orders').close();
  $('#closeReceipt').onclick = () => $('#receipt').close();
  $('#checkout').onclick = checkout;
  try { state.user = (await api('/api/me')).user; } catch {}
  renderSession();
  try { await loadProducts(); } catch (e) { say('Não foi possível carregar o catálogo: ' + e.message, 'err'); }
  renderCart();
}
init();
