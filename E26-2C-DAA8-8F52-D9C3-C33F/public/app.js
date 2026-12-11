const $ = s => document.querySelector(s);
const RANK = { absent: 1, present: 2, correct: 3 };
let S = null, cur = '', busy = false, statsTimer = null;
const keys = {};

async function api(path, opt) {
  const r = await fetch(path, opt);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Erro de rede.'), { status: r.status });
  return d;
}
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 2400); }
function shake(row) { row.classList.remove('shake'); void row.offsetWidth; row.classList.add('shake'); }

function buildBoard() {
  const b = $('#board'); b.replaceChildren();
  for (let r = 0; r < 6; r++) { const row = el('div', 'row'); for (let c = 0; c < 5; c++) row.append(el('div', 'tile')); b.append(row); }
}
function mkKey(label, k, wide) {
  const b = el('button', 'key' + (wide ? ' wide' : ''), label);
  b.type = 'button'; keys[k] = b; b.addEventListener('click', () => press(k)); return b;
}
function buildKeyboard() {
  const kb = $('#keyboard'); kb.replaceChildren();
  ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM'].forEach((line, i) => {
    const row = el('div', 'krow');
    if (i === 2) row.append(mkKey('Enter', 'Enter', true));
    for (const ch of line) row.append(mkKey(ch, ch));
    if (i === 2) row.append(mkKey('Apagar', 'Backspace', true));
    kb.append(row);
  });
}
const rowEl = i => $('#board').children[i];
function drawCurrent() {
  const row = rowEl(S.guesses.length); if (!row) return;
  [...row.children].forEach((t, i) => { t.textContent = cur[i] || ''; t.className = 'tile' + (cur[i] ? ' filled' : ''); });
}
function paintRow(i, word, result, animate) {
  [...rowEl(i).children].forEach((t, c) => {
    t.textContent = word[c]; t.className = 'tile ' + result[c];
    t.style.setProperty('--d', animate ? c * 300 + 'ms' : '0ms');
  });
  setTimeout(() => result.forEach((s, c) => {
    const k = keys[word[c]];
    if (k && RANK[s] > (k.rank || 0)) { k.rank = RANK[s]; k.className = 'key ' + s; }
  }), animate ? 1500 : 0);
}
function press(k) {
  if (busy || !S || S.status !== 'playing') return;
  if (k === 'Enter') return submit();
  if (k === 'Backspace') cur = cur.slice(0, -1);
  else if (/^[A-Z]$/.test(k) && cur.length < 5) cur += k;
  drawCurrent();
}
async function submit() {
  const i = S.guesses.length, row = rowEl(i);
  if (cur.length < 5) { shake(row); return toast('Faltam letras.'); }
  busy = true;
  try {
    const d = await api('/api/guess', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ word: cur }) });
    S.guesses.push({ word: cur, result: d.result });
    S.status = d.status; S.stats = d.stats; if (d.answer) S.answer = d.answer;
    paintRow(i, cur, d.result, true);
    cur = '';
    if (d.status !== 'playing') setTimeout(() => { toast(d.status === 'won' ? 'Você acertou!' : 'A palavra era ' + d.answer); showStats(); }, 1900);
  } catch (e) {
    if (e.status === 401) return location.reload();
    shake(row); toast(e.message);
  } finally { busy = false; }
}
function updateStatsCountdown(node) {
  const now = Date.now();
  const brasiliaNow = new Date(now - 3 * 60 * 60 * 1000);
  const nextMidnight = Date.UTC(brasiliaNow.getUTCFullYear(), brasiliaNow.getUTCMonth(), brasiliaNow.getUTCDate() + 1, 3);
  const seconds = Math.max(0, Math.ceil((nextMidnight - now) / 1000));
  const hours = String(Math.floor(seconds / 3600)).padStart(2, '0');
  const minutes = String(Math.floor(seconds % 3600 / 60)).padStart(2, '0');
  const remainingSeconds = String(seconds % 60).padStart(2, '0');
  node.textContent = `Próxima palavra em ${hours}:${minutes}:${remainingSeconds}`;
}
function stopStatsCountdown() {
  if (statsTimer !== null) { clearInterval(statsTimer); statsTimer = null; }
}
function showStats() {
  const d = $('#stats'), s = S.stats; d.replaceChildren();
  d.append(el('h2', '', 'Estatísticas'));
  const n = el('div', 'nums');
  [['Jogos', s.played], ['Vitórias', s.won], ['Sequência', s.streak], ['Melhor', s.best]].forEach(([l, v]) => { const x = el('div'); x.append(el('b', '', v), l); n.append(x); });
  d.append(n, el('h3', '', 'Vitórias por número de tentativas'));
  const max = Math.max(1, ...s.dist);
  s.dist.forEach((v, i) => { const b = el('div', 'bar'); const f = el('i', '', v); f.style.width = Math.max(8, v / max * 85) + '%'; b.append(el('span', '', i + 1), f); d.append(b); });
  const countdown = el('p');
  d.append(countdown);
  const c = el('button', 'sm', 'Fechar'); c.addEventListener('click', () => d.close()); d.append(c);
  if (!d.open) d.showModal();
  stopStatsCountdown();
  updateStatsCountdown(countdown);
  statsTimer = setInterval(() => updateStatsCountdown(countdown), 1000);
}
$('#stats').addEventListener('close', stopStatsCountdown);
function showUser() {
  const w = $('#who'); w.replaceChildren();
  const img = el('img'); img.src = S.user.avatar; img.alt = ''; img.width = 28; img.height = 28;
  const st = el('button', 'sm', 'Estatísticas'); st.addEventListener('click', showStats);
  const out = el('button', 'sm', 'Sair'); out.addEventListener('click', async () => { await fetch('/api/auth/logout', { method: 'POST' }); location.reload(); });
  w.append(img, el('span', '', S.user.name), st, out);
}
async function init() {
  try { S = await api('/api/state'); }
  catch (e) { if (e.status === 401) $('#login').hidden = false; else toast(e.message); return; }
  buildBoard(); buildKeyboard(); showUser();
  S.guesses.forEach((g, i) => paintRow(i, g.word, g.result, false));
  $('#game').hidden = false;
  if (S.status === 'playing') drawCurrent();
  else toast(S.status === 'won' ? 'Você já acertou hoje. Volte amanhã.' : 'A palavra era ' + S.answer);
}
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || $('#stats').open) return;
  if (e.key === 'Enter') { e.preventDefault(); press('Enter'); }
  else if (e.key === 'Backspace') press('Backspace');
  else if (/^[a-zA-Z]$/.test(e.key)) press(e.key.toUpperCase());
});
init();
