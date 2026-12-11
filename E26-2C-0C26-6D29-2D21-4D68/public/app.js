import { renderMarkdown } from './markdown.js';
const $ = (s) => document.querySelector(s);
const st = { q: '', tag: '', cur: { id: null, title: '', content: '', tags: [] } };

function el(tag, cls = '', text = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
const say = (msg, isErr) => { const s = $('#status'); s.textContent = msg; s.className = isErr ? 'err' : ''; };
function showLogin() { $('#login').hidden = false; $('#app').hidden = true; $('#user').hidden = true; }

async function api(path, opt = {}) {
  const r = await fetch('/api' + path, { ...opt, headers: { 'Content-Type': 'application/json' }, body: opt.body && JSON.stringify(opt.body) });
  const d = await r.json().catch(() => ({}));
  if (r.status === 401) { showLogin(); throw new Error(d.error || 'Sessão expirada.'); }
  if (!r.ok) throw new Error(d.error || 'Erro ' + r.status);
  return d;
}

async function refresh() {
  const p = new URLSearchParams();
  if (st.q) p.set('q', st.q);
  if (st.tag) p.set('tag', st.tag);
  const [notes, tags] = await Promise.all([api('/notes?' + p), api('/tags')]);
  renderList(notes); renderTags(tags);
}

function renderList(notes) {
  const ul = $('#list'); ul.replaceChildren();
  if (!notes.length) { ul.append(el('li', 'empty', st.q || st.tag ? 'Nenhuma nota com esse filtro.' : 'Nenhuma nota ainda. Clique em Nova nota.')); return; }
  for (const n of notes) {
    const li = el('li', n.id === st.cur.id ? 'active' : '');
    li.append(el('strong', '', n.title), el('small', '', new Date(n.updated_at.replace(' ', 'T') + 'Z').toLocaleDateString('pt-BR')));
    if (n.tags) li.append(el('small', '', n.tags.split(',').map((t) => '#' + t).join(' ')));
    li.onclick = () => openNote(n.id);
    ul.append(li);
  }
}

function renderTags(tags) {
  const box = $('#tags'); box.replaceChildren();
  const all = el('button', 'chip' + (st.tag ? '' : ' on'), 'todas'); all.onclick = () => setTag(''); box.append(all);
  for (const t of tags) {
    const b = el('button', 'chip' + (st.tag === t.tag ? ' on' : ''), `#${t.tag} (${t.c})`);
    b.onclick = () => setTag(t.tag); box.append(b);
  }
}
function setTag(t) { st.tag = t; refresh().catch((e) => say(e.message, true)); }

const preview = () => { $('#out').innerHTML = renderMarkdown($('#src').value); };
function renderChips() {
  const box = $('#chips'); box.replaceChildren();
  for (const t of st.cur.tags) {
    const b = el('button', 'chip on', `#${t} ×`); b.title = 'Remover tag';
    b.onclick = () => { st.cur.tags = st.cur.tags.filter((x) => x !== t); renderChips(); };
    box.append(b);
  }
}
function paint() {
  $('#title').value = st.cur.title; $('#src').value = st.cur.content;
  renderChips(); preview(); $('#del').hidden = !st.cur.id; say('');
}
function blank() { st.cur = { id: null, title: '', content: '', tags: [] }; paint(); }
async function openNote(id) {
  try { st.cur = await api('/notes/' + id); paint(); await refresh(); } catch (e) { say(e.message, true); }
}

async function save() {
  const body = { title: $('#title').value, content: $('#src').value, tags: st.cur.tags };
  try {
    if (st.cur.id) await api('/notes/' + st.cur.id, { method: 'PUT', body });
    else st.cur.id = (await api('/notes', { method: 'POST', body })).id;
    $('#del').hidden = false; await refresh(); say('Nota salva na nuvem.');
  } catch (e) { say(e.message, true); }
}
async function remove() {
  if (!st.cur.id || !confirm('Excluir esta nota definitivamente?')) return;
  try { await api('/notes/' + st.cur.id, { method: 'DELETE' }); blank(); await refresh(); say('Nota excluída.'); }
  catch (e) { say(e.message, true); }
}

$('#src').addEventListener('input', preview);
$('#save').onclick = save; $('#del').onclick = remove; $('#new').onclick = blank;
$('#logout').onclick = async () => { await fetch('/api/auth/logout', { method: 'POST' }); location.reload(); };
let timer;
$('#q').addEventListener('input', (e) => {
  clearTimeout(timer);
  timer = setTimeout(() => { st.q = e.target.value.trim(); refresh().catch((x) => say(x.message, true)); }, 250);
});
$('#taginput').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ',') return;
  e.preventDefault();
  const v = e.target.value.trim().toLowerCase().replace(/^#/, '');
  if (v && !st.cur.tags.includes(v)) { st.cur.tags.push(v); renderChips(); }
  e.target.value = '';
});
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's' && !$('#app').hidden) { e.preventDefault(); save(); } });

(async () => {
  try {
    const u = await api('/me');
    $('#avatar').src = u.avatarUrl; $('#uname').textContent = u.name;
    $('#user').hidden = false; $('#app').hidden = false;
    blank(); await refresh();
  } catch { showLogin(); }
})();
