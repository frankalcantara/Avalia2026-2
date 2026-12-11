const STORAGE_KEYS = { preferences: "memora.preferences.v1" };
const API = {
  me: "/api/me",
  categories: "/api/categories",
  decks: "/api/decks",
  cards: "/api/cards",
  due: "/api/cards/due",
  discordLogin: "/api/auth/discord",
  logout: "/api/auth/logout",
};

const PALETTES = [
  { id: "bordo", name: "Bordô e rosa", dark: "#7f2146", light: "#efb3c9" },
  { id: "azul", name: "Azul e azul-claro", dark: "#244f86", light: "#91c7f2" },
  { id: "verde", name: "Verde e verde-claro", dark: "#276749", light: "#9ed9b5" },
  { id: "vermelho", name: "Vermelho e rosa", dark: "#a12f45", light: "#f0a8b8" },
  { id: "laranja", name: "Laranja e amarelo", dark: "#a95620", light: "#f7d58a" },
  { id: "roxo", name: "Roxo e lilás", dark: "#653b8d", light: "#cfb0ed" },
  { id: "marrom", name: "Marrom e bege", dark: "#76513e", light: "#d9bea7" },
  { id: "branco", name: "Branco no escuro", dark: "#a7a0a4", light: "#f7f7f7" },
  { id: "preto", name: "Preto no claro", dark: "#202020", light: "#777777" },
];

const state = {
  authenticated: false,
  user: null,
  categories: [],
  decks: [],
  cards: [],
  dueIds: [],
  preferences: readPreferences(),
  activeCategory: "all",
  search: "",
  pages: {},
  importItems: [],
  importFormat: null,
  studyQueue: [],
  studyIndex: 0,
  studyReviewedIds: new Set(),
  studyReviewSubmitting: false,
  studyComplete: false,
  studySwipeStart: null,
  ignoreFlashcardClickUntil: 0,
  addToDeckId: null,
  editCardId: null,
};

function readPreferences() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.preferences)) || { theme: "dark", palette: "bordo" };
  } catch {
    return { theme: "dark", palette: "bordo" };
  }
}

function savePreferences() {
  localStorage.setItem(STORAGE_KEYS.preferences, JSON.stringify(state.preferences));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function normalizeCard(card) {
  return {
    id: card.id,
    deckId: card.deck_id || card.deckId,
    categoryId: card.category_id || card.categoryId,
    front: card.front,
    back: card.back,
    createdAt: card.created_at || card.createdAt,
    lastReviewedAt: card.last_reviewed_at || card.lastReviewedAt,
    nextReviewAt: card.next_review_at || card.nextReviewAt,
    lastRating: card.last_rating || card.lastRating || null,
    intervalDays: Number(card.interval_days ?? card.intervalDays ?? 0),
    easeFactor: Number(card.ease_factor ?? card.easeFactor ?? 2.5),
    reviewCount: Number(card.review_count ?? card.reviewCount ?? 0),
    deckName: card.deck_name || card.deckName || "",
    categoryName: card.category_name || card.categoryName || "",
    categoryColor: card.category_color || card.categoryColor || "#7f2146",
    categoryIcon: card.category_icon || card.categoryIcon || "book",
  };
}

function normalizeDeck(deck) {
  return {
    id: deck.id,
    name: deck.name,
    categoryId: deck.category_id || deck.categoryId,
    categoryName: deck.category_name || deck.categoryName || "",
    categoryColor: deck.category_color || deck.categoryColor || "#7f2146",
    categoryIcon: deck.category_icon || deck.categoryIcon || "book",
    cardCount: Number(deck.card_count ?? deck.cardCount ?? 0),
    createdAt: deck.created_at || deck.createdAt,
  };
}

async function apiRequest(path, { method = "GET", body } = {}) {
  const headers = { Accept: "application/json" };
  const options = { method, headers, credentials: "same-origin" };
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    headers["X-Memora-CSRF"] = "1";
    options.body = JSON.stringify(body);
  } else if (method !== "GET") {
    headers["X-Memora-CSRF"] = "1";
  }
  const response = await fetch(path, options);
  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("O servidor retornou uma resposta inválida.");
  }
  if (!response.ok) {
    if (response.status === 401) {
      state.authenticated = false;
      state.user = null;
      state.categories = [];
      state.decks = [];
      state.cards = [];
      state.dueIds = [];
      renderAuthState();
      refreshAll();
    }
    throw new Error(data.message || apiErrorMessage(data.error, response.status));
  }
  return data;
}

function apiErrorMessage(code, status) {
  const messages = {
    category_not_found: "A categoria não existe ou não pertence à sua conta.",
    deck_not_found: "O conjunto não existe ou não pertence à sua conta.",
    category_has_decks: "Mova ou exclua os conjuntos antes de excluir esta categoria.",
    deck_requires_1_to_500_cards: "O conjunto precisa conter entre 1 e 500 cartões.",
    invalid_card_content: "Todos os cartões precisam ter pergunta e resposta.",
    invalid_rating: "Avaliação inválida.",
    import_format_required: "Informe se o arquivo de importação é TXT ou PDF.",
    unsupported_import_format: "Formato não suportado. Use somente TXT ou PDF.",
    csrf: "A solicitação expirou. Atualize a página e tente novamente.",
  };
  return messages[code] || `Não foi possível concluir a operação (HTTP ${status}).`;
}

function toast(message) {
  const region = document.getElementById("toastRegion");
  const item = document.createElement("div");
  item.className = "toast";
  item.textContent = message;
  region.appendChild(item);
  window.setTimeout(() => item.remove(), 3500);
}

function openDialog(dialog) {
  if (!dialog.open) dialog.showModal();
}

function closeDialogFromButton(button) {
  const dialog = button.closest("dialog");
  if (dialog) dialog.close();
}

function applyPreferences() {
  document.body.dataset.theme = state.preferences.theme;
  document.body.dataset.palette = state.preferences.palette;
  const palette = PALETTES.find((item) => item.id === state.preferences.palette) || PALETTES[0];
  document.documentElement.style.setProperty("--accent", palette.dark);
  document.documentElement.style.setProperty("--accent-strong", adjustColor(palette.dark, -18));
  document.documentElement.style.setProperty("--accent-soft", palette.light);
  document.documentElement.style.setProperty("--study-summary-text", contrastTextColor(palette.dark));
  document.documentElement.style.setProperty("--study-summary-button-text", contrastTextColor(palette.light));
  document.querySelectorAll("[data-theme-choice]").forEach((button) => {
    button.classList.toggle("active", button.dataset.themeChoice === state.preferences.theme);
  });
  document.querySelectorAll("[data-palette-choice]").forEach((button) => {
    button.classList.toggle("active", button.dataset.paletteChoice === state.preferences.palette);
  });
  document.querySelector('meta[name="theme-color"]').setAttribute(
    "content", state.preferences.theme === "dark" ? "#171218" : "#f7f2f5"
  );
  savePreferences();
}

function adjustColor(hex, amount) {
  const value = hex.replace("#", "");
  const number = parseInt(value, 16);
  const channels = [
    (number >> 16) + amount,
    ((number >> 8) & 255) + amount,
    (number & 255) + amount,
  ].map((channel) => Math.max(0, Math.min(255, channel)).toString(16).padStart(2, "0"));
  return `#${channels.join("")}`;
}

function contrastTextColor(hex) {
  const number = parseInt(hex.slice(1), 16);
  const channels = [(number >> 16) & 255, (number >> 8) & 255, number & 255]
    .map((channel) => {
      const value = channel / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
  const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  return luminance > 0.179 ? "#000000" : "#ffffff";
}

function renderPaletteGrid() {
  const grid = document.getElementById("paletteGrid");
  grid.innerHTML = PALETTES.map((palette) => `
    <button class="palette-option" type="button" data-palette-choice="${palette.id}" aria-label="${escapeHtml(palette.name)}">
      <span style="background:${palette.dark}"></span><span style="background:${palette.light}"></span>
    </button>
  `).join("");
  grid.querySelectorAll("[data-palette-choice]").forEach((button) => {
    button.addEventListener("click", () => {
      state.preferences.palette = button.dataset.paletteChoice;
      applyPreferences();
    });
  });
}

function renderAuthState() {
  const profile = document.getElementById("discordProfile");
  const username = document.getElementById("discordUsername");
  const userId = document.getElementById("discordUserId");
  const avatar = document.getElementById("discordAvatar");
  if (state.authenticated && state.user) {
    username.textContent = state.user.username || "Usuário Discord";
    userId.textContent = state.user.userId || "Discord";
    avatar.innerHTML = state.user.avatar ? `<img src="${escapeHtml(state.user.avatar)}" alt="">` : "";
    if (!state.user.avatar) avatar.textContent = (state.user.username || "U").charAt(0).toUpperCase();
    profile.href = "#logout";
    profile.title = "Encerrar sessão Discord";
    document.getElementById("createButton").disabled = false;
    document.getElementById("categoriesButton").disabled = false;
    document.getElementById("startStudyButton").disabled = state.dueIds.length === 0;
  } else {
    username.textContent = "Entrar com Discord";
    userId.textContent = "Login necessário";
    avatar.textContent = "D";
    profile.href = API.discordLogin;
    profile.title = "Entrar com Discord";
    document.getElementById("createButton").disabled = true;
    document.getElementById("categoriesButton").disabled = true;
    document.getElementById("startStudyButton").disabled = true;
  }
}

async function loadLibrary() {
  const [categoryData, deckData, cardData, dueData] = await Promise.all([
    apiRequest(API.categories),
    apiRequest(API.decks),
    apiRequest(API.cards),
    apiRequest(API.due),
  ]);
  state.categories = categoryData.categories || [];
  state.decks = (deckData.decks || []).map(normalizeDeck);
  state.cards = (cardData.cards || []).map(normalizeCard);
  state.dueIds = (dueData.cards || []).map((card) => card.id);
  refreshAll();
}

async function initializeAuth() {
  try {
    const data = await apiRequest(API.me);
    state.authenticated = true;
    state.user = data.user;
    renderAuthState();
    await loadLibrary();
  } catch (error) {
    if (error.message.includes("HTTP 401")) {
      state.authenticated = false;
      state.user = null;
      state.categories = [];
      state.decks = [];
      state.cards = [];
      state.dueIds = [];
      refreshAll();
      renderAuthState();
      return;
    }
    toast(error.message);
  }
}

function populateCategorySelects() {
  const options = state.categories.map((category) =>
    `<option value="${escapeHtml(category.id)}">${escapeHtml(category.name)}</option>`
  ).join("");
  const placeholder = state.categories.length ? "" : `<option value="">Crie uma categoria primeiro</option>`;
  document.getElementById("manualCategory").innerHTML = placeholder + options;
  document.getElementById("importCategory").innerHTML = placeholder + options;
}

function renderCategoryTabs() {
  const tabs = document.getElementById("categoryTabs");
  if (!state.authenticated) {
    tabs.innerHTML = "";
    return;
  }
  let html = `<button class="category-tab${state.activeCategory === "all" ? " active" : ""}" type="button" data-category="all">Todas · ${state.decks.length}</button>`;
  html += state.categories.map((category) => {
    const count = state.decks.filter((deck) => deck.categoryId === category.id).length;
    return `<button class="category-tab${state.activeCategory === category.id ? " active" : ""}" type="button" data-category="${escapeHtml(category.id)}">${escapeHtml(category.name)} · ${count}</button>`;
  }).join("");
  tabs.innerHTML = html;
  tabs.querySelectorAll("[data-category]").forEach((button) => button.addEventListener("click", () => {
    state.activeCategory = button.dataset.category;
    renderCategoryTabs();
    renderDeckGroups();
  }));
}

function cardsForDeck(deckId) {
  const query = state.search.trim().toLowerCase();
  return state.cards.filter((card) => card.deckId === deckId &&
    (!query || card.front.toLowerCase().includes(query) || card.back.toLowerCase().includes(query)));
}

function renderDeckGroups() {
  const container = document.getElementById("deckGroups");
  if (!state.authenticated) {
    container.innerHTML = `<div class="empty-state"><strong>Entre para acessar sua biblioteca</strong><span>Seus conjuntos e cartões ficam vinculados à sua conta Discord.</span></div>`;
    return;
  }
  const decks = state.decks.filter((deck) =>
    (state.activeCategory === "all" || deck.categoryId === state.activeCategory) &&
    (!state.search.trim() || deck.name.toLowerCase().includes(state.search.trim().toLowerCase()) ||
      cardsForDeck(deck.id).length > 0)
  );
  if (!decks.length) {
    container.innerHTML = `<div class="empty-state"><strong>Nenhum conjunto encontrado</strong><span>Crie um conjunto com cartões ou ajuste os filtros.</span></div>`;
    return;
  }

  container.innerHTML = "";
  decks.forEach((deck) => {
    const category = state.categories.find((item) => item.id === deck.categoryId);
    const deckCards = cardsForDeck(deck.id);
    const pageSize = 5;
    const pageCount = Math.max(1, Math.ceil(deckCards.length / pageSize));
    const currentPage = Math.min(state.pages[deck.id] || 0, pageCount - 1);
    state.pages[deck.id] = currentPage;
    const visibleCards = deckCards.slice(currentPage * pageSize, currentPage * pageSize + pageSize);
    const section = document.createElement("section");
    section.className = "deck-section";
    section.innerHTML = `
      <div class="deck-heading">
        <div class="deck-title">
          <h3>${escapeHtml(deck.name)}</h3>
          <span class="deck-category" style="--category-color:${escapeHtml(category?.color || deck.categoryColor)}">
            ${iconGlyph(category?.icon || deck.categoryIcon)} ${escapeHtml(category?.name || deck.categoryName)}
          </span>
          <span class="deck-count">${deck.cardCount} ${deck.cardCount === 1 ? "cartão" : "cartões"}</span>
        </div>
        <div class="deck-heading-actions">
          <button class="button button-secondary" type="button" data-study-deck="${escapeHtml(deck.id)}">Estudar</button>
          <button class="button button-secondary" type="button" data-add-deck="${escapeHtml(deck.id)}">Adicionar</button>
          <button class="button button-secondary" type="button" data-rename-deck="${escapeHtml(deck.id)}">Renomear</button>
          <button class="button button-secondary" type="button" data-delete-deck="${escapeHtml(deck.id)}">Excluir conjunto</button>
        </div>
      </div>
      <div class="deck-grid">
        ${visibleCards.length ? visibleCards.map((card, index) => {
          const rating = ["difficult", "good", "easy"].includes(card.lastRating) ? card.lastRating : null;
          const ratingText = rating ? `Última avaliação: ${ratingLabel(rating)}` : "";
          return `
            <article class="deck-card" style="--category-color:${escapeHtml(category?.color || deck.categoryColor)}">
              <span class="deck-card-index">Cartão ${currentPage * pageSize + index + 1}</span>
              ${rating ? `<span class="deck-card-rating-dot difficulty-${rating}" role="img" aria-label="${ratingText}" title="${ratingText}"></span>` : ""}
              <button class="deck-card-open" type="button" data-study-card="${escapeHtml(card.id)}">${escapeHtml(card.front)}</button>
              <span class="deck-card-meta">${nextReviewLabel(card.nextReviewAt)}</span>
              <div class="card-actions">
                <button type="button" data-edit-card="${escapeHtml(card.id)}">Editar</button>
                <button type="button" data-delete-card="${escapeHtml(card.id)}">Excluir</button>
              </div>
            </article>
          `;
        }).join("") : `<div class="empty-state deck-empty">Este conjunto ainda não tem cartões.</div>`}
      </div>
      ${pageCount > 1 ? `<div class="deck-pagination">${Array.from({ length: pageCount }, (_, index) =>
        `<button type="button" class="${index === currentPage ? "active" : ""}" data-deck-page="${escapeHtml(deck.id)}" data-page="${index}" aria-label="Página ${index + 1}">${index + 1}</button>`
      ).join("")}</div>` : ""}
    `;
    container.appendChild(section);
  });

  container.querySelectorAll("[data-study-card]").forEach((button) =>
    button.addEventListener("click", () => openStudy([button.dataset.studyCard])));
  container.querySelectorAll("[data-study-deck]").forEach((button) =>
    button.addEventListener("click", () => openStudy(state.cards.filter((card) => card.deckId === button.dataset.studyDeck).map((card) => card.id))));
  container.querySelectorAll("[data-add-deck]").forEach((button) =>
    button.addEventListener("click", () => openAddCard(button.dataset.addDeck)));
  container.querySelectorAll("[data-rename-deck]").forEach((button) =>
    button.addEventListener("click", () => renameDeck(button.dataset.renameDeck)));
  container.querySelectorAll("[data-delete-deck]").forEach((button) =>
    button.addEventListener("click", () => deleteDeck(button.dataset.deleteDeck)));
  container.querySelectorAll("[data-edit-card]").forEach((button) =>
    button.addEventListener("click", () => openEditCard(button.dataset.editCard)));
  container.querySelectorAll("[data-delete-card]").forEach((button) =>
    button.addEventListener("click", () => deleteCard(button.dataset.deleteCard)));
  container.querySelectorAll("[data-deck-page]").forEach((button) => button.addEventListener("click", () => {
    state.pages[button.dataset.deckPage] = Number(button.dataset.page);
    renderDeckGroups();
  }));
}

function iconGlyph(icon) {
  const icons = { book: "▤", science: "◌", language: "文", code: "</>", history: "◷", star: "★" };
  return icons[icon] || "▤";
}

function nextReviewLabel(nextReviewAt) {
  if (!nextReviewAt) return "Pendente";
  const date = new Date(nextReviewAt);
  if (Number.isNaN(date.getTime())) return "Pendente";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(date);
  target.setHours(0, 0, 0, 0);
  const diff = Math.round((target - today) / 86400000);
  if (diff <= 0) return "Pendente hoje";
  if (diff === 1) return "Próxima revisão: amanhã";
  return `Próxima revisão: ${target.toLocaleDateString("pt-BR")}`;
}

function renderDueSummary() {
  const count = state.dueIds.length;
  document.getElementById("dueSummary").textContent = count === 1
    ? "1 cartão precisa ser revisado hoje."
    : `${count} cartões precisam ser revisados hoje.`;
  document.getElementById("startStudyButton").disabled = !state.authenticated || count === 0;
}

function refreshAll() {
  populateCategorySelects();
  renderCategoryTabs();
  renderDeckGroups();
  renderDueSummary();
  renderCategoryList();
}

function renderStudyCard() {
  const card = state.cards.find((item) => item.id === state.studyQueue[state.studyIndex]);
  if (!card) {
    showStudyCompletion();
    return;
  }
  state.studyComplete = false;
  document.getElementById("studyStage").hidden = false;
  document.getElementById("reviewActions").hidden = false;
  document.getElementById("studyCompletion").hidden = true;
  const category = state.categories.find((item) => item.id === card.categoryId);
  const flashcard = document.getElementById("flashcard");
  flashcard.classList.remove("flipped");
  flashcard.setAttribute("aria-pressed", "false");
  document.querySelectorAll("[data-rating]").forEach((button) => { button.disabled = true; });
  document.getElementById("studyCardCategory").textContent = category?.name || "Conjunto";
  document.getElementById("studyCardFront").textContent = card.front;
  document.getElementById("studyCardBack").textContent = card.back;
  updateStudyNavigation();
  updateStudyProgress();
}

function updateStudyNavigation() {
  document.getElementById("studyPrevious").disabled =
    state.studyIndex === 0 || state.studyReviewSubmitting;
  document.getElementById("studyNext").disabled =
    state.studyIndex === state.studyQueue.length - 1 || state.studyReviewSubmitting;
}

function updateStudyProgress() {
  const total = state.studyQueue.length;
  const position = state.studyComplete ? total : Math.min(state.studyIndex + 1, total);
  const percent = total ? Math.round((position / total) * 100) : 0;
  document.getElementById("studyProgressText").textContent = `${position} de ${total}`;
  document.getElementById("studyReviewedText").textContent =
    `${state.studyReviewedIds.size} revisado${state.studyReviewedIds.size === 1 ? "" : "s"}`;
  document.getElementById("studyProgressBar").style.width = `${percent}%`;
  document.getElementById("studyProgressTrack").setAttribute("aria-valuenow", String(percent));
}

function showStudyCompletion() {
  state.studyComplete = true;
  document.getElementById("studyStage").hidden = true;
  document.getElementById("reviewActions").hidden = true;
  document.getElementById("studyCompletion").hidden = false;
  const reviewed = state.studyReviewedIds.size;
  document.getElementById("studyCompletionSummary").textContent =
    `Você revisou ${reviewed} ${reviewed === 1 ? "cartão" : "cartões"} nesta sessão.`;
  updateStudyProgress();
}

function flipStudyCard() {
  if (state.studyComplete || state.studyReviewSubmitting) return;
  const flashcard = document.getElementById("flashcard");
  const flipped = flashcard.classList.toggle("flipped");
  flashcard.setAttribute("aria-pressed", String(flipped));
  document.querySelectorAll("[data-rating]").forEach((button) => {
    button.disabled = !flipped || state.studyReviewSubmitting;
  });
}

function navigateStudy(step) {
  if (state.studyReviewSubmitting || state.studyComplete) return;
  const nextIndex = state.studyIndex + step;
  if (nextIndex < 0 || nextIndex >= state.studyQueue.length) return;
  state.studyIndex = nextIndex;
  renderStudyCard();
}

function nextUnreviewedStudyIndex() {
  const total = state.studyQueue.length;
  for (let offset = 1; offset <= total; offset += 1) {
    const index = (state.studyIndex + offset) % total;
    if (!state.studyReviewedIds.has(state.studyQueue[index])) return index;
  }
  return -1;
}

function isStudyTypingTarget(target) {
  return target instanceof Element &&
    (target.matches("input, textarea, select") ||
      (target instanceof HTMLElement && target.isContentEditable) ||
      Boolean(target.closest('[contenteditable="true"]')));
}

function handleStudyKeydown(event) {
  const modal = document.getElementById("studyModal");
  if (!modal.open || isStudyTypingTarget(event.target)) return;
  if (event.key === "ArrowRight") {
    event.preventDefault();
    navigateStudy(1);
    return;
  }
  if (event.key === "ArrowLeft") {
    event.preventDefault();
    navigateStudy(-1);
    return;
  }
  if ((event.key === " " || event.key === "Enter") &&
      !(event.target instanceof Element && event.target.closest("button, a"))) {
    event.preventDefault();
    flipStudyCard();
  }
}

function handleStudyPointerDown(event) {
  if (event.pointerType !== "touch") return;
  state.studySwipeStart = { x: event.clientX, y: event.clientY };
}

function handleStudyPointerUp(event) {
  const start = state.studySwipeStart;
  state.studySwipeStart = null;
  if (!start || event.pointerType !== "touch") return;
  const deltaX = event.clientX - start.x;
  const deltaY = event.clientY - start.y;
  if (Math.abs(deltaX) < 48 || Math.abs(deltaX) < Math.abs(deltaY) * 1.25) return;
  state.ignoreFlashcardClickUntil = Date.now() + 400;
  navigateStudy(deltaX < 0 ? 1 : -1);
}

function openStudy(cardIds) {
  const ids = cardIds.filter((id) => state.cards.some((card) => card.id === id));
  if (!ids.length) {
    toast("Este conjunto não possui cartões para estudar.");
    return;
  }
  state.studyQueue = ids;
  state.studyIndex = 0;
  state.studyReviewedIds = new Set();
  state.studyReviewSubmitting = false;
  state.studyComplete = false;
  state.studySwipeStart = null;
  renderStudyCard();
  openDialog(document.getElementById("studyModal"));
}

async function rateCurrentCard(rating) {
  const cardId = state.studyQueue[state.studyIndex];
  if (!cardId || state.studyReviewSubmitting || state.studyComplete ||
      !document.getElementById("flashcard").classList.contains("flipped")) return;
  state.studyReviewSubmitting = true;
  updateStudyNavigation();
  document.querySelectorAll("[data-rating]").forEach((button) => { button.disabled = true; });
  let review;
  try {
    const result = await apiRequest(`/api/cards/${encodeURIComponent(cardId)}/review`, {
      method: "POST",
      body: { rating },
    });
    review = result.review;
    if (!review || review.rating !== rating) throw new Error("O servidor não confirmou a avaliação.");
  } catch (error) {
    state.studyReviewSubmitting = false;
    updateStudyNavigation();
    const flipped = document.getElementById("flashcard").classList.contains("flipped");
    document.querySelectorAll("[data-rating]").forEach((button) => { button.disabled = !flipped; });
    toast(error.message);
    return;
  }

  state.studyReviewSubmitting = false;
  state.studyReviewedIds.add(cardId);
  updateStudyProgress();
  toast(`Avaliação "${ratingLabel(rating)}" salva.`);
  const nextIndex = nextUnreviewedStudyIndex();
  if (nextIndex < 0) {
    showStudyCompletion();
  } else {
    state.studyIndex = nextIndex;
    renderStudyCard();
  }
  try {
    await loadLibrary();
  } catch (error) {
    toast(`Avaliação salva, mas a biblioteca não pôde ser atualizada: ${error.message}`);
  }
}

function ratingLabel(rating) {
  return { difficult: "Difícil", good: "Bom", easy: "Fácil" }[rating] || rating;
}

async function deleteCard(cardId) {
  const card = state.cards.find((item) => item.id === cardId);
  if (!card || !window.confirm("Excluir este cartão e seu histórico de revisão?")) return;
  try {
    await apiRequest(`/api/cards/${encodeURIComponent(cardId)}`, { method: "DELETE" });
    if (document.getElementById("studyModal").open) document.getElementById("studyModal").close();
    await loadLibrary();
    toast("Cartão e histórico excluídos.");
  } catch (error) {
    toast(error.message);
  }
}

async function renameDeck(deckId) {
  const deck = state.decks.find((item) => item.id === deckId);
  if (!deck) return;
  const name = window.prompt("Nome do conjunto", deck.name);
  if (!name || !name.trim()) return;
  try {
    await apiRequest(`/api/decks/${encodeURIComponent(deckId)}`, {
      method: "PATCH",
      body: { name: name.trim() },
    });
    await loadLibrary();
    toast("Conjunto renomeado.");
  } catch (error) {
    toast(error.message);
  }
}

async function deleteDeck(deckId) {
  const deck = state.decks.find((item) => item.id === deckId);
  if (!deck || !window.confirm(`Excluir o conjunto "${deck.name}", seus ${deck.cardCount} cartões e todo o histórico de revisão?`)) return;
  try {
    await apiRequest(`/api/decks/${encodeURIComponent(deckId)}`, { method: "DELETE" });
    await loadLibrary();
    toast("Conjunto, cartões e histórico excluídos.");
  } catch (error) {
    toast(error.message);
  }
}

function openAddCard(deckId) {
  const deck = state.decks.find((item) => item.id === deckId);
  if (!deck) return;
  state.addToDeckId = deckId;
  document.getElementById("addCardDeckName").textContent = `Adicionar ao conjunto: ${deck.name}`;
  document.getElementById("addCardForm").reset();
  openDialog(document.getElementById("addCardModal"));
}

function openEditCard(cardId) {
  const card = state.cards.find((item) => item.id === cardId);
  if (!card) return;
  state.editCardId = cardId;
  document.getElementById("editCardFront").value = card.front;
  document.getElementById("editCardBack").value = card.back;
  openDialog(document.getElementById("editCardModal"));
}

function renderCategoryList() {
  const list = document.getElementById("categoryList");
  if (!list) return;
  list.innerHTML = state.categories.map((category) => {
    const deckCount = state.decks.filter((deck) => deck.categoryId === category.id).length;
    return `<div class="category-row">
      <span class="category-icon" style="background:${escapeHtml(category.color)}" aria-hidden="true">${iconGlyph(category.icon)}</span>
      <strong>${escapeHtml(category.name)} · ${deckCount} conjuntos</strong>
      <div class="category-row-actions">
        <button class="button button-secondary" type="button" data-rename-category="${escapeHtml(category.id)}">Renomear</button>
        <button class="button button-secondary" type="button" data-delete-category="${escapeHtml(category.id)}">Excluir</button>
      </div>
    </div>`;
  }).join("");
  list.querySelectorAll("[data-rename-category]").forEach((button) => button.addEventListener("click", () => {
    renameCategory(button.dataset.renameCategory);
  }));
  list.querySelectorAll("[data-delete-category]").forEach((button) => button.addEventListener("click", () => {
    deleteCategory(button.dataset.deleteCategory);
  }));
}

async function renameCategory(categoryId) {
  const category = state.categories.find((item) => item.id === categoryId);
  if (!category) return;
  const name = window.prompt("Novo nome da categoria", category.name);
  if (!name || !name.trim()) return;
  try {
    await apiRequest(`/api/categories/${encodeURIComponent(categoryId)}`, {
      method: "PATCH",
      body: { name: name.trim() },
    });
    await loadLibrary();
    toast("Categoria renomeada.");
  } catch (error) {
    toast(error.message);
  }
}

async function deleteCategory(categoryId) {
  const category = state.categories.find((item) => item.id === categoryId);
  if (!category || !window.confirm(`Excluir a categoria "${category.name}"?`)) return;
  try {
    await apiRequest(`/api/categories/${encodeURIComponent(categoryId)}`, { method: "DELETE" });
    if (state.activeCategory === categoryId) state.activeCategory = "all";
    await loadLibrary();
    toast("Categoria excluída.");
  } catch (error) {
    toast(error.message);
  }
}

const PDF_JS_BASE_URL = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build";
let pdfJsPromise = null;

function getImportFormat(file) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  if (extension !== "txt" && extension !== "pdf") {
    throw new Error("Formato não suportado. Selecione somente um arquivo TXT ou PDF.");
  }
  const declaredType = file.type.toLowerCase();
  const allowedTypes = extension === "txt"
    ? ["", "text/plain", "application/octet-stream"]
    : ["", "application/pdf", "application/octet-stream"];
  if (!allowedTypes.includes(declaredType)) {
    throw new Error("O tipo do arquivo não corresponde à extensão TXT ou PDF.");
  }
  return extension;
}

function parseFlashcardText(text) {
  const cards = [];
  let card = null;
  let section = null;
  const saveCard = () => {
    if (!card) return;
    const front = card.front.join("\n").trim();
    const back = card.back.join("\n").trim();
    if (front && back) cards.push({ front, back });
  };

  for (const line of text.replace(/\r\n?/g, "\n").split("\n")) {
    const question = line.match(/^\s*Pergunta:\s*(.*)$/i);
    if (question) {
      saveCard();
      card = { front: [], back: [] };
      section = "front";
      if (question[1]) card.front.push(question[1]);
      continue;
    }

    const answer = line.match(/^\s*Resposta:\s*(.*)$/i);
    if (answer) {
      if (!card || section !== "front") {
        throw new Error("Cada cartão deve ter uma seção Pergunta: seguida por Resposta:.");
      }
      section = "back";
      if (answer[1]) card.back.push(answer[1]);
      continue;
    }

    if (card && section) card[section].push(line);
  }

  saveCard();
  return cards;
}

async function loadPdfJs() {
  if (!pdfJsPromise) {
    pdfJsPromise = import(`${PDF_JS_BASE_URL}/pdf.min.mjs`)
      .then((pdfjs) => {
        pdfjs.GlobalWorkerOptions.workerSrc = `${PDF_JS_BASE_URL}/pdf.worker.min.mjs`;
        return pdfjs;
      })
      .catch((error) => {
        pdfJsPromise = null;
        throw new Error(`Não foi possível carregar o leitor de PDF: ${error.message}`);
      });
  }
  return pdfJsPromise;
}

async function readPdfText(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const header = new TextDecoder().decode(bytes.subarray(0, 1024));
  if (!header.includes("%PDF-")) {
    throw new Error("O arquivo selecionado não contém um PDF válido.");
  }

  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({ data: bytes });
  const pdf = await loadingTask.promise;
  const pages = [];
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      let pageText = "";
      for (const item of content.items) {
        if (typeof item.str !== "string") continue;
        pageText += item.str;
        pageText += item.hasEOL ? "\n" : " ";
      }
      pages.push(pageText.trim());
    }
  } finally {
    await loadingTask.destroy();
  }
  return pages.join("\n\n");
}

function renderImportPreview() {
  const preview = document.getElementById("importPreview");
  document.getElementById("previewCount").textContent = `${state.importItems.length} item(ns)`;
  preview.innerHTML = state.importItems.length ? state.importItems.map((item, index) => `
    <div class="preview-item" data-preview-index="${index}">
      <textarea rows="3" aria-label="Pergunta do item ${index + 1}" data-preview-front>${escapeHtml(item.front)}</textarea>
      <textarea rows="3" aria-label="Resposta do item ${index + 1}" data-preview-back>${escapeHtml(item.back)}</textarea>
      <button class="icon-button" type="button" data-remove-preview aria-label="Remover item ${index + 1}">×</button>
    </div>
  `).join("") : `<div class="empty-state">Nenhum cartão identificado.</div>`;
  preview.querySelectorAll("[data-preview-front]").forEach((textarea) => textarea.addEventListener("input", () => {
    state.importItems[Number(textarea.closest("[data-preview-index]").dataset.previewIndex)].front = textarea.value;
    updateImportButton();
  }));
  preview.querySelectorAll("[data-preview-back]").forEach((textarea) => textarea.addEventListener("input", () => {
    state.importItems[Number(textarea.closest("[data-preview-index]").dataset.previewIndex)].back = textarea.value;
    updateImportButton();
  }));
  preview.querySelectorAll("[data-remove-preview]").forEach((button) => button.addEventListener("click", () => {
    state.importItems.splice(Number(button.closest("[data-preview-index]").dataset.previewIndex), 1);
    renderImportPreview();
  }));
  updateImportButton();
}

function updateImportButton() {
  const valid = state.importItems.length > 0 &&
    state.importItems.every((item) => item.front.trim() && item.back.trim()) &&
    ["txt", "pdf"].includes(state.importFormat);
  document.getElementById("confirmImportButton").disabled = !valid || !state.categories.length || !state.authenticated;
}

function bindCreateMenu() {
  const button = document.getElementById("createButton");
  const menu = document.getElementById("createMenu");
  button.addEventListener("click", () => {
    if (!state.authenticated) return;
    const expanded = menu.hidden;
    menu.hidden = !expanded;
    button.setAttribute("aria-expanded", String(expanded));
  });
  document.querySelectorAll("[data-open-manual]").forEach((item) => item.addEventListener("click", () => {
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (!state.categories.length) {
      toast("Crie uma categoria antes de criar conjuntos.");
      openDialog(document.getElementById("categoriesModal"));
      return;
    }
    document.getElementById("manualForm").reset();
    openDialog(document.getElementById("manualModal"));
  }));
  document.querySelectorAll("[data-open-import]").forEach((item) => item.addEventListener("click", () => {
    menu.hidden = true;
    button.setAttribute("aria-expanded", "false");
    if (!state.categories.length) {
      toast("Crie uma categoria antes de importar conjuntos.");
      openDialog(document.getElementById("categoriesModal"));
      return;
    }
    state.importItems = [];
    state.importFormat = null;
    document.getElementById("importForm").reset();
    renderImportPreview();
    openDialog(document.getElementById("importModal"));
  }));
  document.addEventListener("click", (event) => {
    if (!event.target.closest(".create-wrap")) {
      menu.hidden = true;
      button.setAttribute("aria-expanded", "false");
    }
  });
}

function bindForms() {
  document.getElementById("manualForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = document.getElementById("manualDeckName").value.trim();
    const categoryId = document.getElementById("manualCategory").value;
    const front = document.getElementById("manualFront").value.trim();
    const back = document.getElementById("manualBack").value.trim();
    if (!name || !categoryId || !front || !back) {
      toast("Preencha nome do conjunto, categoria, pergunta e resposta.");
      return;
    }
    try {
      await apiRequest(API.decks, {
        method: "POST",
        body: { name, categoryId, cards: [{ front, back }] },
      });
      document.getElementById("manualModal").close();
      await loadLibrary();
      toast("Conjunto e cartão criados no D1.");
    } catch (error) {
      toast(error.message);
    }
  });

  document.getElementById("importFile").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    state.importItems = [];
    state.importFormat = null;
    renderImportPreview();
    if (!file) return;
    try {
      state.importFormat = getImportFormat(file);
      if (file.size > 2 * 1024 * 1024) {
        throw new Error("O arquivo deve ter no máximo 2 MB.");
      }
      const text = state.importFormat === "pdf" ? await readPdfText(file) : await file.text();
      state.importItems = parseFlashcardText(text);
      if (!state.importItems.length) {
        throw new Error("Nenhum cartão válido. Use os blocos Pergunta: e Resposta: em cada cartão.");
      }
      renderImportPreview();
    } catch (error) {
      state.importItems = [];
      state.importFormat = null;
      event.target.value = "";
      renderImportPreview();
      toast(error instanceof Error ? error.message : "Não foi possível ler o arquivo.");
    }
  });

  document.getElementById("importForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = document.getElementById("importDeckName").value.trim();
    const categoryId = document.getElementById("importCategory").value;
    if (!name || !categoryId || !state.importItems.length || !["txt", "pdf"].includes(state.importFormat)) {
      toast("Informe o nome, a categoria e um arquivo TXT ou PDF com cartões válidos.");
      return;
    }
    try {
      const result = await apiRequest(API.decks, {
        method: "POST",
        body: { name, categoryId, cards: state.importItems, importFormat: state.importFormat },
      });
      document.getElementById("importModal").close();
      await loadLibrary();
      toast(`Conjunto criado com ${result.deck.cardCount} cartões no D1.`);
    } catch (error) {
      toast(error.message);
    }
  });

  document.getElementById("addCardForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const front = document.getElementById("addCardFront").value.trim();
    const back = document.getElementById("addCardBack").value.trim();
    if (!state.addToDeckId || !front || !back) return;
    try {
      await apiRequest(`/api/decks/${encodeURIComponent(state.addToDeckId)}/cards`, {
        method: "POST",
        body: { front, back },
      });
      document.getElementById("addCardModal").close();
      await loadLibrary();
      toast("Cartão adicionado ao conjunto.");
    } catch (error) {
      toast(error.message);
    }
  });

  document.getElementById("editCardForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!state.editCardId) return;
    try {
      await apiRequest(`/api/cards/${encodeURIComponent(state.editCardId)}`, {
        method: "PATCH",
        body: {
          front: document.getElementById("editCardFront").value.trim(),
          back: document.getElementById("editCardBack").value.trim(),
        },
      });
      document.getElementById("editCardModal").close();
      await loadLibrary();
      toast("Cartão atualizado; histórico de revisão preservado.");
    } catch (error) {
      toast(error.message);
    }
  });

  document.getElementById("categoryForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = document.getElementById("categoryName").value.trim();
    const color = document.getElementById("categoryColor").value;
    const icon = document.getElementById("categoryIcon").value;
    if (!name) return;
    try {
      await apiRequest(API.categories, { method: "POST", body: { name, color, icon } });
      form.reset();
      await loadLibrary();
      toast("Categoria criada.");
    } catch (error) {
      toast(error.message);
    }
  });
}

function bindGlobalActions() {
  document.getElementById("categoriesButton").addEventListener("click", () => {
    renderCategoryList();
    openDialog(document.getElementById("categoriesModal"));
  });
  document.getElementById("settingsButton").addEventListener("click", () => openDialog(document.getElementById("settingsModal")));
  document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => closeDialogFromButton(button)));
  document.querySelectorAll("dialog").forEach((dialog) => dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  }));
  document.getElementById("searchInput").addEventListener("input", (event) => {
    state.search = event.target.value;
    renderDeckGroups();
  });
  document.getElementById("startStudyButton").addEventListener("click", () => openStudy(state.dueIds));
  const flashcard = document.getElementById("flashcard");
  flashcard.addEventListener("click", () => {
    if (Date.now() < state.ignoreFlashcardClickUntil) return;
    flipStudyCard();
  });
  flashcard.addEventListener("pointerdown", handleStudyPointerDown);
  flashcard.addEventListener("pointerup", handleStudyPointerUp);
  flashcard.addEventListener("pointercancel", () => { state.studySwipeStart = null; });
  document.getElementById("studyPrevious").addEventListener("click", () => navigateStudy(-1));
  document.getElementById("studyNext").addEventListener("click", () => navigateStudy(1));
  document.getElementById("studyBackToLibrary").addEventListener("click", () => {
    document.getElementById("studyModal").close();
  });
  document.addEventListener("keydown", handleStudyKeydown);
  document.querySelectorAll("[data-rating]").forEach((button) =>
    button.addEventListener("click", () => rateCurrentCard(button.dataset.rating)));
  document.querySelectorAll("[data-theme-choice]").forEach((button) => button.addEventListener("click", () => {
    state.preferences.theme = button.dataset.themeChoice;
    applyPreferences();
  }));
  document.getElementById("discordProfile").addEventListener("click", async (event) => {
    if (!state.authenticated) return;
    event.preventDefault();
    try {
      await apiRequest(API.logout, { method: "POST" });
      window.location.assign("/");
    } catch (error) {
      toast(error.message);
    }
  });
}

function initialize() {
  applyPreferences();
  renderPaletteGrid();
  bindCreateMenu();
  bindForms();
  bindGlobalActions();
  renderAuthState();
  refreshAll();
  initializeAuth();
}

initialize();
