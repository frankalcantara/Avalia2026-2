const CHAVE_PROJETO = "E26-2A-5AC5-425F-D241-A521";

const state = {
  user: null,
  rooms: [],
  selectedRoomId: null,
  tracks: [],
  loading: false,
};

const el = {
  loginLink: document.getElementById("discordLoginLink"),
  userMenu: document.getElementById("userMenu"),
  avatar: document.getElementById("discordAvatar"),
  username: document.getElementById("discordUsername"),
  logout: document.getElementById("logoutBtn"),
  rooms: document.getElementById("roomsList"),
  openRoom: document.getElementById("openRoomDialog"),
  roomDialog: document.getElementById("roomDialog"),
  closeRoom: document.getElementById("closeRoomDialog"),
  cancelRoom: document.getElementById("cancelRoomDialog"),
  roomForm: document.getElementById("roomForm"),
  roomName: document.getElementById("roomName"),
  roomDescriptionInput: document.getElementById("roomDescriptionInput"),
  createRoomSubmit: document.getElementById("createRoomSubmit"),
  roomTitle: document.getElementById("roomTitle"),
  roomEyebrow: document.getElementById("roomEyebrow"),
  roomDescription: document.getElementById("roomDescription"),
  trackCount: document.getElementById("trackCount"),
  trackCountValue: document.getElementById("trackCountValue"),
  trackFormCard: document.getElementById("trackFormCard"),
  trackForm: document.getElementById("trackForm"),
  trackTitle: document.getElementById("trackTitle"),
  trackGenre: document.getElementById("trackGenre"),
  trackUrl: document.getElementById("trackUrl"),
  loginCallout: document.getElementById("loginCallout"),
  tracks: document.getElementById("tracksList"),
  rankingStatus: document.getElementById("rankingStatus"),
  toasts: document.getElementById("toastRegion"),
};

function toast(message, type = "info") {
  const item = document.createElement("div");
  item.className = `toast ${type}`;
  item.textContent = message;
  el.toasts.appendChild(item);
  setTimeout(() => item.remove(), 4600);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    ...options,
  });
  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }
  if (!response.ok) {
    const error = new Error(data?.error?.message || `Erro HTTP ${response.status}`);
    error.status = response.status;
    error.code = data?.error?.code;
    throw error;
  }
  return data;
}

function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = value == null ? "" : String(value);
  return span.innerHTML;
}

async function loadSession() {
  try {
    const data = await api("/api/me");
    state.user = data.user;
  } catch (error) {
    state.user = null;
  }
  renderSession();
}

function renderSession() {
  if (state.user) {
    el.loginLink.hidden = true;
    el.userMenu.hidden = false;
    el.username.textContent = state.user.username;
    el.avatar.src = state.user.avatar || "https://cdn.discordapp.com/embed/avatars/0.png";
    el.avatar.alt = `Avatar de ${state.user.username}`;
  } else {
    el.loginLink.hidden = false;
    el.userMenu.hidden = true;
  }
  el.trackFormCard.hidden = !state.user || !state.selectedRoomId;
  el.loginCallout.hidden = Boolean(state.user) || !state.selectedRoomId;
  if (state.tracks.length || state.selectedRoomId) {
    renderTracks();
  }
}

async function loadRooms(preferredId = null) {
  el.rooms.innerHTML = '<div class="loading-row"><span class="spinner"></span> Carregando salas…</div>';
  try {
    const data = await api("/api/rooms?limit=100");
    state.rooms = data.rooms || [];
    renderRooms();

    if (preferredId) {
      await selectRoom(preferredId);
    } else if (!state.selectedRoomId && state.rooms.length) {
      await selectRoom(state.rooms[0].id);
    } else if (state.selectedRoomId) {
      await selectRoom(state.selectedRoomId);
    } else {
      el.roomTitle.textContent = "Selecione uma sala";
      el.roomDescription.textContent = "Escolha uma sala para ver e participar da playlist.";
      el.trackCount.hidden = true;
      el.rankingStatus.textContent = "Aguardando uma sala";
      renderEmptyTracks("Nenhuma sala selecionada", "As faixas aparecerão aqui em ordem de aprovação.");
    }
  } catch (error) {
    el.rooms.innerHTML = '<div class="empty-state"><h3>Não foi possível carregar as salas</h3><p></p></div>';
    toast(error.message, "error");
  }
}

function renderRooms() {
  if (!state.rooms.length) {
    el.rooms.innerHTML = '<div class="empty-state"><div class="empty-icon">＋</div><h3>Crie a primeira sala</h3><p>Salas temáticas organizam a fila.</p></div>';
    return;
  }

  el.rooms.innerHTML = state.rooms.map((room) => `
    <button class="room-button${room.id === state.selectedRoomId ? " active" : ""}" type="button" data-room-id="${room.id}">
      <span class="room-art" aria-hidden="true">♪</span>
      <span class="room-copy">
        <strong>${escapeHtml(room.name)}</strong>
        <small>${escapeHtml(room.creator_username)} · ${Number(room.track_count)} faixa${Number(room.track_count) === 1 ? "" : "s"}</small>
      </span>
      <span class="room-track-count">${Number(room.track_count)}</span>
    </button>
  `).join("");
}

async function selectRoom(roomId) {
  state.selectedRoomId = Number(roomId);
  const room = state.rooms.find((item) => item.id === state.selectedRoomId);
  if (room) {
    el.roomTitle.textContent = room.name;
    el.roomDescription.textContent = room.description || "Sem descrição definida para esta sala.";
  }
  el.trackCount.hidden = false;
  el.trackCountValue.textContent = room ? String(room.track_count) : "0";
  el.rankingStatus.textContent = "Carregando ranking…";
  el.tracks.innerHTML = '<div class="loading-row"><span class="spinner"></span> Carregando faixas…</div>';
  renderRooms();
  renderSession();

  try {
    const data = await api(`/api/rooms/${state.selectedRoomId}/tracks`);
    state.tracks = data.tracks || [];
    el.trackCountValue.textContent = String(state.tracks.length);
    el.rankingStatus.textContent = `${state.tracks.length} faixa${state.tracks.length === 1 ? "" : "s"} no ranking`;
    renderTracks();
  } catch (error) {
    state.tracks = [];
    el.rankingStatus.textContent = "Não foi possível carregar";
    renderEmptyTracks("Falha ao carregar o ranking", error.message);
    toast(error.message, "error");
  }
}

function providerLabel(provider) {
  return {
    youtube: "YouTube",
    spotify: "Spotify",
    soundcloud: "SoundCloud",
  }[provider] || provider;
}

function renderTracks() {
  if (!state.tracks.length) {
    renderEmptyTracks("A fila está vazia", state.user ? "Seja o primeiro a adicionar uma faixa." : "Entre no Discord para sugerir a primeira faixa.");
    return;
  }

  el.tracks.innerHTML = state.tracks.map((track, index) => {
    const provider = escapeHtml(track.provider);
    const title = escapeHtml(track.title);
    const genre = escapeHtml(track.genre);
    const author = escapeHtml(track.author_username);
    const score = Number(track.score);
    const upvotes = Number(track.upvotes);
    const downvotes = Number(track.downvotes);
    const userVote = state.user ? Number(track.user_vote || 0) : 0;
    const link = escapeHtml(track.url);

    return `
      <article class="track-card${index === 0 ? " rank-first" : ""}" data-track-id="${track.id}">
        <div class="rank-number">${index === 0 ? "TOP" : String(index + 1).padStart(2, "0")}</div>
        <a class="provider-art ${provider}" href="${link}" target="_blank" rel="noopener noreferrer" title="Abrir no ${providerLabel(track.provider)}" aria-label="Abrir ${title} no ${providerLabel(track.provider)}">${escapeHtml(providerLabel(track.provider).slice(0, 2).toUpperCase())}</a>
        <div class="track-info">
          <strong><a href="${link}" target="_blank" rel="noopener noreferrer" style="color:inherit;text-decoration:none">${title}</a></strong>
          <span>${genre} · por ${author}</span>
          <small>${providerLabel(track.provider)} · ${upvotes} positivo${upvotes === 1 ? "" : "s"} · ${downvotes} negativo${downvotes === 1 ? "" : "s"}</small>
        </div>
        <div class="track-actions" aria-label="Votos para ${title}">
          <button class="vote-button up${userVote === 1 ? " active" : ""}" type="button" data-vote="1" data-track-id="${track.id}" ${state.user ? "" : "disabled"} title="Voto positivo">▲</button>
          <div class="score-box"><strong>${score > 0 ? "+" : ""}${score}</strong><small>saldo</small></div>
          <button class="vote-button down${userVote === -1 ? " active" : ""}" type="button" data-vote="-1" data-track-id="${track.id}" ${state.user ? "" : "disabled"} title="Voto negativo">▼</button>
        </div>
      </article>
    `;
  }).join("");
}

function renderEmptyTracks(title, message) {
  el.tracks.innerHTML = `
    <div class="empty-state">
      <div class="empty-icon" aria-hidden="true">♪</div>
      <h3>${escapeHtml(title)}</h3>
      <p>${escapeHtml(message)}</p>
    </div>
  `;
}

async function createRoom(event) {
  event.preventDefault();
  const name = el.roomName.value.trim();
  const description = el.roomDescriptionInput.value.trim();
  if (!name) {
    toast("Informe o nome da sala.", "error");
    return;
  }

  el.createRoomSubmit.disabled = true;
  el.createRoomSubmit.textContent = "Criando…";
  try {
    const data = await api("/api/rooms", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, description }),
    });
    el.roomDialog.close();
    el.roomForm.reset();
    toast("Sala criada com sucesso.", "success");
    await loadRooms(data.room.id);
  } catch (error) {
    toast(error.message, "error");
  } finally {
    el.createRoomSubmit.disabled = false;
    el.createRoomSubmit.textContent = "Criar sala";
  }
}

async function createTrack(event) {
  event.preventDefault();
  if (!state.selectedRoomId) return;

  const submit = el.trackForm.querySelector("button[type='submit']");
  submit.disabled = true;
  submit.textContent = "Adicionando…";
  try {
    await api(`/api/rooms/${state.selectedRoomId}/tracks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: el.trackTitle.value.trim(),
        genre: el.trackGenre.value.trim(),
        url: el.trackUrl.value.trim(),
      }),
    });
    el.trackForm.reset();
    toast("Faixa adicionada ao ranking.", "success");
    await selectRoom(state.selectedRoomId);
    await loadRooms(state.selectedRoomId);
  } catch (error) {
    toast(error.message, "error");
  } finally {
    submit.disabled = false;
    submit.textContent = "Adicionar faixa";
  }
}

async function vote(trackId, value, button) {
  if (!state.user) {
    toast("Entre com o Discord para votar.", "info");
    return;
  }
  const card = button.closest(".track-card");
  card.querySelectorAll(".vote-button").forEach((item) => item.disabled = true);
  try {
    await api(`/api/tracks/${trackId}/vote`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value }),
    });
    await selectRoom(state.selectedRoomId);
    toast(value === 1 ? "Voto positivo registrado." : "Voto negativo registrado.", "success");
  } catch (error) {
    toast(error.message, "error");
  }
}

async function logout() {
  el.logout.disabled = true;
  try {
    await api("/api/auth/logout", {
      method: "POST",
    });
    state.user = null;
    renderSession();
    await loadRooms(state.selectedRoomId);
    toast("Você saiu da sua sessão Discord.", "success");
  } catch (error) {
    toast(error.message, "error");
  } finally {
    el.logout.disabled = false;
  }
}

el.rooms.addEventListener("click", (event) => {
  const button = event.target.closest("[data-room-id]");
  if (button) selectRoom(Number(button.dataset.roomId));
});

el.tracks.addEventListener("click", (event) => {
  const button = event.target.closest("[data-vote]");
  if (button) vote(Number(button.dataset.trackId), Number(button.dataset.vote), button);
});

el.openRoom.addEventListener("click", () => {
  if (!state.user) {
    toast("Entre com o Discord para criar uma sala.", "info");
    window.location.href = "/api/auth/discord";
    return;
  }
  el.roomDialog.showModal();
  setTimeout(() => el.roomName.focus(), 0);
});

el.closeRoom.addEventListener("click", () => el.roomDialog.close());
el.cancelRoom.addEventListener("click", () => el.roomDialog.close());
el.roomForm.addEventListener("submit", createRoom);
el.trackForm.addEventListener("submit", createTrack);
el.logout.addEventListener("click", logout);

const url = new URL(window.location.href);
if (url.searchParams.has("login")) {
  toast("Login realizado com sucesso.", "success");
  url.searchParams.delete("login");
  history.replaceState({}, "", url.pathname + url.search + url.hash);
}
if (url.searchParams.has("auth_error")) {
  toast(`Falha no login Discord: ${url.searchParams.get("auth_error")}`, "error");
  url.searchParams.delete("auth_error");
  history.replaceState({}, "", url.pathname + url.search + url.hash);
}

async function initialize() {
  await loadSession();
  await loadRooms();
}

initialize();
