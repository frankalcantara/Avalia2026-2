const STATUS_KEYS = { 'Para Ler': 'ler', Lendo: 'lendo', Concluído: 'concluido' };
const STATUS_LIST = ['Para Ler', 'Lendo', 'Concluído'];
const LOGIN_ERRORS = {
  negado: 'Você cancelou o login com o Discord. Clique em Entrar com Discord para tentar de novo.',
  estado: 'Não foi possível confirmar o login por segurança. Tente entrar de novo.',
  token: 'O Discord não aceitou o login. Tente entrar de novo.',
  perfil: 'Não foi possível ler seu perfil do Discord. Tente entrar de novo.',
};

const state = {
  user: null,
  tab: 'library',
  collections: [],
  links: [],
  collectionId: null,
  status: '',
  search: '',
  trails: [],
  trail: null,
};

const $ = (selector) => document.querySelector(selector);

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) {
      continue;
    }
    if (key === 'class') {
      node.className = value;
    } else if (key === 'text') {
      node.textContent = value;
    } else if (key.startsWith('on')) {
      node.addEventListener(key.slice(2), value);
    } else {
      node.setAttribute(key, value === true ? '' : String(value));
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) {
      continue;
    }
    node.append(child);
  }
  return node;
}

function safeHref(url) {
  return /^https?:\/\//i.test(url) ? url : '#';
}

function domainOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function formatDate(ms) {
  return new Date(ms).toLocaleDateString('pt-BR');
}

let bannerTimer;
function showBanner(message) {
  const banner = $('#banner');
  banner.textContent = message;
  banner.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => {
    banner.hidden = true;
  }, 8000);
}

async function api(path, options = {}) {
  const init = { method: options.method || 'GET', headers: {}, credentials: 'same-origin' };
  if (options.body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }
  const response = await fetch(path, init);
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    if (response.status === 401 && state.user) {
      state.user = null;
      state.collections = [];
      state.links = [];
      showBanner('Sua sessão expirou. Entre com o Discord de novo.');
      render();
    }
    const error = new Error((data && data.error) || 'Algo deu errado. Tente novamente.');
    error.status = response.status;
    throw error;
  }
  return data;
}

async function loadCollections() {
  const data = await api('/api/collections');
  state.collections = data.collections;
  if (state.collectionId !== null && !state.collections.some((c) => c.id === state.collectionId)) {
    state.collectionId = null;
  }
}

async function loadLinks() {
  const params = new URLSearchParams();
  if (state.collectionId !== null) {
    params.set('collection_id', state.collectionId);
  }
  if (state.status) {
    params.set('status', state.status);
  }
  const query = params.toString();
  const data = await api('/api/links' + (query ? '?' + query : ''));
  state.links = data.links;
}

async function loadTrails() {
  try {
    const data = await api('/api/public/collections');
    state.trails = data.collections;
  } catch {
    state.trails = [];
  }
}

async function refresh() {
  try {
    await loadCollections();
    await loadLinks();
  } catch (error) {
    showBanner(error.message);
  }
  render();
}

function render() {
  const loggedIn = Boolean(state.user);
  $('#hero').hidden = loggedIn;
  $('#tabs').hidden = !loggedIn;
  $('#user').hidden = !loggedIn;
  $('#view-library').hidden = !(loggedIn && state.tab === 'library');
  $('#view-public').hidden = loggedIn && state.tab !== 'public';
  if (loggedIn) {
    $('#user-avatar').src = state.user.avatar_url;
    $('#user-name').textContent = state.user.username;
    for (const tab of document.querySelectorAll('.tab')) {
      if (tab.dataset.tab === state.tab) {
        tab.setAttribute('aria-current', 'page');
      } else {
        tab.removeAttribute('aria-current');
      }
    }
    renderCollections();
    renderFilter();
    renderLinks();
  }
  renderPublic();
}

function renderFilter() {
  for (const button of document.querySelectorAll('#status-filter button')) {
    button.setAttribute('aria-pressed', String(button.dataset.status === state.status));
  }
}

function progress(done, total) {
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  const fill = el('span', { class: 'bar-fill' });
  fill.style.width = percent + '%';
  return el('span', { class: 'bar', 'aria-hidden': 'true' }, fill);
}

function renderCollections() {
  const list = $('#collections');
  const totalLinks = state.collections.reduce((sum, c) => sum + c.total, 0);
  const totalDone = state.collections.reduce((sum, c) => sum + c.done, 0);

  const allRow = el(
    'li',
    { class: 'collection-row' + (state.collectionId === null ? ' active' : '') },
    el(
      'button',
      {
        type: 'button',
        class: 'collection-select',
        'aria-pressed': String(state.collectionId === null),
        onclick: () => selectCollection(null),
      },
      el('span', { class: 'collection-name', text: 'Todas as coleções' }),
      el('span', { class: 'collection-meta', text: `${totalDone} de ${totalLinks} concluídos` }),
      progress(totalDone, totalLinks)
    )
  );

  const rows = state.collections.map((collection) =>
    el(
      'li',
      { class: 'collection-row' + (state.collectionId === collection.id ? ' active' : '') },
      el(
        'button',
        {
          type: 'button',
          class: 'collection-select',
          'aria-pressed': String(state.collectionId === collection.id),
          onclick: () => selectCollection(collection.id),
        },
        el('span', { class: 'collection-name', text: collection.name }),
        el('span', {
          class: 'collection-meta',
          text: `${collection.done} de ${collection.total} concluídos${collection.is_public ? ', pública' : ''}`,
        }),
        progress(collection.done, collection.total)
      ),
      el('button', {
        type: 'button',
        class: 'collection-edit',
        text: 'Editar',
        'aria-label': `Editar a coleção ${collection.name}`,
        onclick: () => openCollectionDialog(collection),
      })
    )
  );

  list.replaceChildren(allRow, ...rows);
}

async function selectCollection(id) {
  state.collectionId = id;
  await refresh();
}

function visibleLinks() {
  const term = state.search.trim().toLowerCase();
  if (!term) {
    return state.links;
  }
  return state.links.filter((link) =>
    [link.title, link.summary, domainOf(link.url)].some((text) => text.toLowerCase().includes(term))
  );
}

function statusControl(link) {
  return el(
    'div',
    { class: 'seg', role: 'group', 'aria-label': `Status de leitura de ${link.title}` },
    STATUS_LIST.map((status) =>
      el('button', {
        type: 'button',
        'data-status': status,
        'aria-pressed': String(link.status === status),
        text: status,
        onclick: () => changeStatus(link, status),
      })
    )
  );
}

function linkItem(link) {
  const collection = state.collections.find((c) => c.id === link.collection_id);
  return el(
    'li',
    { class: 'link status-' + STATUS_KEYS[link.status] },
    el(
      'div',
      { class: 'link-main' },
      el('a', {
        class: 'link-title',
        href: safeHref(link.url),
        target: '_blank',
        rel: 'noopener noreferrer',
        text: link.title,
      }),
      el('span', { class: 'link-domain', text: domainOf(link.url) }),
      link.summary ? el('p', { class: 'link-summary', text: link.summary }) : null,
      el(
        'div',
        { class: 'link-meta' },
        collection && state.collectionId === null ? el('span', { class: 'chip', text: collection.name }) : null,
        el('span', { text: 'Atualizado em ' + formatDate(link.updated_at) })
      )
    ),
    el(
      'div',
      { class: 'link-side' },
      statusControl(link),
      el(
        'div',
        { class: 'link-actions' },
        el('button', {
          type: 'button',
          class: 'btn small',
          text: 'Editar',
          'aria-label': `Editar o link ${link.title}`,
          onclick: () => openLinkDialog(link),
        }),
        el('button', {
          type: 'button',
          class: 'btn small danger',
          text: 'Excluir',
          'aria-label': `Excluir o link ${link.title}`,
          onclick: () => removeLink(link),
        })
      )
    )
  );
}

function renderLinks() {
  const items = visibleLinks();
  const list = $('#links');
  const note = $('#result-note');
  const filtered = state.collectionId !== null || state.status !== '' || state.search.trim() !== '';

  if (items.length === 0) {
    note.textContent = '';
    list.replaceChildren(
      el('li', {
        class: 'empty',
        text: filtered
          ? 'Nenhum link encontrado com esses filtros. Troque o status, a coleção ou a busca.'
          : 'Você ainda não salvou nenhum link. Use Novo link para guardar o primeiro.',
      })
    );
    return;
  }
  note.textContent = items.length === 1 ? '1 link' : `${items.length} links`;
  list.replaceChildren(...items.map(linkItem));
}

async function changeStatus(link, status) {
  if (link.status === status) {
    return;
  }
  try {
    await api('/api/links/' + link.id, { method: 'PATCH', body: { status } });
    await refresh();
  } catch (error) {
    showBanner(error.message);
  }
}

async function removeLink(link) {
  if (!window.confirm(`Excluir o link "${link.title}"?`)) {
    return;
  }
  try {
    await api('/api/links/' + link.id, { method: 'DELETE' });
    await refresh();
  } catch (error) {
    showBanner(error.message);
  }
}

function openLinkDialog(link) {
  if (state.collections.length === 0) {
    showBanner('Crie uma coleção antes de salvar links.');
    openCollectionDialog(null);
    return;
  }
  const select = $('#link-collection');
  select.replaceChildren(...state.collections.map((c) => el('option', { value: c.id, text: c.name })));
  $('#link-dialog-title').textContent = link ? 'Editar link' : 'Novo link';
  $('#link-id').value = link ? link.id : '';
  $('#link-url').value = link ? link.url : '';
  $('#link-title').value = link ? link.title : '';
  $('#link-summary').value = link ? link.summary : '';
  const defaultCollection = link ? link.collection_id : (state.collectionId ?? state.collections[0].id);
  select.value = String(defaultCollection);
  $('#link-status').value = link ? link.status : 'Para Ler';
  $('#link-error').textContent = '';
  $('#link-dialog').showModal();
  $('#link-url').focus();
}

async function submitLink(event) {
  event.preventDefault();
  const id = $('#link-id').value;
  const body = {
    url: $('#link-url').value,
    title: $('#link-title').value,
    summary: $('#link-summary').value,
    collection_id: Number($('#link-collection').value),
    status: $('#link-status').value,
  };
  const save = $('#link-save');
  save.disabled = true;
  try {
    if (id) {
      await api('/api/links/' + id, { method: 'PATCH', body });
    } else {
      await api('/api/links', { method: 'POST', body });
    }
    $('#link-dialog').close();
    await refresh();
  } catch (error) {
    $('#link-error').textContent = error.message;
  } finally {
    save.disabled = false;
  }
}

function openCollectionDialog(collection) {
  $('#collection-dialog-title').textContent = collection ? 'Editar coleção' : 'Nova coleção';
  $('#collection-id').value = collection ? collection.id : '';
  $('#collection-name').value = collection ? collection.name : '';
  $('#collection-public').checked = collection ? Boolean(collection.is_public) : false;
  $('#collection-delete').hidden = !collection;
  $('#collection-error').textContent = '';
  $('#collection-dialog').showModal();
  $('#collection-name').focus();
}

async function submitCollection(event) {
  event.preventDefault();
  const id = $('#collection-id').value;
  const body = { name: $('#collection-name').value, is_public: $('#collection-public').checked };
  const save = $('#collection-save');
  save.disabled = true;
  try {
    if (id) {
      await api('/api/collections/' + id, { method: 'PATCH', body });
    } else {
      await api('/api/collections', { method: 'POST', body });
    }
    $('#collection-dialog').close();
    await Promise.all([refresh(), loadTrails()]);
    render();
  } catch (error) {
    $('#collection-error').textContent = error.message;
  } finally {
    save.disabled = false;
  }
}

async function deleteCollection() {
  const id = $('#collection-id').value;
  const collection = state.collections.find((c) => String(c.id) === id);
  const name = collection ? collection.name : 'esta coleção';
  if (!window.confirm(`Excluir a coleção "${name}" e todos os links dentro dela?`)) {
    return;
  }
  try {
    await api('/api/collections/' + id, { method: 'DELETE' });
    $('#collection-dialog').close();
    await Promise.all([refresh(), loadTrails()]);
    render();
  } catch (error) {
    $('#collection-error').textContent = error.message;
  }
}

function ownerLine(name, avatarUrl) {
  return el(
    'span',
    { class: 'owner' },
    el('img', { src: avatarUrl, alt: '', width: 24, height: 24 }),
    el('span', { text: 'por ' + name })
  );
}

function renderPublic() {
  const list = $('#public-list');
  const detail = $('#public-detail');
  if (state.trail) {
    list.hidden = true;
    detail.hidden = false;
    const { collection, links } = state.trail;
    detail.replaceChildren(
      el('button', {
        type: 'button',
        class: 'btn small',
        text: 'Voltar para as trilhas',
        onclick: () => {
          state.trail = null;
          renderPublic();
        },
      }),
      el('h2', { text: collection.name }),
      ownerLine(collection.owner_name, collection.owner_avatar_url),
      links.length === 0
        ? el('p', { class: 'empty', text: 'Esta trilha ainda não tem links.' })
        : el(
            'ol',
            { class: 'trail-steps' },
            links.map((link) =>
              el(
                'li',
                {},
                el('a', {
                  class: 'link-title',
                  href: safeHref(link.url),
                  target: '_blank',
                  rel: 'noopener noreferrer',
                  text: link.title,
                }),
                el('span', { class: 'link-domain', text: domainOf(link.url) }),
                link.summary ? el('p', { class: 'link-summary', text: link.summary }) : null
              )
            )
          )
    );
    return;
  }
  list.hidden = false;
  detail.hidden = true;
  const grid = $('#public-grid');
  if (state.trails.length === 0) {
    grid.replaceChildren(
      el('li', {
        class: 'empty',
        text: 'Ainda não há trilhas públicas. Torne uma das suas coleções pública para aparecer aqui.',
      })
    );
    return;
  }
  grid.replaceChildren(
    ...state.trails.map((trail) =>
      el(
        'li',
        {},
        el(
          'button',
          { type: 'button', class: 'trail-card', onclick: () => openTrail(trail.id) },
          el('strong', { text: trail.name }),
          ownerLine(trail.owner_name, trail.owner_avatar_url),
          el('span', { class: 'collection-meta', text: trail.total === 1 ? '1 link' : `${trail.total} links` })
        )
      )
    )
  );
}

async function openTrail(id) {
  try {
    state.trail = await api('/api/public/collections/' + id);
    renderPublic();
    window.scrollTo(0, 0);
  } catch (error) {
    showBanner(error.message);
    await loadTrails();
    renderPublic();
  }
}

async function logout() {
  try {
    await api('/api/auth/logout', { method: 'POST' });
  } catch {
    showBanner('Não foi possível sair agora. Tente de novo.');
    return;
  }
  state.user = null;
  state.collections = [];
  state.links = [];
  state.collectionId = null;
  state.status = '';
  state.search = '';
  state.trail = null;
  render();
}

function bindStatic() {
  for (const tab of document.querySelectorAll('.tab')) {
    tab.addEventListener('click', () => {
      state.tab = tab.dataset.tab;
      state.trail = null;
      if (state.tab === 'public') {
        loadTrails().then(render);
      }
      render();
    });
  }
  for (const button of document.querySelectorAll('#status-filter button')) {
    button.addEventListener('click', async () => {
      state.status = button.dataset.status;
      await refresh();
    });
  }
  $('#search').addEventListener('input', (event) => {
    state.search = event.target.value;
    renderLinks();
  });
  $('#logout').addEventListener('click', logout);
  $('#new-link').addEventListener('click', () => openLinkDialog(null));
  $('#new-collection').addEventListener('click', () => openCollectionDialog(null));
  $('#link-form').addEventListener('submit', submitLink);
  $('#link-cancel').addEventListener('click', () => $('#link-dialog').close());
  $('#collection-form').addEventListener('submit', submitCollection);
  $('#collection-cancel').addEventListener('click', () => $('#collection-dialog').close());
  $('#collection-delete').addEventListener('click', deleteCollection);
}

function readLoginError() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('erro');
  if (code) {
    showBanner(LOGIN_ERRORS[code] || 'Não foi possível entrar. Tente de novo.');
    window.history.replaceState(null, '', '/');
  }
}

async function init() {
  bindStatic();
  readLoginError();
  try {
    const data = await api('/api/me');
    state.user = data.user;
  } catch {
    state.user = null;
  }
  const tasks = [loadTrails()];
  if (state.user) {
    tasks.push(loadCollections().then(loadLinks));
  }
  try {
    await Promise.all(tasks);
  } catch (error) {
    showBanner(error.message);
  }
  render();
}

init();
