'use strict';

const $ = (selector) => document.querySelector(selector);
const state = { user: null, users: [] };
const nodes = {
  account: $('#account'), loginPrompt: $('#login-prompt'), form: $('#kudos-form'),
  recipient: $('#recipient'), badge: $('#badge'), message: $('#message'), counter: $('#character-count'),
  formStatus: $('#form-status'), submit: $('#submit-kudos'), filter: $('#filter-form'),
  filterProfile: $('#filter-profile'), filterDirection: $('#filter-direction'),
  clearFilter: $('#filter-clear'), feed: $('#feed'), feedStatus: $('#feed-status'), feedCount: $('#feed-count')
};

async function request(path, options) {
  const response = await fetch(path, { credentials: 'same-origin', ...options });
  let data;
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) throw new Error(data.error || data.message || 'Não foi possível concluir a operação. Tente novamente.');
  return data;
}

function avatar(user) {
  if (user && user.avatar && /^https:\/\/cdn\.discordapp\.com\//.test(user.avatar)) {
    const image = document.createElement('img'); image.className = 'avatar'; image.src = user.avatar; image.alt = ''; image.loading = 'lazy';
    image.onerror = () => image.replaceWith(initialAvatar(user));
    return image;
  }
  return initialAvatar(user);
}
function initialAvatar(user) {
  const initial = document.createElement('span'); initial.className = 'avatar'; initial.setAttribute('aria-hidden', 'true');
  initial.textContent = (user?.username || '?').trim().charAt(0).toLocaleUpperCase('pt-BR') || '?'; return initial;
}
function addOption(select, value, label) {
  const option = document.createElement('option'); option.value = value; option.textContent = label; select.append(option);
}
function renderUsers() {
  const previousFilter = nodes.filterProfile.value;
  const previousRecipient = nodes.recipient.value;
  nodes.filterProfile.replaceChildren(); addOption(nodes.filterProfile, '', 'Todas as pessoas');
  nodes.recipient.replaceChildren(); addOption(nodes.recipient, '', 'Escolha uma pessoa');
  state.users.forEach((user) => {
    addOption(nodes.filterProfile, user.id, user.username);
    if (user.id !== state.user?.id) addOption(nodes.recipient, user.id, user.username);
  });
  nodes.filterProfile.value = previousFilter;
  nodes.recipient.value = previousRecipient;
}
function renderAccount() {
  if (!state.user) { nodes.loginPrompt.hidden = false; nodes.form.hidden = true; return; }
  nodes.loginPrompt.hidden = true; nodes.form.hidden = false;
  const wrap = document.createElement('div'); wrap.className = 'account-user';
  const name = document.createElement('span'); name.textContent = state.user.username;
  const logout = document.createElement('button'); logout.type = 'button'; logout.textContent = 'Sair';
  logout.addEventListener('click', async () => {
    logout.disabled = true;
    try { await request('/api/auth/logout', { method: 'POST' }); window.location.assign('/'); }
    catch (error) { logout.disabled = false; nodes.formStatus.textContent = error.message; nodes.formStatus.classList.add('error'); }
  });
  wrap.append(avatar(state.user), name, logout); nodes.account.replaceChildren(wrap);
}
function formatDate(value) {
  const date = new Date(value && !value.endsWith('Z') && !value.includes('T') ? value.replace(' ', 'T') + 'Z' : value);
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' }).format(date).replace('.', '');
}
function createCard(item) {
  const card = document.createElement('article'); card.className = 'kudos-card';
  const top = document.createElement('div'); top.className = 'card-top';
  const badge = document.createElement('span'); badge.className = 'badge'; badge.textContent = item.badge;
  const date = document.createElement('time'); date.className = 'card-date'; date.textContent = formatDate(item.created_at); if (item.created_at) date.dateTime = item.created_at;
  top.append(badge, date);
  const message = document.createElement('p'); message.className = 'card-message'; message.textContent = item.message;
  const people = document.createElement('div'); people.className = 'card-people';
  const peopleText = document.createElement('div'); peopleText.className = 'card-people-text';
  const sender = document.createElement('strong'); sender.textContent = item.sender?.username || 'Pessoa';
  const recipient = document.createElement('strong'); recipient.textContent = item.recipient?.username || 'Pessoa';
  peopleText.append(sender, document.createTextNode(' reconheceu '), recipient);
  people.append(avatar(item.recipient), peopleText); card.append(top, message, people); return card;
}
async function loadFeed() {
  nodes.feedStatus.hidden = false; nodes.feedStatus.classList.remove('error'); nodes.feedStatus.textContent = 'Carregando o mural...'; nodes.feed.replaceChildren(); nodes.feedCount.textContent = '';
  const params = new URLSearchParams();
  if (nodes.filterProfile.value) { params.set('user_id', nodes.filterProfile.value); params.set('direction', nodes.filterDirection.value); }
  try {
    const data = await request('/api/kudos' + (params.size ? '?' + params.toString() : ''));
    const kudos = Array.isArray(data.kudos) ? data.kudos : [];
    nodes.feedCount.textContent = kudos.length + (kudos.length === 1 ? ' reconhecimento' : ' reconhecimentos');
    if (!kudos.length) { nodes.feedStatus.textContent = nodes.filterProfile.value ? 'Nenhum reconhecimento encontrado para este filtro.' : 'Ainda não há reconhecimentos. Que tal começar?'; return; }
    nodes.feedStatus.hidden = true; nodes.feed.replaceChildren(...kudos.map(createCard));
  } catch (error) { nodes.feedStatus.classList.add('error'); nodes.feedStatus.textContent = 'Não foi possível carregar o mural. Atualize a página para tentar novamente.'; }
}
async function initialize() {
  try {
    const [me, people] = await Promise.all([request('/api/me'), request('/api/users')]);
    state.user = me.user || null; state.users = Array.isArray(people.users) ? people.users : [];
    renderAccount(); renderUsers();
  } catch (error) {
    nodes.loginPrompt.querySelector('p').textContent = 'Não foi possível carregar os dados de acesso. Atualize a página para tentar novamente.';
  }
  await loadFeed();
}
nodes.message.addEventListener('input', () => { nodes.counter.textContent = nodes.message.value.length + '/280'; });
nodes.filter.addEventListener('submit', (event) => { event.preventDefault(); loadFeed(); });
nodes.clearFilter.addEventListener('click', () => { nodes.filter.reset(); loadFeed(); });
nodes.form.addEventListener('submit', async (event) => {
  event.preventDefault(); nodes.formStatus.classList.remove('error'); nodes.formStatus.textContent = '';
  const message = nodes.message.value.trim();
  if (!message) { nodes.formStatus.textContent = 'Escreva uma mensagem antes de publicar.'; nodes.formStatus.classList.add('error'); return; }
  nodes.submit.disabled = true; nodes.submit.textContent = 'Publicando...';
  try {
    await request('/api/kudos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ recipient_id: nodes.recipient.value, badge: nodes.badge.value, message }) });
    nodes.form.reset(); nodes.counter.textContent = '0/280'; nodes.formStatus.textContent = 'Reconhecimento publicado!'; await loadFeed();
  } catch (error) { nodes.formStatus.textContent = error.message; nodes.formStatus.classList.add('error'); }
  finally { nodes.submit.disabled = false; nodes.submit.textContent = 'Publicar reconhecimento ↗'; }
});
initialize();
