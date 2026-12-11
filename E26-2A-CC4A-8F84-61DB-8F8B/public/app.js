/* ==========================================================================
 * Batalha Naval Tático — public/app.js
 *
 * Script clássico (defer), dentro de um IIFE, sem top-level await.
 *
 * Regras do projeto:
 *  - nenhum framework de UI;
 *  - DOM montado com createElement / cloneNode + <template>;
 *  - nenhuma escrita direta de marcação nem avaliação dinâmica de código;
 *  - nenhuma identidade enviada no corpo da requisição (a sessão é HttpOnly);
 *  - a frota do oponente nunca é renderizada;
 *  - o cliente apenas reflete o que o backend autoriza.
 * ========================================================================== */
(function () {
  "use strict";

  /* ----------------------------------------------------------- constantes */

  const BOARD_SIZE = 10;
  const COL_LETTERS = "ABCDEFGHIJ";
  const GAME_POLL_MS = 3000;
  const LOBBY_POLL_MS = 10000;
  const REQUEST_TIMEOUT_MS = 10000;
  const TOAST_MS = 5200;

  const SHIP_SPEC = Object.freeze([
    { kind: "porta_avioes", label: "Porta-aviões", size: 5 },
    { kind: "encouracado", label: "Encouraçado", size: 4 },
    { kind: "cruzador", label: "Cruzador", size: 3 },
    { kind: "submarino", label: "Submarino", size: 3 },
    { kind: "destroyer", label: "Destroyer", size: 2 },
  ]);

  const SHIP_SIZE = Object.create(null);
  const SHIP_LABEL = Object.create(null);
  for (const spec of SHIP_SPEC) {
    SHIP_SIZE[spec.kind] = spec.size;
    SHIP_LABEL[spec.kind] = spec.label;
  }

  const STATUS_LABEL = Object.freeze({
    waiting: "Aguardando",
    placing: "Posicionamento",
    playing: "Em combate",
    finished: "Encerrada",
    abandoned: "Abandonada",
  });

  const RESULT_LABEL = Object.freeze({
    agua: "Água",
    acerto: "Acerto",
    afundado: "Navio afundado",
  });

  const AUTH_ERROR_TEXT = Object.freeze({
    state_invalid: "Sua tentativa de login expirou antes de terminar. Tente entrar novamente.",
    auth_failed: "O Discord não confirmou sua identidade. Tente entrar novamente.",
    unavailable: "O login está indisponível no momento (servidor ou Discord). Tente em instantes.",
  });

  const CELL_CLASS = Object.freeze({
    empty: "cell",
    ship: "cell is-ship",
    hit: "cell is-hit",
    miss: "cell is-miss",
    sunk: "cell is-sunk",
    unknown: "cell is-unknown",
  });

  /* --------------------------------------------------------------- estado */

  const State = {
    user: null,
    stats: { wins: 0, losses: 0, games: 0 },
    d1Down: false,
    bootError: null,
    route: { name: "boot", gameId: null },
    routeToken: 0,
    screenKey: "",
    ui: null,
    game: null,
    gameToken: 0,
    placement: null,
    shotInFlight: false,
    lobbyToken: 0,
    gameTimer: null,
    lobbyTimer: null,
    lastTurn: null,
    lastYourTurn: null,
    lastAnimatedTurn: null,
    battleTab: "mine",
    focusScoreboard: false,
    rendering: false,
  };

  /* ------------------------------------------------------------- utilidades */

  const main = document.getElementById("mainContent");
  const appHeader = document.getElementById("appHeader");

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function q(root, name) {
    return root ? root.querySelector('[data-el="' + name + '"]') : null;
  }

  function mount(templateId) {
    const tpl = document.getElementById(templateId);
    if (!tpl || !tpl.content || !tpl.content.firstElementChild) {
      throw new Error("Template ausente: " + templateId);
    }
    const node = tpl.content.firstElementChild.cloneNode(true);
    main.replaceChildren(node);
    const region = document.getElementById("liveRegion");
    if (region) region.textContent = "";
    return node;
  }

  function focusHeading() {
    if (window.scrollY) window.scrollTo({ top: 0, behavior: "auto" });
    const heading = main.querySelector(".screen-title");
    if (heading) heading.focus({ preventScroll: true });
  }

  function coordLabel(row, col) {
    return COL_LETTERS.charAt(col) + String(row + 1);
  }

  function cellLabel(row, col, stateText) {
    return (
      "Linha " + (row + 1) +
      ", coluna " + (col + 1) +
      " (" + coordLabel(row, col) + "), " +
      stateText
    );
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function shipCells(orientation, size, row, col) {
    const cells = [];
    for (let i = 0; i < size; i += 1) {
      const r = orientation === "V" ? row + i : row;
      const c = orientation === "H" ? col + i : col;
      if (r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE) cells.push([r, c]);
    }
    return cells;
  }

  function relativeTime(iso) {
    const parsed = Date.parse(String(iso || ""));
    if (!Number.isFinite(parsed)) return "";
    const diff = Date.now() - parsed;
    if (diff < 0) return "agora";
    if (diff < 60000) return "agora há pouco";
    const minutes = Math.floor(diff / 60000);
    if (minutes < 60) return "há " + minutes + " min";
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return "há " + hours + " h";
    return "há " + Math.floor(hours / 24) + " d";
  }

  /* -------------------------------------------------------------- anúncios */

  function announce(text) {
    const region = document.getElementById("liveRegion");
    if (!region) return;
    region.textContent = "";
    window.requestAnimationFrame(() => {
      region.textContent = String(text || "");
    });
  }

  function showToast(message, kind) {
    const host = document.getElementById("toastHost");
    if (!host) return;
    const tone = kind || "info";
    const node = el("div", "toast toast-" + tone, message);
    node.setAttribute("role", tone === "error" ? "alert" : "status");
    host.appendChild(node);
    while (host.children.length > 3) host.removeChild(host.firstElementChild);
    window.setTimeout(() => {
      node.classList.add("is-out");
      window.setTimeout(() => {
        if (node.parentNode) node.parentNode.removeChild(node);
      }, 220);
    }, TOAST_MS);
  }

  function setBanner(text) {
    const banner = document.getElementById("globalBanner");
    if (!banner) return;
    if (!text) {
      banner.hidden = true;
      banner.textContent = "";
      return;
    }
    banner.textContent = String(text);
    banner.hidden = false;
  }

  /* ------------------------------------------------------------------ api */

  function ApiError(code, status, message) {
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.message = message;
  }
  ApiError.prototype = Object.create(Error.prototype);

  function fallbackMessage(status, code) {
    if (code === "UNAUTHENTICATED") return "Sua sessão expirou. Entre novamente.";
    if (code === "DB_UNAVAILABLE") return "Banco de dados indisponível. Tente novamente.";
    if (status === 403) return "Requisição recusada por segurança. Recarregue a página.";
    if (status === 404) return "Não encontrado.";
    if (status === 405) return "Ação não permitida.";
    if (status === 413) return "O conteúdo enviado é grande demais.";
    if (status === 429) return "Muitas ações em pouco tempo. Aguarde alguns segundos.";
    if (status >= 500) return "O servidor falhou ao processar a ação. Tente novamente.";
    return "Não foi possível concluir a ação.";
  }

  async function api(path, options) {
    const opts = options || {};
    const method = opts.method || "GET";
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    const init = {
      method,
      credentials: "same-origin",
      signal: controller.signal,
      headers: { Accept: "application/json" },
      cache: "no-store",
    };

    if (opts.body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(opts.body);
    }

    let response;
    try {
      response = await fetch(path, init);
    } catch (error) {
      window.clearTimeout(timer);
      if (error && error.name === "AbortError") {
        throw new ApiError("TIMEOUT", 0, "O servidor demorou demais para responder. Tente novamente.");
      }
      throw new ApiError("NETWORK", 0, "Falha de conexão com o servidor. Verifique sua rede.");
    }
    window.clearTimeout(timer);

    let text = "";
    try {
      text = await response.text();
    } catch (error) {
      text = "";
    }

    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (error) {
        data = null;
      }
    }

    if (!response.ok) {
      const payload = data && data.error ? data.error : null;
      const code = payload && payload.code ? String(payload.code) : "HTTP_" + response.status;
      const message = payload && payload.message ? String(payload.message) : fallbackMessage(response.status, code);
      if (response.status === 401) forceUnauthenticated();
      throw new ApiError(code, response.status, message);
    }

    return data && typeof data === "object" ? data : {};
  }

  /* ---------------------------------------------------------------- modal */

  function confirmDialog(config) {
    const cfg = config || {};
    return new Promise((resolve) => {
      const dialog = document.getElementById("confirmDialog");
      if (!dialog || typeof dialog.showModal !== "function") {
        resolve(window.confirm(cfg.message || "Confirmar?"));
        return;
      }
      const titleEl = document.getElementById("confirmTitle");
      const messageEl = document.getElementById("confirmMessage");
      const okEl = document.getElementById("confirmOk");

      titleEl.textContent = cfg.title || "Confirmar";
      messageEl.textContent = cfg.message || "";
      okEl.textContent = cfg.confirmLabel || "Confirmar";
      okEl.className = cfg.tone === "primary" ? "btn btn-primary" : "btn btn-danger";
      dialog.returnValue = "";

      const onClose = () => {
        dialog.removeEventListener("close", onClose);
        resolve(dialog.returnValue === "ok");
      };
      dialog.addEventListener("close", onClose);
      try {
        dialog.showModal();
      } catch (error) {
        dialog.removeEventListener("close", onClose);
        resolve(window.confirm(cfg.message || "Confirmar?"));
      }
    });
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (error) {
      /* cai no fallback */
    }
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "readonly");
      area.className = "sr-clip";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch (error) {
      return false;
    }
  }

  /* --------------------------------------------------------------- header */

  const avatarFallbackText = (function () {
    let current = "";
    return {
      set(text) {
        current = text;
      },
      get() {
        return current;
      },
    };
  })();

  function pluralizePt(count, singular, plural) {
    return String(count) + " " + (count === 1 ? singular : plural);
  }

  // O "J" do cabeçalho espelha o placar: partidas FINALIZADAS (= vitórias +
  // derrotas). `stats.games` é o total de partidas do jogador (qualquer
  // status) e aparece somente no texto acessível (title/aria-label).
  function renderProfileStats(statsEl) {
    const stats = State.stats || {};

    const winsRaw = Number(stats.wins);
    const lossesRaw = Number(stats.losses);
    const wins = Number.isFinite(winsRaw) && winsRaw > 0 ? Math.floor(winsRaw) : 0;
    const losses = Number.isFinite(lossesRaw) && lossesRaw > 0 ? Math.floor(lossesRaw) : 0;
    const finished = wins + losses;

    const totalRaw = Number(stats.games);
    const hasTotal =
      stats.games !== null &&
      stats.games !== undefined &&
      stats.games !== "" &&
      Number.isFinite(totalRaw) &&
      totalRaw >= 0;
    const total = hasTotal ? Math.max(Math.floor(totalRaw), finished) : finished;

    statsEl.textContent = wins + "V · " + losses + "D · " + finished + "J";

    const parts = [
      pluralizePt(wins, "vitória", "vitórias"),
      pluralizePt(losses, "derrota", "derrotas"),
      pluralizePt(finished, "partida finalizada", "partidas finalizadas"),
    ];
    let label = parts.join(", ");
    label += hasTotal
      ? " de " + pluralizePt(total, "partida", "partidas") + " no total"
      : ", total de partidas indisponível";
    statsEl.setAttribute("title", label);
    statsEl.setAttribute("aria-label", label);
  }

  function renderHeader() {
    if (!State.user) {
      appHeader.hidden = true;
      return;
    }
    appHeader.hidden = false;

    const nameEl = document.getElementById("profileName");
    const idEl = document.getElementById("profileUserId");
    const statsEl = document.getElementById("profileStats");
    const img = document.getElementById("profileAvatar");
    const fallback = document.getElementById("profileAvatarFallback");

    nameEl.textContent = State.user.username;
    idEl.textContent = State.user.user_id;
    renderProfileStats(statsEl);

    const initial = String(State.user.username || "?").trim().charAt(0) || "?";
    avatarFallbackText.set(initial);
    fallback.textContent = initial;

    img.alt = "";
    if (State.user.avatar) {
      img.hidden = false;
      fallback.hidden = true;
      img.addEventListener("error", onAvatarError);
      img.src = State.user.avatar;
    } else {
      img.removeAttribute("src");
      img.hidden = true;
      fallback.hidden = false;
    }
  }

  function onAvatarError(event) {
    const img = event.currentTarget;
    img.removeEventListener("error", onAvatarError);
    img.hidden = true;
    const fallback = document.getElementById("profileAvatarFallback");
    if (fallback) {
      fallback.textContent = avatarFallbackText.get() || "?";
      fallback.hidden = false;
    }
  }

  function avatarNode(avatarUrl, fallbackLetter, className) {
    if (avatarUrl) {
      const img = document.createElement("img");
      img.className = "avatar-xs";
      img.alt = "";
      img.width = 24;
      img.height = 24;
      img.loading = "lazy";
      img.addEventListener("error", () => {
        const span = el("span", "avatar-xs-fallback", fallbackLetter);
        if (img.parentNode) img.parentNode.replaceChild(span, img);
      });
      img.src = avatarUrl;
      return img;
    }
    return el("span", className || "avatar-xs-fallback", fallbackLetter);
  }

  async function loadMe() {
    try {
      const data = await api("/api/me");
      const user = data && data.user ? data.user : null;
      if (!user) {
        State.bootError = "O servidor não devolveu o perfil do jogador.";
        return false;
      }
      State.user = {
        user_id: String(user.user_id),
        username: String(user.username || "Jogador"),
        avatar: user.avatar ? String(user.avatar) : null,
      };
      const stats = data.stats || {};
      State.stats = {
        wins: Number(stats.wins || 0),
        losses: Number(stats.losses || 0),
        games: Number(stats.games || 0),
      };
      State.bootError = null;
      return true;
    } catch (error) {
      if (error.status === 401) return false;
      State.bootError = error.message || "Não foi possível carregar seu perfil.";
      return false;
    }
  }

  async function checkStatus() {
    try {
      const data = await api("/api/status");
      State.d1Down = data && data.d1Connected === false;
    } catch (error) {
      State.d1Down = false;
    }
    if (State.d1Down) {
      setBanner("Banco de dados indisponível no momento. Algumas ações podem falhar até o servidor se recuperar.");
    }
  }

  /* ---------------------------------------------------------------- login */

  function renderLogin() {
    State.screenKey = "login";
    State.game = null;
    State.placement = null;
    State.ui = null;
    stopAllPolling();
    appHeader.hidden = true;

    const root = mount("tpl-login");
    const errorEl = document.getElementById("loginError");

    const params = new URLSearchParams(window.location.search);
    const reason = params.get("auth_error");
    if (reason) {
      const text = AUTH_ERROR_TEXT[reason] || "Não foi possível concluir o login. Tente novamente.";
      errorEl.textContent = text;
      errorEl.hidden = false;
      announce(text);
    } else {
      errorEl.hidden = true;
    }

    if (window.location.search) {
      const clean = window.location.pathname + (window.location.hash || "");
      window.history.replaceState(null, "", clean);
    }

    const cta = root.querySelector("#loginCta");
    if (cta) cta.focus();

    if (State.d1Down) {
      setBanner("Servidor sem banco de dados. O login pode falhar até o D1 voltar.");
    }
  }

  function forceUnauthenticated() {
    if (State.screenKey === "login") return;
    stopAllPolling();
    State.user = null;
    State.game = null;
    State.placement = null;
    State.ui = null;
    State.route = { name: "lobby", gameId: null };
    appHeader.hidden = true;
    renderLogin();
    showToast("Sua sessão terminou. Entre com o Discord para continuar.", "warn");
  }

  /* -------------------------------------------------------------- roteador */

  function parseHash() {
    const raw = String(window.location.hash || "").replace(/^#/, "");
    if (!raw || raw === "/") return { name: "lobby", gameId: null };
    const match = raw.match(/^\/game\/([1-9][0-9]{0,14})$/);
    if (match) return { name: "game", gameId: match[1] };
    return { name: "lobby", gameId: null };
  }

  function onHashChange() {
    const hash = window.location.hash || "";
    if (hash && hash.charAt(0) === "#" && hash.indexOf("#/") !== 0) return;
    void handleRoute();
  }

  async function handleRoute() {
    if (!State.user) return;
    const token = ++State.routeToken;
    stopAllPolling();

    const next = parseHash();
    State.route = next;
    State.screenKey = "";
    State.ui = null;
    State.game = null;
    State.placement = null;
    State.battleTab = "mine";
    State.lastTurn = null;
    State.lastYourTurn = null;
    State.lastAnimatedTurn = null;
    State.shotInFlight = false;

    if (next.name === "lobby") {
      State.screenKey = "lobby";
      buildLobby();
      startLobbyPolling();
      return;
    }

    await loadGame(next.gameId, token, true);
  }

  async function loadGame(gameId, token, initial) {
    let data;
    try {
      data = await api("/api/games/" + encodeURIComponent(gameId));
    } catch (error) {
      if (error.status === 401) return;
      if (token !== undefined && token !== State.routeToken) return;
      if (error.code === "GAME_NOT_FOUND") {
        renderErrorScreen("Partida não encontrada. Ela pode ter sido encerrada ou você não participa dela.", false);
        return;
      }
      renderErrorScreen(error.message || "Não foi possível carregar a partida.", true);
      return;
    }

    if (token !== undefined && token !== State.routeToken) return;

    State.game = data;
    preparePlacement(data);
    renderGame();
    if (initial) focusHeading();
    syncPolling();
  }

  async function refreshGame(options) {
    const opts = options || {};
    const gameId = State.route.gameId;
    if (!gameId || State.route.name !== "game") return;

    const token = State.routeToken;
    const previous = State.game;

    let data;
    try {
      data = await api("/api/games/" + encodeURIComponent(gameId));
    } catch (error) {
      if (error.status === 401) return;
      if (token !== State.routeToken) return;
      if (error.code === "GAME_NOT_FOUND") {
        stopAllPolling();
        renderErrorScreen("Partida não encontrada. Ela pode ter sido encerrada.", false);
        return;
      }
      if (!opts.silent) showToast(error.message || "Falha ao atualizar a partida.", "error");
      return;
    }

    if (token !== State.routeToken) return;
    State.game = data;
    preparePlacement(data);
    renderGame();
    syncPolling();

    if (previous && data && previous.game && data.game) {
      if (previous.game.status !== "playing" && data.game.status === "playing") {
        announce("A frota do oponente está pronta. O combate começou.");
      }
    }
  }

  /* ---------------------------------------------------------------- polling */

  function stopGamePolling() {
    if (State.gameTimer !== null) {
      window.clearInterval(State.gameTimer);
      State.gameTimer = null;
    }
  }

  function stopLobbyPolling() {
    if (State.lobbyTimer !== null) {
      window.clearInterval(State.lobbyTimer);
      State.lobbyTimer = null;
    }
  }

  function stopAllPolling() {
    stopGamePolling();
    stopLobbyPolling();
  }

  function startGamePolling() {
    stopGamePolling();
    State.gameTimer = window.setInterval(() => {
      if (document.hidden) return;
      if (State.route.name !== "game") return;
      void refreshGame({ silent: true });
    }, GAME_POLL_MS);
  }

  function startLobbyPolling() {
    stopLobbyPolling();
    State.lobbyTimer = window.setInterval(() => {
      if (document.hidden) return;
      if (State.route.name !== "lobby") return;
      void loadLobbyData({ silent: true });
    }, LOBBY_POLL_MS);
  }

  function syncPolling() {
    if (State.route.name === "lobby") {
      stopGamePolling();
      if (State.lobbyTimer === null) startLobbyPolling();
      return;
    }
    const status = State.game && State.game.game ? State.game.game.status : null;
    const active = status === "waiting" || status === "placing" || status === "playing";
    if (State.route.name === "game" && active) {
      if (State.gameTimer === null) startGamePolling();
    } else {
      stopGamePolling();
    }
  }

  function onVisibilityChange() {
    if (document.hidden) return;
    if (State.route.name === "game") void refreshGame({ silent: true });
  }

  /* --------------------------------------------------------------- delegação */

  function onMainClick(event) {
    const trigger = event.target.closest("[data-action]");
    if (!trigger) return;
    const action = trigger.getAttribute("data-action");
    handleAction(action, trigger, event);
  }

  function onMainSubmit(event) {
    const form = event.target.closest('form[data-action="join-form"]');
    if (!form) return;
    event.preventDefault();
    const input = form.querySelector('input[name="code"]');
    const code = String(input ? input.value : "").trim().toUpperCase();
    void joinByCode(code);
  }

  /* --------------------------------------------------------------- lobby */

  let lobbyUi = null;

  function buildLobby() {
    const root = mount("tpl-lobby");
    lobbyUi = {
      root,
      openList: q(root, "openList"),
      openEmpty: q(root, "openEmpty"),
      myGames: q(root, "myGames"),
      myEmpty: q(root, "myEmpty"),
      scoreBody: q(root, "scoreBody"),
      scoreEmpty: q(root, "scoreEmpty"),
      scoreCard: q(root, "scoreCard"),
      codeInput: root.querySelector("#joinCodeInput"),
    };
    State.ui = { kind: "lobby", lobby: lobbyUi };
    focusHeading();
    void loadLobbyData({ initial: true });
  }

  async function loadLobbyData(options) {
    const opts = options || {};
    const ui = lobbyUi;
    if (!ui) return;
    if (State.route.name !== "lobby") return;

    const token = ++State.lobbyToken;
    const results = await Promise.allSettled([
      api("/api/games/open"),
      api("/api/games"),
      api("/api/scoreboard?limit=10"),
    ]);
    if (token !== State.lobbyToken) return;
    if (State.route.name !== "lobby" || lobbyUi !== ui) return;

    applyOpenGames(ui, results[0]);
    applyMyGames(ui, results[1]);
    applyScoreboard(ui, results[2]);

    if (opts.initial && State.focusScoreboard) {
      State.focusScoreboard = false;
      const card = ui.scoreCard;
      if (card) {
        card.scrollIntoView({ block: "center" });
        card.focus();
      }
    }
  }

  function emptyState(node, message, isError) {
    if (!node) return;
    node.textContent = String(message || "");
    node.classList.toggle("is-error", Boolean(isError));
    node.hidden = false;
  }

  function applyOpenGames(ui, result) {
    if (!ui.openList) return;
    ui.openList.replaceChildren();

    if (result.status !== "fulfilled") {
      const error = result.reason || {};
      emptyState(ui.openEmpty, error.message || "Não foi possível listar as partidas abertas.", true);
      return;
    }

    const games = Array.isArray(result.value.games) ? result.value.games : [];
    if (!games.length) {
      emptyState(ui.openEmpty, "Nenhuma partida aberta agora. Crie uma e convide alguém.", false);
      return;
    }

    if (ui.openEmpty) ui.openEmpty.hidden = true;
    const fragment = document.createDocumentFragment();
    for (const game of games) {
      const li = el("li", "open-item");
      const wrap = el("div", "open-item-main");
      wrap.appendChild(el("span", "game-code", String(game.code || "")));
      wrap.appendChild(el("span", "open-host", "de " + String(game.hostUsername || "jogador")));
      wrap.appendChild(el("span", "open-time", relativeTime(game.createdAt)));
      li.appendChild(wrap);

      const button = el("button", "btn btn-primary btn-sm", "Entrar");
      button.type = "button";
      button.dataset.action = "join-open";
      button.dataset.code = String(game.code || "");
      button.setAttribute(
        "aria-label",
        "Entrar na partida " + String(game.code || "") + " de " + String(game.hostUsername || "jogador"),
      );
      li.appendChild(button);
      fragment.appendChild(li);
    }
    ui.openList.appendChild(fragment);
  }

  function gameCard(game) {
    const li = el("li", "game-item");
    const wrap = el("div", "game-item-main");
    wrap.appendChild(el("span", "game-code", String(game.code || "")));

    const status = String(game.status || "");
    wrap.appendChild(el("span", "badge badge-" + status, STATUS_LABEL[status] || status));

    if (game.opponentUsername) {
      wrap.appendChild(el("span", "game-opp", "vs " + String(game.opponentUsername)));
    }
    if (status === "playing" && game.yourTurn) {
      wrap.appendChild(el("span", "badge badge-turn", "sua vez"));
    }

    li.appendChild(wrap);

    const link = el("a", "btn btn-secondary btn-sm", "Abrir");
    link.setAttribute("href", "#/game/" + String(game.id));
    link.setAttribute(
      "aria-label",
      "Abrir partida " + String(game.code || "") + " — " + (STATUS_LABEL[status] || status),
    );
    li.appendChild(link);
    return li;
  }

  function applyMyGames(ui, result) {
    if (!ui.myGames) return;
    ui.myGames.replaceChildren();

    if (result.status !== "fulfilled") {
      const error = result.reason || {};
      emptyState(ui.myEmpty, error.message || "Não foi possível listar suas partidas.", true);
      return;
    }

    const games = Array.isArray(result.value.games) ? result.value.games : [];
    if (!games.length) {
      emptyState(ui.myEmpty, "Você ainda não tem partidas. Crie uma ou entre em uma partida aberta.", false);
      return;
    }

    if (ui.myEmpty) ui.myEmpty.hidden = true;
    const fragment = document.createDocumentFragment();
    for (const game of games) fragment.appendChild(gameCard(game));
    ui.myGames.appendChild(fragment);
  }

  function applyScoreboard(ui, result) {
    if (!ui.scoreBody) return;
    ui.scoreBody.replaceChildren();

    if (result.status !== "fulfilled") {
      const error = result.reason || {};
      emptyState(ui.scoreEmpty, error.message || "Não foi possível carregar a classificação.", true);
      return;
    }

    const players = Array.isArray(result.value.players) ? result.value.players : [];
    if (!players.length) {
      emptyState(ui.scoreEmpty, "Ainda não há partidas finalizadas.", false);
      return;
    }

    if (ui.scoreEmpty) ui.scoreEmpty.hidden = true;
    const fragment = document.createDocumentFragment();

    for (const player of players) {
      const tr = document.createElement("tr");
      if (State.user && String(player.user_id) === State.user.user_id) tr.className = "is-me";

      tr.appendChild(el("td", null, String(player.position)));
      const avatarCell = document.createElement("td");
      avatarCell.appendChild(
        avatarNode(
          player.avatar ? String(player.avatar) : null,
          String(player.username || "?").trim().charAt(0) || "?",
        ),
      );
      tr.appendChild(avatarCell);

      const nameCell = document.createElement("td");
      const nameWrap = el("span", "score-name");
      nameWrap.appendChild(el("span", null, String(player.username || "Jogador")));
      nameCell.appendChild(nameWrap);
      tr.appendChild(nameCell);

      tr.appendChild(el("td", "num", String(player.wins)));
      tr.appendChild(el("td", "num", String(player.losses)));
      tr.appendChild(el("td", "num", String(player.games)));
      fragment.appendChild(tr);
    }
    ui.scoreBody.appendChild(fragment);
  }

  async function createGame(button) {
    if (button) button.disabled = true;
    try {
      const data = await api("/api/games", { method: "POST", body: {} });
      const game = data && data.game ? data.game : null;
      if (!game || !game.id) throw new ApiError("BAD_RESPONSE", 0, "O servidor não devolveu a partida criada.");
      showToast("Partida criada. Compartilhe o código " + String(game.code) + ".", "success");
      window.location.hash = "#/game/" + String(game.id);
    } catch (error) {
      if (error.status !== 401) showToast(error.message || "Falha ao criar a partida.", "error");
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function joinByCode(code) {
    const normalized = String(code || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(normalized)) {
      showToast("Informe um código de 6 caracteres (letras e números).", "warn");
      return;
    }
    const form = lobbyUi && lobbyUi.root ? lobbyUi.root.querySelector('form[data-action="join-form"]') : null;
    const button = form ? form.querySelector('button[type="submit"]') : null;
    if (button) button.disabled = true;

    try {
      const data = await api("/api/games/join", { method: "POST", body: { code: normalized } });
      const game = data && data.game ? data.game : null;
      if (!game || !game.id) throw new ApiError("BAD_RESPONSE", 0, "O servidor não devolveu a partida.");
      showToast("Você entrou na partida " + String(game.code) + ".", "success");
      window.location.hash = "#/game/" + String(game.id);
    } catch (error) {
      if (error.status === 401) return;
      showToast(error.message || "Não foi possível entrar na partida.", "error");
      if (
        error.code === "GAME_NOT_JOINABLE" ||
        error.code === "GAME_FULL" ||
        error.code === "GAME_NOT_FOUND" ||
        error.code === "SELF_JOIN"
      ) {
        void loadLobbyData({ silent: true });
      }
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  async function joinOpen(code, button) {
    const normalized = String(code || "").trim().toUpperCase();
    if (!/^[A-Z0-9]{6}$/.test(normalized)) {
      showToast("Código de partida inválido.", "warn");
      return;
    }
    if (button) button.disabled = true;
    try {
      const data = await api("/api/games/join", { method: "POST", body: { code: normalized } });
      const game = data && data.game ? data.game : null;
      if (!game || !game.id) throw new ApiError("BAD_RESPONSE", 0, "O servidor não devolveu a partida.");
      window.location.hash = "#/game/" + String(game.id);
    } catch (error) {
      if (error.status === 401) return;
      showToast(error.message || "Não foi possível entrar na partida.", "error");
      if (
        error.code === "GAME_NOT_JOINABLE" ||
        error.code === "GAME_FULL" ||
        error.code === "GAME_NOT_FOUND" ||
        error.code === "SELF_JOIN"
      ) {
        void loadLobbyData({ silent: true });
      }
    } finally {
      if (button && button.isConnected) button.disabled = false;
    }
  }

  /* ------------------------------------------------------- malha 10x10 */

  function axisEl(text, extra) {
    const span = document.createElement("span");
    span.className = "axis" + (extra ? " " + extra : "");
    span.setAttribute("aria-hidden", "true");
    span.textContent = String(text || "");
    return span;
  }

  function makeBoard(options) {
    const opts = options || {};
    const board = el("div", "board");
    board.setAttribute("role", "group");
    board.setAttribute("aria-label", opts.label || "Malha 10 por 10");
    board.dataset.mode = opts.mode || "generic";

    board.appendChild(axisEl("", "is-corner"));
    for (let c = 0; c < BOARD_SIZE; c += 1) board.appendChild(axisEl(COL_LETTERS.charAt(c)));

    const cells = [];
    for (let r = 0; r < BOARD_SIZE; r += 1) {
      board.appendChild(axisEl(String(r + 1)));
      const row = [];
      for (let c = 0; c < BOARD_SIZE; c += 1) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "cell";
        button.dataset.row = String(r);
        button.dataset.col = String(c);
        button.dataset.cellState = "empty";
        button.tabIndex = r === 0 && c === 0 ? 0 : -1;
        button.setAttribute("aria-label", cellLabel(r, c, "vazia"));
        board.appendChild(button);
        row.push(button);
      }
      cells.push(row);
    }

    let activeRow = 0;
    let activeCol = 0;

    function moveTo(row, col) {
      const nextRow = clamp(row, 0, BOARD_SIZE - 1);
      const nextCol = clamp(col, 0, BOARD_SIZE - 1);
      if (cells[activeRow] && cells[activeRow][activeCol]) {
        cells[activeRow][activeCol].tabIndex = -1;
      }
      activeRow = nextRow;
      activeCol = nextCol;
      const next = cells[nextRow][nextCol];
      next.tabIndex = 0;
      next.focus();
    }

    board.addEventListener("focusin", (event) => {
      const target = event.target;
      if (!target || !target.classList || !target.classList.contains("cell")) return;
      const row = Number(target.dataset.row);
      const col = Number(target.dataset.col);
      if (cells[activeRow] && cells[activeRow][activeCol] && cells[activeRow][activeCol] !== target) {
        cells[activeRow][activeCol].tabIndex = -1;
      }
      target.tabIndex = 0;
      activeRow = row;
      activeCol = col;
    });

    board.addEventListener("keydown", (event) => {
      const target = event.target;
      if (!target || !target.classList || !target.classList.contains("cell")) return;
      const row = Number(target.dataset.row);
      const col = Number(target.dataset.col);
      let handled = true;

      switch (event.key) {
        case "ArrowRight":
          moveTo(row, col + 1);
          break;
        case "ArrowLeft":
          moveTo(row, col - 1);
          break;
        case "ArrowDown":
          moveTo(row + 1, col);
          break;
        case "ArrowUp":
          moveTo(row - 1, col);
          break;
        case "Home":
          if (event.ctrlKey || event.metaKey) moveTo(0, 0);
          else moveTo(row, 0);
          break;
        case "End":
          if (event.ctrlKey || event.metaKey) moveTo(BOARD_SIZE - 1, BOARD_SIZE - 1);
          else moveTo(row, BOARD_SIZE - 1);
          break;
        default:
          handled = false;
      }

      if (handled) event.preventDefault();
    });

    return { board, cells, moveTo };
  }

  function setCell(button, state, glyph, label) {
    if (button.dataset.cellState !== state) {
      button.dataset.cellState = state;
      button.className = CELL_CLASS[state] || "cell";
    }
    if (button.textContent !== glyph) button.textContent = glyph;
    if (button.getAttribute("aria-label") !== label) button.setAttribute("aria-label", label);
  }

  /* ---------------------------------------------------- estado do jogo */

  function emptyPlacement() {
    const ships = Object.create(null);
    for (const spec of SHIP_SPEC) ships[spec.kind] = null;
    return { mode: "edit", orientation: "H", selected: SHIP_SPEC[0].kind, ships, hover: null };
  }

  function preparePlacement(data) {
    if (!data || !data.game) {
      State.placement = null;
      return;
    }
    if (data.game.status !== "placing") return;

    const you = data.you || {};
    if (!State.placement) {
      const placement = emptyPlacement();
      const ships = Array.isArray(you.ships) ? you.ships : [];
      if (ships.length === SHIP_SPEC.length) {
        for (const ship of ships) {
          if (!SHIP_SIZE[ship.kind]) continue;
          placement.ships[ship.kind] = {
            row: Number(ship.row),
            col: Number(ship.col),
            orientation: ship.orientation === "V" ? "V" : "H",
          };
        }
        placement.mode = you.ready ? "ready" : "edit";
        const next = SHIP_SPEC.find((spec) => !placement.ships[spec.kind]);
        placement.selected = next ? next.kind : SHIP_SPEC[0].kind;
      }
      State.placement = placement;
    }

    const placement = State.placement;
    if (!you.ready) {
      placement.mode = "edit";
    } else if (placement.mode !== "edit") {
      placement.mode = "ready";
    }
  }

  function renderGame() {
    const data = State.game;
    if (!data || !data.game) return;

    const status = String(data.game.status);
    let key;
    if (status === "waiting") key = "game:waiting";
    else if (status === "placing") {
      key = "game:placing:" + (State.placement && State.placement.mode === "ready" ? "ready" : "edit");
    } else if (status === "playing") key = "game:playing";
    else key = "game:result";

    const rebuilt = State.screenKey !== key;
    if (rebuilt) {
      State.screenKey = key;
      if (status === "waiting") buildWaiting();
      else if (status === "placing") buildPlacing();
      else if (status === "playing") buildBattle();
      else buildResult();
      focusHeading();
    }

    if (status === "waiting") patchWaiting();
    else if (status === "placing") patchPlacing();
    else if (status === "playing") patchBattle();
    else patchResult();

    if (rebuilt && key === "game:result") {
      const title = State.ui && State.ui.title ? State.ui.title.textContent : "Partida encerrada";
      const reason = State.ui && State.ui.reason ? State.ui.reason.textContent : "";
      announce(title + ". " + reason);
    }
  }

  /* ----------------------------------------------------------- espera */

  function buildWaiting() {
    const root = mount("tpl-waiting");
    State.ui = {
      kind: "waiting",
      root,
      gameId: q(root, "gameId"),
      code: q(root, "code"),
    };
  }

  function patchWaiting() {
    const ui = State.ui;
    const data = State.game;
    if (!ui || ui.kind !== "waiting" || !data || !data.game) return;
    ui.gameId.textContent = String(data.game.id);
    ui.code.textContent = String(data.game.code);
  }

  /* -------------------------------------------------- posicionamento */

  function buildPlacing() {
    const root = mount("tpl-placing");
    const board = makeBoard({ label: "Sua malha de posicionamento da frota", mode: "placement" });
    const slot = q(root, "placementBoardSlot");
    slot.replaceChildren(board.board);

    const shipList = q(root, "shipList");
    const shipNodes = new Map();

    for (const spec of SHIP_SPEC) {
      const li = el("li", "ship-item");
      li.dataset.kind = spec.kind;

      const button = el("button", "ship-btn");
      button.type = "button";
      button.dataset.action = "select-ship";
      button.dataset.kind = spec.kind;
      button.setAttribute("aria-pressed", "false");

      const glyph = el("span", "ship-glyph", "▮".repeat(spec.size));
      glyph.setAttribute("aria-hidden", "true");
      button.appendChild(glyph);

      const text = el("span", "ship-text");
      text.appendChild(el("span", "ship-name", spec.label));
      text.appendChild(el("span", "ship-size", spec.size + " células"));
      button.appendChild(text);

      const state = el("span", "ship-state", "Pendente");
      button.appendChild(state);

      const remove = el("button", "btn btn-ghost btn-xs ship-remove", "Remover");
      remove.type = "button";
      remove.dataset.action = "remove-ship";
      remove.dataset.kind = spec.kind;

      li.appendChild(button);
      li.appendChild(remove);
      shipList.appendChild(li);
      shipNodes.set(spec.kind, { li, button, state, remove });
    }

    State.ui = {
      kind: "placing",
      root,
      board: board.board,
      cells: board.cells,
      shipNodes,
      previewCells: [],
      gameId: q(root, "gameId"),
      codeShort: q(root, "codeShort"),
      placedCount: q(root, "placedCount"),
      orientationLabel: q(root, "orientationLabel"),
      confirmFleet: q(root, "confirmFleet"),
      fleetPanel: q(root, "fleetPanel"),
      readyPanel: q(root, "readyPanel"),
      readyText: q(root, "readyText"),
      subtitle: q(root, "placingSubtitle"),
      notice: q(root, "placingNotice"),
    };

    attachPlacementHandlers(board.board);
  }

  function attachPlacementHandlers(boardEl) {
    boardEl.addEventListener("click", (event) => {
      const cell = event.target.closest("button.cell");
      if (!cell) return;
      onPlacementClick(Number(cell.dataset.row), Number(cell.dataset.col));
    });

    boardEl.addEventListener("pointerover", (event) => {
      const cell = event.target.closest("button.cell");
      if (!cell) return;
      setPlacementHover(Number(cell.dataset.row), Number(cell.dataset.col));
    });

    boardEl.addEventListener("pointerleave", () => setPlacementHover(null));

    boardEl.addEventListener("focusin", (event) => {
      const cell = event.target.closest("button.cell");
      if (cell) setPlacementHover(Number(cell.dataset.row), Number(cell.dataset.col));
    });

    boardEl.addEventListener("focusout", (event) => {
      if (!boardEl.contains(event.relatedTarget)) setPlacementHover(null);
    });

    boardEl.addEventListener("keydown", (event) => {
      if (event.key !== "r" && event.key !== "R") return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      rotatePlacement();
    });
  }

  function setPlacementHover(row, col) {
    const placement = State.placement;
    if (!placement) return;
    if (row === null || col === null || row === undefined || col === undefined) {
      placement.hover = null;
    } else {
      placement.hover = { row, col };
    }
    paintPreview();
  }

  function canPlaceAt(kind, row, col, orientation) {
    const size = SHIP_SIZE[kind];
    if (!size) return { ok: false, cells: [], reason: "bad-kind" };

    const cells = [];
    let inBounds = true;
    for (let i = 0; i < size; i += 1) {
      const r = orientation === "V" ? row + i : row;
      const c = orientation === "H" ? col + i : col;
      if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) {
        inBounds = false;
        continue;
      }
      cells.push([r, c]);
    }
    if (!inBounds) return { ok: false, cells, reason: "out-of-bounds" };

    const placement = State.placement;
    const occupied = new Set();
    if (placement) {
      for (const spec of SHIP_SPEC) {
        if (spec.kind === kind) continue;
        const position = placement.ships[spec.kind];
        if (!position) continue;
        for (const [r, c] of shipCells(position.orientation, spec.size, position.row, position.col)) {
          occupied.add(r + ":" + c);
        }
      }
    }

    for (const [r, c] of cells) {
      if (occupied.has(r + ":" + c)) return { ok: false, cells, reason: "overlap" };
    }
    return { ok: true, cells, reason: null };
  }

  function clearPreview() {
    const ui = State.ui;
    if (!ui || !ui.previewCells) return;
    for (const cell of ui.previewCells) cell.classList.remove("is-preview-ok", "is-preview-bad");
    ui.previewCells = [];
  }

  function paintPreview() {
    const ui = State.ui;
    const placement = State.placement;
    if (!ui || ui.kind !== "placing" || !placement) return;
    clearPreview();
    if (placement.mode !== "edit" || !placement.selected || !placement.hover) return;

    const check = canPlaceAt(placement.selected, placement.hover.row, placement.hover.col, placement.orientation);
    const tone = check.ok ? "is-preview-ok" : "is-preview-bad";
    for (const [r, c] of check.cells) {
      const cell = ui.cells[r][c];
      cell.classList.add(tone);
      ui.previewCells.push(cell);
    }
  }

  function paintPlacement() {
    const ui = State.ui;
    const placement = State.placement;
    if (!ui || ui.kind !== "placing" || !placement) return;

    const occupied = new Map();
    for (const spec of SHIP_SPEC) {
      const position = placement.ships[spec.kind];
      if (!position) continue;
      for (const [r, c] of shipCells(position.orientation, spec.size, position.row, position.col)) {
        occupied.set(r + ":" + c, spec.kind);
      }
    }

    for (let r = 0; r < BOARD_SIZE; r += 1) {
      for (let c = 0; c < BOARD_SIZE; c += 1) {
        const kind = occupied.get(r + ":" + c);
        setCell(
          ui.cells[r][c],
          kind ? "ship" : "empty",
          kind ? "▮" : "",
          cellLabel(r, c, kind ? "navio " + SHIP_LABEL[kind] : "vazia"),
        );
      }
    }

    paintPreview();
    paintFleetList();
  }

  function paintFleetList() {
    const ui = State.ui;
    const placement = State.placement;
    if (!ui || ui.kind !== "placing" || !placement) return;

    let placed = 0;
    for (const spec of SHIP_SPEC) {
      const node = ui.shipNodes.get(spec.kind);
      if (!node) continue;
      const position = placement.ships[spec.kind];
      if (position) placed += 1;

      node.li.classList.toggle("is-placed", Boolean(position));
      node.state.textContent = position ? "Posicionado" : "Pendente";
      node.button.setAttribute("aria-pressed", placement.selected === spec.kind ? "true" : "false");
      node.button.setAttribute(
        "aria-label",
        spec.label + ", " + spec.size + " células, " +
          (position ? "posicionado em " + coordLabel(position.row, position.col) : "pendente"),
      );
      node.remove.disabled = !position || placement.mode !== "edit";
    }

    const allPlaced = placed === SHIP_SPEC.length;
    ui.placedCount.textContent = placed + "/5 posicionados";
    ui.confirmFleet.disabled = !allPlaced || placement.mode !== "edit";
    ui.confirmFleet.textContent = allPlaced ? "Confirmar frota" : "Confirmar frota (" + placed + "/5)";
  }

  function onPlacementClick(row, col) {
    const placement = State.placement;
    if (!placement || placement.mode !== "edit") return;

    const kind = placement.selected;
    if (!kind) {
      showToast("Selecione um navio na lista para posicionar.", "warn");
      return;
    }

    const check = canPlaceAt(kind, row, col, placement.orientation);
    if (!check.ok) {
      showToast(
        check.reason === "out-of-bounds"
          ? "O navio ultrapassa o limite do tabuleiro. Gire ou escolha outra célula."
          : "Essa posição sobrepõe outro navio.",
        "warn",
      );
      return;
    }

    placement.ships[kind] = { row, col, orientation: placement.orientation };
    const next = SHIP_SPEC.find((spec) => !placement.ships[spec.kind]);
    placement.selected = next ? next.kind : kind;
    placement.hover = { row, col };
    paintPlacement();
    announce(SHIP_LABEL[kind] + " posicionado em " + coordLabel(row, col) + ".");
  }

  function rotatePlacement() {
    const placement = State.placement;
    if (!placement || placement.mode !== "edit") return;
    placement.orientation = placement.orientation === "H" ? "V" : "H";
    paintPlacement();
    const ui = State.ui;
    if (ui && ui.kind === "placing") {
      ui.orientationLabel.textContent = placement.orientation === "H" ? "Horizontal" : "Vertical";
    }
    announce("Orientação " + (placement.orientation === "H" ? "horizontal" : "vertical") + ".");
  }

  function selectShip(kind) {
    const placement = State.placement;
    if (!placement || placement.mode !== "edit") return;
    if (!SHIP_SIZE[kind]) return;
    placement.selected = kind;
    const position = placement.ships[kind];
    if (position) placement.orientation = position.orientation;
    paintPlacement();
  }

  function removeShip(kind) {
    const placement = State.placement;
    if (!placement || placement.mode !== "edit") return;
    if (!placement.ships[kind]) return;
    placement.ships[kind] = null;
    placement.selected = kind;
    paintPlacement();
  }

  function clearFleet() {
    const placement = State.placement;
    if (!placement || placement.mode !== "edit") return;
    for (const spec of SHIP_SPEC) placement.ships[spec.kind] = null;
    placement.selected = SHIP_SPEC[0].kind;
    placement.hover = null;
    paintPlacement();
  }

  function randomFleet() {
    for (let attempt = 0; attempt < 400; attempt += 1) {
      const ships = Object.create(null);
      const occupied = new Set();
      let success = true;

      for (const spec of SHIP_SPEC) {
        let placed = false;
        for (let tries = 0; tries < 200 && !placed; tries += 1) {
          const orientation = Math.random() < 0.5 ? "H" : "V";
          const row = Math.floor(Math.random() * BOARD_SIZE);
          const col = Math.floor(Math.random() * BOARD_SIZE);
          const cells = shipCells(orientation, spec.size, row, col);
          if (cells.length !== spec.size) continue;
          let clash = false;
          for (const [r, c] of cells) {
            if (occupied.has(r + ":" + c)) {
              clash = true;
              break;
            }
          }
          if (clash) continue;
          for (const [r, c] of cells) occupied.add(r + ":" + c);
          ships[spec.kind] = { row, col, orientation };
          placed = true;
        }
        if (!placed) {
          success = false;
          break;
        }
      }

      if (success) return ships;
    }
    return null;
  }

  function placeRandomFleet() {
    const placement = State.placement;
    if (!placement || placement.mode !== "edit") return;
    const result = randomFleet();
    if (!result) {
      showToast("Não foi possível sortear uma frota válida. Tente novamente.", "error");
      return;
    }
    for (const spec of SHIP_SPEC) placement.ships[spec.kind] = result[spec.kind];
    placement.selected = SHIP_SPEC[0].kind;
    placement.hover = null;
    paintPlacement();
    announce("Frota posicionada ao acaso.");
  }

  async function submitFleet(button) {
    const placement = State.placement;
    const data = State.game;
    if (!placement || !data || !data.game) return;

    const missing = SHIP_SPEC.filter((spec) => !placement.ships[spec.kind]);
    if (missing.length) {
      showToast("Posicione os 5 navios antes de confirmar a frota.", "warn");
      return;
    }

    const ships = SHIP_SPEC.map((spec) => {
      const position = placement.ships[spec.kind];
      return {
        kind: spec.kind,
        row: position.row,
        col: position.col,
        orientation: position.orientation,
      };
    });

    if (button) button.disabled = true;
    try {
      await api("/api/games/" + encodeURIComponent(data.game.id) + "/fleet", {
        method: "POST",
        body: { ships },
      });
      placement.mode = "ready";
      showToast("Frota enviada. Aguardando o oponente posicionar.", "success");
      announce("Sua frota foi confirmada pelo servidor.");
      await refreshGame({ silent: true });
    } catch (error) {
      if (error.status === 401) return;
      showToast(error.message || "Não foi possível enviar a frota.", "error");
      if (
        error.code === "FLEET_LOCKED" ||
        error.code === "FLEET_OVERLAP" ||
        error.code === "GAME_FINISHED" ||
        error.code === "INVALID_COORDINATES"
      ) {
        await refreshGame({ silent: true });
      }
    } finally {
      if (button && button.isConnected) button.disabled = false;
      paintFleetList();
    }
  }

  function repositionFleet() {
    const placement = State.placement;
    if (!placement) return;
    placement.mode = "edit";
    State.screenKey = "";
    renderGame();
  }

  function patchPlacing() {
    const ui = State.ui;
    const data = State.game;
    const placement = State.placement;
    if (!ui || ui.kind !== "placing" || !data || !data.game || !placement) return;

    ui.gameId.textContent = String(data.game.id);
    ui.codeShort.textContent = String(data.game.code);
    ui.orientationLabel.textContent = placement.orientation === "H" ? "Horizontal" : "Vertical";

    const editing = placement.mode === "edit";
    ui.fleetPanel.hidden = !editing;
    ui.readyPanel.hidden = editing;

    const opponent = data.opponent;

    if (editing) {
      ui.subtitle.textContent =
        "Escolha um navio, gire com o botão ou a tecla R e clique na malha para posicionar.";
      if (opponent && opponent.ready) {
        ui.notice.textContent = "O oponente já posicionou a frota. Falta apenas você.";
        ui.notice.hidden = false;
      } else {
        ui.notice.hidden = true;
      }
    } else {
      ui.subtitle.textContent = "Frota confirmada. Aguarde o oponente posicionar para o combate começar.";
      ui.notice.hidden = true;
      ui.readyText.textContent =
        opponent && opponent.ready
          ? "O oponente também já posicionou. O combate começa assim que o servidor liberar a fase."
          : "Aguardando o oponente posicionar a frota…";
    }

    paintPlacement();
  }

  /* ----------------------------------------------------------- combate */

  function buildBattle() {
    const root = mount("tpl-battle");
    const mine = makeBoard({ label: "Sua frota — malha onde o oponente dispara", mode: "fleet" });
    const radar = makeBoard({ label: "Radar de ataque — malha do oponente", mode: "radar" });
    q(root, "myBoardSlot").replaceChildren(mine.board);
    q(root, "radarSlot").replaceChildren(radar.board);

    State.ui = {
      kind: "battle",
      root,
      gameId: q(root, "gameId"),
      codeShort: q(root, "codeShort"),
      turnStrip: q(root, "turnStrip"),
      turnText: q(root, "turnText"),
      turnMeta: q(root, "turnMeta"),
      myBoard: mine.board,
      myCells: mine.cells,
      radarBoard: radar.board,
      radarCells: radar.cells,
      myShipsLeft: q(root, "myShipsLeft"),
      enemyShipsLeft: q(root, "enemyShipsLeft"),
      radarHint: q(root, "radarHint"),
      history: q(root, "history"),
      historyEmpty: q(root, "historyEmpty"),
      shotCount: q(root, "shotCount"),
      tabs: Array.from(root.querySelectorAll("[data-action='tab']")),
      panels: Array.from(root.querySelectorAll("[data-panel]")),
    };

    radar.board.addEventListener("click", (event) => {
      const cell = event.target.closest("button.cell");
      if (!cell) return;
      void fireAt(Number(cell.dataset.row), Number(cell.dataset.col));
    });

    applyBattleTab();
  }

  function applyBattleTab() {
    const ui = State.ui;
    if (!ui || ui.kind !== "battle") return;
    for (const tab of ui.tabs) {
      const active = tab.dataset.tab === State.battleTab;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-pressed", active ? "true" : "false");
    }
    for (const panel of ui.panels) {
      panel.classList.toggle("is-active", panel.dataset.panel === State.battleTab);
    }
  }

  function patchBattle() {
    const ui = State.ui;
    const data = State.game;
    if (!ui || ui.kind !== "battle" || !data || !data.game) return;

    const you = data.you || { ships: [] };
    const opponent = data.opponent || null;
    const yourShots = Array.isArray(data.yourShots) ? data.yourShots : [];
    const incomingShots = Array.isArray(data.incomingShots) ? data.incomingShots : [];

    ui.gameId.textContent = String(data.game.id);
    ui.codeShort.textContent = String(data.game.code);

    /* --- mapa da própria frota --- */
    const ownCells = new Map();
    for (const ship of you.ships || []) {
      for (const [r, c] of shipCells(
        ship.orientation === "V" ? "V" : "H",
        Number(ship.size),
        Number(ship.row),
        Number(ship.col),
      )) {
        ownCells.set(r + ":" + c, ship);
      }
    }

    const incomingMap = new Map();
    for (const shot of incomingShots) incomingMap.set(shot.row + ":" + shot.col, String(shot.result));

    const outgoingMap = new Map();
    for (const shot of yourShots) outgoingMap.set(shot.row + ":" + shot.col, String(shot.result));

    /* --- tabuleiro próprio --- */
    for (let r = 0; r < BOARD_SIZE; r += 1) {
      for (let c = 0; c < BOARD_SIZE; c += 1) {
        const key = r + ":" + c;
        const ship = ownCells.get(key);
        const hit = incomingMap.get(key);
        let state = "empty";
        let glyph = "";
        let text = "vazia";

        if (ship) {
          if (ship.sunk) {
            state = "sunk";
            glyph = "✖";
            text = "navio afundado";
          } else if (hit && hit !== "agua") {
            state = "hit";
            glyph = "✕";
            text = "navio atingido";
          } else {
            state = "ship";
            glyph = "▮";
            text = "navio " + String(SHIP_LABEL[ship.kind] || "");
          }
        } else if (hit === "agua") {
          state = "miss";
          glyph = "•";
          text = "água";
        }

        setCell(ui.myCells[r][c], state, glyph, cellLabel(r, c, text));
      }
    }

    /* --- radar de ataque --- */
    const yourTurn = Boolean(data.game.yourTurn);
    const locked = !yourTurn || State.shotInFlight;
    ui.radarBoard.classList.toggle("is-locked", locked);

    for (let r = 0; r < BOARD_SIZE; r += 1) {
      for (let c = 0; c < BOARD_SIZE; c += 1) {
        const key = r + ":" + c;
        const shot = outgoingMap.get(key);
        let state = "unknown";
        let glyph = "?";
        let text = "não atacada";

        if (shot === "agua") {
          state = "miss";
          glyph = "•";
          text = "água";
        } else if (shot === "acerto") {
          state = "hit";
          glyph = "✕";
          text = "acerto";
        } else if (shot === "afundado") {
          state = "sunk";
          glyph = "✖";
          text = "navio afundado";
        }

        const cell = ui.radarCells[r][c];
        setCell(cell, state, glyph, cellLabel(r, c, text));
        const disabled = locked ? "true" : "false";
        if (cell.getAttribute("aria-disabled") !== disabled) cell.setAttribute("aria-disabled", disabled);
      }
    }

    /* --- pulso no disparo mais recente --- */
    const allShots = yourShots.concat(incomingShots);
    if (allShots.length) {
      let latest = allShots[0];
      for (const shot of allShots) {
        if (Number(shot.turnNo) >= Number(latest.turnNo)) latest = shot;
      }
      if (State.lastAnimatedTurn !== Number(latest.turnNo)) {
        State.lastAnimatedTurn = Number(latest.turnNo);
        const mine = yourShots.indexOf(latest) !== -1;
        const target = mine ? ui.radarCells[latest.row] : ui.myCells[latest.row];
        const cell = target ? target[latest.col] : null;
        if (cell) cell.classList.add("is-new");
      }
    }

    /* --- faixa de turno --- */
    ui.turnStrip.classList.toggle("is-mine", yourTurn);
    ui.turnStrip.classList.toggle("is-theirs", !yourTurn);
    ui.turnText.textContent = yourTurn
      ? "Sua vez — escolha uma coordenada no radar de ataque."
      : "Aguardando o oponente disparar…";
    ui.turnMeta.textContent = opponent
      ? "Navios restantes do oponente: " + String(opponent.shipsRemaining)
      : "Oponente indisponível";

    ui.radarHint.textContent = yourTurn
      ? "Clique em uma coordenada para disparar."
      : "Você poderá disparar quando for a sua vez.";

    const myLeft = (you.ships || []).filter((ship) => !ship.sunk).length;
    ui.myShipsLeft.textContent = "Navios restantes: " + myLeft + "/5";
    ui.enemyShipsLeft.textContent = opponent
      ? "Navios restantes: " + String(opponent.shipsRemaining)
      : "Navios restantes: —";

    /* --- anúncio de mudança de turno --- */
    const turnNo = Number(data.game.turnNo);
    if (State.lastTurn !== turnNo || State.lastYourTurn !== yourTurn) {
      if (State.lastTurn !== null) {
        announce(yourTurn ? "Sua vez de disparar." : "Agora é a vez do oponente.");
      }
      State.lastTurn = turnNo;
      State.lastYourTurn = yourTurn;
    }

    renderHistory(ui, opponent, yourShots, incomingShots);
  }

  function renderHistory(ui, opponent, yourShots, incomingShots) {
    if (!ui.history) return;

    const opponentName = opponent && opponent.username ? String(opponent.username) : "O oponente";
    const events = [];

    for (const shot of yourShots) {
      events.push({
        turnNo: Number(shot.turnNo),
        mine: true,
        row: Number(shot.row),
        col: Number(shot.col),
        result: String(shot.result),
      });
    }
    for (const shot of incomingShots) {
      events.push({
        turnNo: Number(shot.turnNo),
        mine: false,
        row: Number(shot.row),
        col: Number(shot.col),
        result: String(shot.result),
      });
    }

    events.sort((a, b) => a.turnNo - b.turnNo);

    ui.history.replaceChildren();

    if (!events.length) {
      if (ui.historyEmpty) ui.historyEmpty.hidden = false;
      if (ui.shotCount) ui.shotCount.textContent = "0 disparos";
      return;
    }

    if (ui.historyEmpty) ui.historyEmpty.hidden = true;
    if (ui.shotCount) {
      ui.shotCount.textContent = events.length + (events.length === 1 ? " disparo" : " disparos");
    }

    const newest = events[events.length - 1];
    const hasNewTurn = ui.lastHistoryTurn !== undefined && ui.lastHistoryTurn !== newest.turnNo;
    ui.lastHistoryTurn = newest.turnNo;

    const fragment = document.createDocumentFragment();
    const reversed = events.slice().reverse();

    for (let i = 0; i < reversed.length; i += 1) {
      const event = reversed[i];
      const li = el("li", event.mine ? "is-you" : "is-them");
      li.appendChild(el("span", "history-turn", "#" + String(event.turnNo + 1)));

      const text = el("span", "history-text");
      text.textContent =
        (event.mine ? "Você atirou em " : opponentName + " atirou em ") +
        coordLabel(event.row, event.col) +
        " → ";
      const result = el("span", "history-result is-" + event.result, RESULT_LABEL[event.result] || event.result);
      text.appendChild(result);
      li.appendChild(text);

      if (i === 0 && hasNewTurn) li.classList.add("is-new");
      fragment.appendChild(li);
    }

    ui.history.appendChild(fragment);
  }

  async function fireAt(row, col) {
    const data = State.game;
    if (!data || !data.game) return;
    if (State.shotInFlight) return;

    if (data.game.status !== "playing") return;

    if (!data.game.yourTurn) {
      showToast("Aguarde a sua vez de disparar.", "warn");
      return;
    }

    const already = (Array.isArray(data.yourShots) ? data.yourShots : []).some(
      (shot) => Number(shot.row) === row && Number(shot.col) === col,
    );
    if (already) {
      showToast("Você já disparou em " + coordLabel(row, col) + ".", "warn");
      return;
    }

    State.shotInFlight = true;
    const ui = State.ui;
    if (ui && ui.kind === "battle") ui.radarBoard.classList.add("is-locked");

    try {
      const response = await api("/api/games/" + encodeURIComponent(data.game.id) + "/shots", {
        method: "POST",
        body: { row, col },
      });
      const shot = response && response.shot ? response.shot : null;
      const label = shot ? RESULT_LABEL[shot.result] || String(shot.result) : "resultado desconhecido";
      announce("Você disparou em " + coordLabel(row, col) + ": " + label + ".");
      showToast(
        "Tiro em " + coordLabel(row, col) + ": " + label + ".",
        shot && shot.result === "agua" ? "info" : "success",
      );
      await refreshGame({ silent: true });
    } catch (error) {
      if (error.status === 401) return;
      if (
        error.code === "NOT_YOUR_TURN" ||
        error.code === "DUPLICATE_SHOT" ||
        error.code === "GAME_FINISHED" ||
        error.code === "INVALID_STATE"
      ) {
        showToast(error.message, "warn");
        await refreshGame({ silent: true });
      } else {
        showToast(error.message || "O disparo falhou.", "error");
      }
    } finally {
      State.shotInFlight = false;
      if (State.ui && State.ui.kind === "battle") {
        State.ui.radarBoard.classList.remove("is-locked");
        patchBattle();
      }
    }
  }

  /* --------------------------------------------------------- resultado */

  function buildResult() {
    const root = mount("tpl-result");
    State.ui = {
      kind: "result",
      root,
      card: q(root, "resultCard"),
      title: q(root, "resultTitle"),
      reason: q(root, "resultReason"),
      myRemaining: q(root, "myRemaining"),
      enemyRemaining: q(root, "enemyRemaining"),
      myShots: q(root, "myShots"),
      incomingShots: q(root, "incomingShots"),
      gameId: q(root, "gameId"),
      codeShort: q(root, "codeShort"),
    };

    stopAllPolling();

    void (async () => {
      const ok = await loadMe();
      if (ok) renderHeader();
    })();
  }

  function patchResult() {
    const ui = State.ui;
    const data = State.game;
    if (!ui || ui.kind !== "result" || !data || !data.game) return;

    const game = data.game;
    const you = data.you || { ships: [] };
    const opponent = data.opponent || null;

    ui.gameId.textContent = String(game.id);
    ui.codeShort.textContent = String(game.code);

    const abandoned = game.status === "abandoned";
    const mine = Boolean(game.winnerId && State.user && String(game.winnerId) === State.user.user_id);

    let title;
    let reason;
    let tone;

    if (abandoned) {
      title = "Partida cancelada";
      tone = "is-draw";
      reason = "A partida foi cancelada antes de o oponente entrar. Nenhum resultado foi registrado no placar.";
    } else if (mine) {
      title = "Vitória";
      tone = "is-win";
    } else {
      title = "Derrota";
      tone = "is-loss";
    }

    if (!abandoned) {
      if (game.finishReason === "fleet_destroyed") {
        reason = mine
          ? "Você destruiu toda a frota do oponente."
          : "Sua frota foi totalmente destruída pelo oponente.";
      } else if (game.finishReason === "resign") {
        reason = mine ? "O oponente desistiu da partida." : "Você desistiu da partida.";
      } else {
        reason = "A partida foi encerrada.";
      }
    }

    ui.title.textContent = title;
    ui.reason.textContent = reason;
    ui.card.className = "card result-card " + tone;

    const myLeft = (you.ships || []).filter((ship) => !ship.sunk).length;
    const myTotal = (you.ships || []).length || 5;

    ui.myRemaining.textContent = myLeft + " de " + myTotal;
    ui.enemyRemaining.textContent = opponent ? String(opponent.shipsRemaining) + " de 5" : "—";
    ui.myShots.textContent = String((data.yourShots || []).length);
    ui.incomingShots.textContent = String((data.incomingShots || []).length);
  }

  /* ------------------------------------------------------------ erro */

  function renderErrorScreen(message, retryable) {
    stopAllPolling();
    State.screenKey = "error";
    State.ui = { kind: "error", retryable: Boolean(retryable) };

    const root = mount("tpl-error");
    q(root, "errorText").textContent = String(message || "Erro inesperado.");
    const retry = root.querySelector('[data-action="retry"]');
    if (retry) retry.hidden = !retryable;
    focusHeading();
  }

  function retryLast() {
    if (!State.user) {
      window.location.reload();
      return;
    }
    if (State.route.name === "game" && State.route.gameId) {
      const token = ++State.routeToken;
      void loadGame(State.route.gameId, token, true);
      return;
    }
    void handleRoute();
  }

  /* --------------------------------------------------------- ações de UI */

  async function copyCode(button) {
    const data = State.game;
    if (!data || !data.game) return;
    const code = String(data.game.code);
    const ok = await copyToClipboard(code);
    if (!ok) {
      showToast("Não foi possível copiar automaticamente. Selecione o código manualmente.", "warn");
      return;
    }
    showToast("Código " + code + " copiado.", "success");
    if (button) {
      const previous = button.textContent;
      button.textContent = "Copiado!";
      window.setTimeout(() => {
        if (button.isConnected) button.textContent = previous;
      }, 2000);
    }
  }

  async function resign() {
    const data = State.game;
    if (!data || !data.game) return;

    const waiting = data.game.status === "waiting";
    const confirmed = await confirmDialog({
      title: waiting ? "Cancelar partida" : "Desistir da partida",
      message: waiting
        ? "A partida será cancelada e não contará no placar. Deseja continuar?"
        : "Ao desistir, você perde a partida e o oponente recebe a vitória. Essa ação não pode ser desfeita.",
      confirmLabel: waiting ? "Cancelar partida" : "Desistir e perder",
    });
    if (!confirmed) return;

    try {
      await api("/api/games/" + encodeURIComponent(data.game.id) + "/resign", { method: "POST" });
      showToast(waiting ? "Partida cancelada." : "Você desistiu da partida.", "info");
      await refreshGame({ silent: true });
    } catch (error) {
      if (error.status === 401) return;
      showToast(error.message || "Não foi possível encerrar a partida.", "error");
      await refreshGame({ silent: true });
    }
  }

  async function viewScoreboard() {
    State.focusScoreboard = true;
    if (window.location.hash === "#/" || window.location.hash === "") {
      if (State.route.name === "lobby" && lobbyUi && lobbyUi.scoreCard) {
        State.focusScoreboard = false;
        lobbyUi.scoreCard.scrollIntoView({ block: "center" });
        lobbyUi.scoreCard.focus();
        return;
      }
      await handleRoute();
    } else {
      window.location.hash = "#/";
    }
  }

  async function doLogout() {
    try {
      await api("/api/auth/logout", { method: "POST" });
    } catch (error) {
      /* o cookie é limpo no servidor de qualquer forma */
    }
    window.location.reload();
  }

  function handleAction(action, trigger) {
    switch (action) {
      case "create-game":
        void createGame(trigger);
        break;
      case "refresh-lobby":
        void loadLobbyData();
        break;
      case "join-open":
        void joinOpen(trigger.dataset.code, trigger);
        break;
      case "refresh-game":
        void refreshGame();
        break;
      case "copy-code":
        void copyCode(trigger);
        break;
      case "resign":
        void resign();
        break;
      case "rotate":
        rotatePlacement();
        break;
      case "place-random":
        placeRandomFleet();
        break;
      case "clear-fleet":
        clearFleet();
        break;
      case "confirm-fleet":
        void submitFleet(trigger);
        break;
      case "reposition":
        repositionFleet();
        break;
      case "select-ship":
        selectShip(trigger.dataset.kind);
        break;
      case "remove-ship":
        removeShip(trigger.dataset.kind);
        break;
      case "tab":
        State.battleTab = trigger.dataset.tab === "attack" ? "attack" : "mine";
        applyBattleTab();
        break;
      case "view-scoreboard":
        void viewScoreboard();
        break;
      case "logout":
        void doLogout();
        break;
      case "retry":
        retryLast();
        break;
      default:
        break;
    }
  }

  /* ---------------------------------------------------------------- boot */

  async function boot() {
    document.addEventListener("click", onMainClick);
    document.addEventListener("submit", onMainSubmit);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("hashchange", onHashChange);

    const skipLink = document.getElementById("skipLink");
    if (skipLink) {
      skipLink.addEventListener("click", (event) => {
        event.preventDefault();
        main.focus();
        main.scrollIntoView({ block: "start" });
      });
    }

    void checkStatus();

    const ok = await loadMe();
    if (!ok) {
      if (State.bootError) {
        renderErrorScreen(State.bootError, true);
      } else {
        renderLogin();
      }
      return;
    }

    renderHeader();
    if (!/^#\/(game\/[1-9][0-9]*)?$/.test(window.location.hash || "")) {
      window.history.replaceState(null, "", "#/");
    }
    await handleRoute();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      void boot();
    });
  } else {
    void boot();
  }
})();
