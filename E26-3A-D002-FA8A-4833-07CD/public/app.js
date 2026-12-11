const CHAVE_PROJETO = "E26-3A-D002-FA8A-4833-07CD";

let currentUser = null;
let matchesCache = [];
let activeMatchId = null;

function setFeedback(msg, isError = false) {
  const el = document.getElementById("feedbackMessage");
  if (!el) return;
  el.textContent = msg || "";
  el.style.color = isError ? "#b91c1c" : "#0f172a";
}

function renderDiscordUser() {
  const textEl = document.getElementById("discordUserText");
  const avatarEl = document.getElementById("discordAvatar");
  const linkEl = document.getElementById("discordLoginLink");

  if (currentUser && currentUser.userId) {
    textEl.textContent = `${currentUser.username} (ID: ${currentUser.userId})`;
    if (avatarEl && currentUser.avatar) avatarEl.src = currentUser.avatar;
    if (linkEl) linkEl.removeAttribute("href");
  } else {
    textEl.textContent = "Entrar com Discord OAuth2";
    if (linkEl) linkEl.href = "/api/auth/discord";
  }
}

async function loadStatus() {
  const badge = document.getElementById("d1StatusBadge");
  try {
    const res = await fetch("/api/status");
    const data = await res.json();
    if (data.sessionUser) {
      currentUser = data.sessionUser;
      renderDiscordUser();
    }
    if (badge) {
      badge.textContent = data.d1Connected ? "D1 Conectado" : "D1 Offline";
      badge.classList.toggle("ok", Boolean(data.d1Connected));
    }
  } catch {
    if (badge) badge.textContent = "API indisponível";
  }
}

function renderBoard() {
  const grid = document.getElementById("boardGrid");
  const info = document.getElementById("activeMatchInfo");
  grid.innerHTML = "";

  const match = matchesCache.find((m) => m.id === activeMatchId);
  if (!match) {
    info.textContent = "Nenhuma partida selecionada. Crie ou selecione uma partida ao lado.";
    return;
  }

  const statusLabel = {
    in_progress: `Em andamento · Turno: ${match.current_turn}`,
    won_x: `Vitória de X (${match.player_x_name || match.player_x_id})`,
    won_o: `Vitória de O (${match.player_o_name || match.player_o_id})`,
    draw: "Empate",
  }[match.status] || match.status;

  info.textContent = `Partida ${match.id} (${match.mode}) · X: ${match.player_x_name || match.player_x_id} vs O: ${match.player_o_name || match.player_o_id} · ${statusLabel}`;

  const cells = (match.board || "---------").split("");
  cells.forEach((val, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cell-btn";
    btn.textContent = val === "-" ? "" : val;
    btn.disabled = match.status !== "in_progress" || val !== "-" || !currentUser;
    btn.addEventListener("click", () => handleMove(match.id, idx));
    grid.appendChild(btn);
  });
}

async function handleMove(matchId, cellIndex) {
  setFeedback("Validando jogada no servidor...");
  try {
    const res = await fetch(`/api/matches/${encodeURIComponent(matchId)}/move`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: currentUser?.userId,
        username: currentUser?.username,
        cellIndex,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setFeedback(data.error || "Jogada rejeitada.", true);
      return;
    }
    setFeedback("Jogada registrada no D1.");
    await Promise.all([loadMatches(), loadRanking()]);
  } catch {
    setFeedback("Falha de rede ao enviar jogada.", true);
  }
}

async function loadMatches() {
  const listEl = document.getElementById("matchesList");
  const query = currentUser?.userId ? `?userId=${encodeURIComponent(currentUser.userId)}` : "";
  try {
    const res = await fetch(`/api/matches${query}`);
    const data = await res.json();
    matchesCache = Array.isArray(data.matches) ? data.matches : [];
    listEl.innerHTML = "";

    if (matchesCache.length === 0) {
      listEl.innerHTML = '<li class="muted">Nenhuma partida encontrada ainda.</li>';
      renderBoard();
      return;
    }

    if (!activeMatchId || !matchesCache.some((m) => m.id === activeMatchId)) {
      activeMatchId = matchesCache[0].id;
    }

    matchesCache.forEach((m) => {
      const li = document.createElement("li");
      li.className = `match-item ${m.id === activeMatchId ? "active" : ""}`;
      li.innerHTML = `
        <div>
          <strong>${m.mode === "minimax" ? "vs Minimax" : "Assíncrona"}</strong> · <span class="muted">${m.id}</span><br>
          <span class="muted">${m.player_x_name || m.player_x_id} (X) vs ${m.player_o_name || m.player_o_id} (O)</span>
        </div>
        <span class="pill">${m.status}</span>
      `;
      li.addEventListener("click", () => {
        activeMatchId = m.id;
        renderMatchesList();
        renderBoard();
      });
      listEl.appendChild(li);
    });

    renderBoard();
  } catch {
    listEl.innerHTML = '<li class="muted">Erro ao carregar partidas.</li>';
  }
}

function renderMatchesList() {
  const items = document.querySelectorAll("#matchesList .match-item");
  items.forEach((el, idx) => {
    el.classList.toggle("active", matchesCache[idx]?.id === activeMatchId);
  });
}

async function loadRanking() {
  const tbody = document.getElementById("rankingBody");
  try {
    const res = await fetch("/api/ranking");
    const data = await res.json();
    const list = Array.isArray(data.ranking) ? data.ranking : [];
    tbody.innerHTML = "";

    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" class="muted">Sem jogadores no ranking ainda.</td></tr>';
      return;
    }

    list.forEach((row, index) => {
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>${index + 1}</td>
        <td>${row.username} <span class="muted">(${row.user_id})</span></td>
        <td><strong>${row.points}</strong></td>
        <td>${row.wins}</td>
        <td>${row.losses}</td>
        <td>${row.draws}</td>
      `;
      tbody.appendChild(tr);
    });
  } catch {
    tbody.innerHTML = '<tr><td colspan="6" class="muted">Erro ao carregar ranking.</td></tr>';
  }
}

document.getElementById("matchMode")?.addEventListener("change", (e) => {
  const oppField = document.getElementById("opponentField");
  oppField.classList.toggle("hidden", e.target.value !== "async_pvp");
});

document.getElementById("createMatchForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentUser?.userId) {
    setFeedback("Faça login com Discord OAuth2 antes de criar uma partida.", true);
    return;
  }

  const mode = document.getElementById("matchMode").value;
  const opponentId = document.getElementById("opponentIdInput").value.trim();

  setFeedback("Criando partida...");
  try {
    const res = await fetch("/api/matches", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: currentUser.userId,
        username: currentUser.username,
        avatar: currentUser.avatar,
        mode,
        opponentId,
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setFeedback(data.error || "Não foi possível criar a partida.", true);
      return;
    }
    activeMatchId = data.match.id;
    document.getElementById("opponentIdInput").value = "";
    setFeedback(`Partida ${data.match.id} criada.`);
    await loadMatches();
  } catch {
    setFeedback("Erro de conexão ao criar partida.", true);
  }
});

(async function init() {
  renderDiscordUser();
  await loadStatus();
  await Promise.all([loadMatches(), loadRanking()]);
  console.log("Chave de auditoria:", CHAVE_PROJETO);
})();
