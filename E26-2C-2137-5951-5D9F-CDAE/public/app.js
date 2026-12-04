const elements = {
  authLoading: document.getElementById("authLoading"),
  loggedOutActions: document.getElementById("loggedOutActions"),
  userMenu: document.getElementById("userMenu"),
  userProfileLink: document.getElementById("userProfileLink"),
  userAvatar: document.getElementById("userAvatar"),
  userAvatarFallback: document.getElementById("userAvatarFallback"),
  userName: document.getElementById("userName"),
  logoutButton: document.getElementById("logoutButton"),
  newArticleButton: document.getElementById("newArticleButton"),

  globalMessage: document.getElementById("globalMessage"),
  homeLink: document.getElementById("homeLink"),
  homeNavLink: document.getElementById("homeNavLink"),
  homeView: document.getElementById("homeView"),
  articlesLoading: document.getElementById("articlesLoading"),
  articlesError: document.getElementById("articlesError"),
  articlesEmpty: document.getElementById("articlesEmpty"),
  articlesList: document.getElementById("articlesList"),

  articleView: document.getElementById("articleView"),
  articleBackLink: document.getElementById("articleBackLink"),
  articleLoading: document.getElementById("articleLoading"),
  articleError: document.getElementById("articleError"),
  articleDetail: document.getElementById("articleDetail"),
  articleAuthorLink: document.getElementById("articleAuthorLink"),
  articleAuthorAvatar: document.getElementById("articleAuthorAvatar"),
  articleAuthorAvatarFallback: document.getElementById(
    "articleAuthorAvatarFallback"
  ),
  articleAuthorName: document.getElementById("articleAuthorName"),
  articleDate: document.getElementById("articleDate"),
  articleTitle: document.getElementById("articleTitle"),
  articleBody: document.getElementById("articleBody"),
  articleOwnerActions: document.getElementById("articleOwnerActions"),
  editArticleButton: document.getElementById("editArticleButton"),
  deleteArticleButton: document.getElementById("deleteArticleButton"),

  likeButton: document.getElementById("likeButton"),
  likeCount: document.getElementById("likeCount"),
  likeSignInNotice: document.getElementById("likeSignInNotice"),

  commentsLoading: document.getElementById("commentsLoading"),
  commentsError: document.getElementById("commentsError"),
  commentsEmpty: document.getElementById("commentsEmpty"),
  commentsList: document.getElementById("commentsList"),
  commentSignInNotice: document.getElementById("commentSignInNotice"),
  commentForm: document.getElementById("commentForm"),
  commentContent: document.getElementById("commentContent"),
  submitCommentButton: document.getElementById("submitCommentButton"),
  commentFormMessage: document.getElementById("commentFormMessage"),

  authorView: document.getElementById("authorView"),
  authorBackLink: document.getElementById("authorBackLink"),
  authorLoading: document.getElementById("authorLoading"),
  authorError: document.getElementById("authorError"),
  authorProfile: document.getElementById("authorProfile"),
  authorAvatar: document.getElementById("authorAvatar"),
  authorAvatarFallback: document.getElementById("authorAvatarFallback"),
  authorName: document.getElementById("authorName"),
  authorArticleCount: document.getElementById("authorArticleCount"),
  authorArticleCountLabel: document.getElementById(
    "authorArticleCountLabel"
  ),
  authorArticlesEmpty: document.getElementById("authorArticlesEmpty"),
  authorArticlesList: document.getElementById("authorArticlesList"),

  editorSection: document.getElementById("editorSection"),
  editorHeading: document.getElementById("editorHeading"),
  cancelArticleButton: document.getElementById("cancelArticleButton"),
  articleForm: document.getElementById("articleForm"),
  articleTitleInput: document.getElementById("articleTitleInput"),
  articleContentInput: document.getElementById("articleContentInput"),
  articleFormMessage: document.getElementById("articleFormMessage"),
  saveArticleButton: document.getElementById("saveArticleButton"),

  articleCardTemplate: document.getElementById("articleCardTemplate"),
  commentTemplate: document.getElementById("commentTemplate"),
};

const state = {
  user: null,
  authReady: false,
  routeVersion: 0,
  currentArticle: null,
  currentAuthor: null,
  editorMode: "create",
  articleSaving: false,
  commentSaving: false,
  articleDeleting: false,
  likeBusy: false,
  likeLoaded: false,
  liked: false,
  likes: 0,
  globalMessageTimer: 0,
};

class ApiError extends Error {
  constructor(code, status = 0) {
    super(code);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

const API_ERROR_MESSAGES = {
  unauthorized: "Sua sessão não está ativa. Entre com o Discord para continuar.",
  forbidden: "Esta operação só pode ser realizada pelo autor do artigo.",
  forbidden_origin: "A solicitação foi recusada. Atualize a página e tente novamente.",
  invalid_json: "Os dados enviados não puderam ser lidos.",
  invalid_payload: "Confira os dados informados e tente novamente.",
  title_and_content_required: "Informe o título e o conteúdo do artigo.",
  title_too_long: "O título pode ter no máximo 160 caracteres.",
  content_too_long: "O conteúdo ultrapassa o limite permitido.",
  content_required: "Escreva um comentário antes de publicar.",
  article_not_found: "Este artigo não foi encontrado ou já foi removido.",
  author_not_found: "Este perfil de autor não foi encontrado.",
  authenticated_user_not_found:
    "Não foi possível localizar seu perfil Discord. Entre novamente.",
  article_creation_failed: "Não foi possível publicar o artigo.",
  article_update_failed: "Não foi possível salvar as alterações.",
  article_delete_failed: "Não foi possível excluir o artigo.",
  comment_list_failed: "Não foi possível carregar os comentários.",
  comment_creation_failed: "Não foi possível publicar o comentário.",
  article_likes_read_failed: "Não foi possível carregar as curtidas.",
  article_like_failed: "Não foi possível curtir este artigo.",
  article_unlike_failed: "Não foi possível remover a curtida.",
  author_profile_failed: "Não foi possível carregar o perfil do autor.",
  database_unavailable: "O serviço de dados está temporariamente indisponível.",
  database_query_failed: "Não foi possível consultar os dados.",
  database_write_failed: "Não foi possível salvar os dados.",
  session_configuration_error:
    "O serviço de autenticação está temporariamente indisponível.",
  session_verification_failed:
    "Não foi possível verificar sua sessão. Tente novamente.",
  method_not_allowed: "Esta operação não está disponível.",
  invalid_article_id: "O identificador do artigo é inválido.",
  invalid_author_id: "O identificador do autor é inválido.",
  invalid_response: "O servidor retornou uma resposta inesperada.",
};

function getErrorMessage(error, fallback) {
  if (error instanceof ApiError) {
    return API_ERROR_MESSAGES[error.code] || fallback;
  }

  return fallback;
}

async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set("Accept", "application/json");

  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let response;

  try {
    response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      mode: "same-origin",
      ...options,
      headers,
    });
  } catch {
    throw new ApiError("network_error");
  }

  let data = null;

  try {
    data = await response.json();
  } catch {
    if (response.ok) {
      throw new ApiError("invalid_response", response.status);
    }
  }

  if (!response.ok) {
    const code =
      data &&
      typeof data === "object" &&
      typeof data.error === "string"
        ? data.error
        : `http_${response.status}`;

    throw new ApiError(code, response.status);
  }

  if (
    data === null ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    throw new ApiError("invalid_response", response.status);
  }

  return data;
}

function normalizeArticleId(value) {
  if (typeof value !== "string" && typeof value !== "number") {
    return null;
  }

  const id = String(value);

  if (!/^[1-9]\d*$/.test(id)) {
    return null;
  }

  return Number.isSafeInteger(Number(id)) ? id : null;
}

function normalizeAuthorId(value) {
  if (typeof value !== "string" || !/^[1-9]\d{0,63}$/.test(value)) {
    return null;
  }

  return value;
}

function isValidUser(user) {
  return (
    user !== null &&
    typeof user === "object" &&
    normalizeAuthorId(user.id) !== null &&
    typeof user.username === "string" &&
    user.username.length > 0 &&
    (typeof user.avatar === "string" || user.avatar === null)
  );
}

function isValidArticle(article) {
  return (
    article !== null &&
    typeof article === "object" &&
    normalizeArticleId(article.id) !== null &&
    typeof article.title === "string" &&
    typeof article.content === "string" &&
    article.author !== null &&
    typeof article.author === "object" &&
    normalizeAuthorId(article.author.id) !== null &&
    typeof article.author.username === "string" &&
    (typeof article.author.avatar === "string" ||
      article.author.avatar === null)
  );
}

function assertArticle(article) {
  if (!isValidArticle(article)) {
    throw new ApiError("invalid_response");
  }
}

function clearChildren(element) {
  while (element.firstChild) {
    element.removeChild(element.firstChild);
  }
}

function routeHref(type, id) {
  const params = new URLSearchParams();
  params.set(type, id);
  return `/?${params.toString()}`;
}

function setDate(timeElement, value) {
  if (typeof value !== "string" || value.length === 0) {
    timeElement.textContent = "";
    timeElement.removeAttribute("datetime");
    return;
  }

  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:/.test(value)
    ? `${value.replace(" ", "T")}Z`
    : value;
  const date = new Date(normalized);

  if (Number.isNaN(date.getTime())) {
    timeElement.textContent = "";
    timeElement.removeAttribute("datetime");
    return;
  }

  timeElement.dateTime = date.toISOString();
  timeElement.title = date.toLocaleString("pt-BR");
  timeElement.textContent = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
  }).format(date);
}

function setAvatar(image, fallback, avatarUrl, username) {
  const initial =
    typeof username === "string" && username.trim()
      ? Array.from(username.trim())[0].toLocaleUpperCase("pt-BR")
      : "?";

  fallback.textContent = initial;
  fallback.hidden = false;
  image.hidden = true;
  image.removeAttribute("src");
  image.onerror = null;

  if (typeof avatarUrl !== "string" || avatarUrl.length === 0) {
    return;
  }

  let parsedUrl;

  try {
    parsedUrl = new URL(avatarUrl);
  } catch {
    return;
  }

  if (
    parsedUrl.protocol !== "https:" ||
    parsedUrl.hostname !== "cdn.discordapp.com" ||
    parsedUrl.username ||
    parsedUrl.password ||
    parsedUrl.port
  ) {
    return;
  }

  image.onerror = () => {
    image.hidden = true;
    image.removeAttribute("src");
    fallback.hidden = false;
  };

  image.src = parsedUrl.href;
  image.hidden = false;
  fallback.hidden = true;
}

function showGlobalMessage(message, type = "info") {
  elements.globalMessage.textContent = message;
  elements.globalMessage.dataset.type = type;
  elements.globalMessage.hidden = false;

  if (state.globalMessageTimer) {
    window.clearTimeout(state.globalMessageTimer);
  }

  state.globalMessageTimer = window.setTimeout(() => {
    elements.globalMessage.hidden = true;
    elements.globalMessage.removeAttribute("data-type");
    state.globalMessageTimer = 0;
  }, 7000);
}

function showStateError(element, error, fallback) {
  element.textContent = getErrorMessage(error, fallback);
  element.hidden = false;
}

function showFormMessage(element, message, type = "info") {
  element.textContent = message;
  element.dataset.type = type;
  element.hidden = false;
}

function clearFormMessage(element) {
  element.textContent = "";
  element.hidden = true;
  element.removeAttribute("data-type");
}

function updateLikeControls() {
  elements.likeCount.textContent = String(state.likes);
  elements.likeButton.setAttribute(
    "aria-pressed",
    state.liked ? "true" : "false"
  );
  elements.likeButton.setAttribute(
    "aria-label",
    state.liked ? "Remover curtida" : "Curtir artigo"
  );
  elements.likeButton.disabled =
    !state.authReady ||
    !state.user ||
    !state.likeLoaded ||
    state.likeBusy;

  elements.likeSignInNotice.hidden =
    !state.authReady || Boolean(state.user);
}

function updateArticleOwnerControls() {
  const isOwner =
    Boolean(state.user) &&
    Boolean(state.currentArticle) &&
    String(state.user.id) === String(state.currentArticle.author.id);

  elements.articleOwnerActions.hidden = !isOwner;
}

function renderAuth() {
  elements.authLoading.hidden = state.authReady;
  elements.loggedOutActions.hidden =
    !state.authReady || Boolean(state.user);
  elements.userMenu.hidden = !state.user;
  elements.newArticleButton.hidden =
    !state.authReady || !state.user;

  if (state.user) {
    elements.userName.textContent = state.user.username;
    elements.userProfileLink.href = routeHref(
      "author",
      state.user.id
    );
    elements.userProfileLink.dataset.authorId = state.user.id;
    elements.userProfileLink.setAttribute(
      "aria-label",
      `Abrir perfil de ${state.user.username}`
    );

    setAvatar(
      elements.userAvatar,
      elements.userAvatarFallback,
      state.user.avatar,
      state.user.username
    );
  } else {
    elements.userProfileLink.href = "/";
    elements.userProfileLink.removeAttribute("data-author-id");
    elements.userProfileLink.setAttribute(
      "aria-label",
      "Abrir perfil do usuário"
    );
    elements.userAvatar.hidden = true;
    elements.userAvatar.removeAttribute("src");
    elements.userAvatarFallback.textContent = "?";
    elements.userAvatarFallback.hidden = false;
  }

  elements.commentForm.hidden =
    !state.authReady || !state.user;
  elements.commentSignInNotice.hidden =
    !state.authReady || Boolean(state.user);

  updateLikeControls();
  updateArticleOwnerControls();
}

async function loadSession() {
  state.authReady = false;
  renderAuth();

  try {
    const data = await apiRequest("/api/auth/me");

    if (!isValidUser(data.user)) {
      throw new ApiError("invalid_response");
    }

    state.user = data.user;
  } catch (error) {
    state.user = null;

    const isExpectedGuest =
      error instanceof ApiError && error.status === 401;

    if (!isExpectedGuest) {
      showGlobalMessage(
        getErrorMessage(
          error,
          "Não foi possível verificar sua sessão."
        ),
        "error"
      );
    }
  } finally {
    state.authReady = true;
    renderAuth();
  }
}

function handleOAuthReturn() {
  const url = new URL(window.location.href);
  const loginSucceeded = url.searchParams.get("login") === "success";
  const authError = url.searchParams.get("auth_error");

  if (!loginSucceeded && !authError) {
    return;
  }

  url.searchParams.delete("login");
  url.searchParams.delete("auth_error");
  window.history.replaceState(
    window.history.state,
    "",
    `${url.pathname}${url.search}${url.hash}`
  );

  if (loginSucceeded) {
    showGlobalMessage("Login realizado com sucesso.", "success");
    return;
  }

  const knownAuthErrors = {
    invalid_state: "A validação do Discord expirou. Inicie o login novamente.",
    access_denied: "O login pelo Discord foi cancelado.",
    missing_code: "O Discord não retornou um código de autenticação.",
    token_exchange_failed: "Não foi possível concluir o login pelo Discord.",
    invalid_token_response: "O Discord retornou uma resposta de login inválida.",
    fetch_user_failed: "Não foi possível consultar seu perfil no Discord.",
    invalid_discord_profile: "O Discord retornou um perfil inválido.",
    missing_credentials: "A integração com o Discord não está configurada.",
    missing_session_secret: "A sessão do servidor não está configurada.",
    database_unavailable: "O banco está indisponível durante a autenticação.",
    database_write_failed: "Não foi possível salvar seu perfil Discord.",
    exception: "Ocorreu um erro ao autenticar com o Discord.",
  };

  showGlobalMessage(
    knownAuthErrors[authError] ||
      "Não foi possível concluir o login pelo Discord.",
    "error"
  );
}

function setActiveView(viewName) {
  elements.homeView.hidden = viewName !== "home";
  elements.articleView.hidden = viewName !== "article";
  elements.authorView.hidden = viewName !== "author";
}

function closeEditor() {
  state.editorMode = "create";
  state.articleSaving = false;
  elements.editorSection.hidden = true;
  elements.articleForm.reset();
  clearFormMessage(elements.articleFormMessage);
  elements.saveArticleButton.disabled = false;
  elements.saveArticleButton.textContent = "Publicar artigo";
}

function scrollToElement(element) {
  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  element.scrollIntoView({
    behavior: reducedMotion ? "auto" : "smooth",
    block: "start",
  });
}

function navigateToHome() {
  const url = new URL("/", window.location.origin);
  window.history.pushState(null, "", url.pathname);
  void renderCurrentRoute();

  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  window.scrollTo({
    top: 0,
    behavior: reducedMotion ? "auto" : "smooth",
  });
}

function navigateTo(type, id) {
  const normalizedId =
    type === "article"
      ? normalizeArticleId(id)
      : normalizeAuthorId(id);

  if (!normalizedId) {
    showGlobalMessage("O endereço solicitado é inválido.", "error");
    return;
  }

  closeEditor();
  window.history.pushState(null, "", routeHref(type, normalizedId));
  void renderCurrentRoute();

  const reducedMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  ).matches;

  window.scrollTo({
    top: 0,
    behavior: reducedMotion ? "auto" : "smooth",
  });
}

function renderArticleCards(articles, target) {
  clearChildren(target);

  for (const article of articles) {
    assertArticle(article);

    const fragment = elements.articleCardTemplate.content.cloneNode(true);
    const card = fragment.querySelector(".article-card");
    const articleLink = fragment.querySelector("[data-article-link]");
    const authorLink = fragment.querySelector("[data-author-link]");
    const title = fragment.querySelector("[data-article-title]");
    const excerpt = fragment.querySelector("[data-article-excerpt]");
    const authorName = fragment.querySelector("[data-author-name]");
    const authorAvatar = fragment.querySelector("[data-author-avatar]");
    const authorAvatarFallback = fragment.querySelector(
      "[data-author-avatar-fallback]"
    );
    const date = fragment.querySelector("[data-article-date]");

    const articleId = normalizeArticleId(article.id);
    const authorId = normalizeAuthorId(article.author.id);

    articleLink.href = routeHref("article", articleId);
    articleLink.dataset.articleId = articleId;
    authorLink.href = routeHref("author", authorId);
    authorLink.dataset.authorId = authorId;

    title.textContent = article.title;

    const plainContent = article.content.trim();
    excerpt.textContent =
      plainContent.length > 190
        ? `${plainContent.slice(0, 187)}...`
        : plainContent;

    authorName.textContent = article.author.username;
    setAvatar(
      authorAvatar,
      authorAvatarFallback,
      article.author.avatar,
      article.author.username
    );
    setDate(date, article.createdAt);

    target.appendChild(fragment);
  }
}

async function loadArticles(routeVersion) {
  elements.articlesLoading.hidden = false;
  elements.articlesError.hidden = true;
  elements.articlesEmpty.hidden = true;
  elements.articlesList.hidden = true;
  clearChildren(elements.articlesList);

  try {
    const data = await apiRequest("/api/articles");

    if (!Array.isArray(data.articles)) {
      throw new ApiError("invalid_response");
    }

    if (routeVersion !== state.routeVersion) {
      return;
    }

    elements.articlesLoading.hidden = true;

    if (data.articles.length === 0) {
      elements.articlesEmpty.hidden = false;
      return;
    }

    renderArticleCards(data.articles, elements.articlesList);
    elements.articlesList.hidden = false;
  } catch (error) {
    if (routeVersion !== state.routeVersion) {
      return;
    }

    elements.articlesLoading.hidden = true;
    showStateError(
      elements.articlesError,
      error,
      "Não foi possível carregar os artigos. Tente novamente."
    );
  }
}

function renderArticle(article) {
  assertArticle(article);

  state.currentArticle = article;

  elements.articleTitle.textContent = article.title;
  elements.articleBody.textContent = article.content;
  elements.articleAuthorName.textContent = article.author.username;
  elements.articleAuthorLink.href = routeHref(
    "author",
    article.author.id
  );
  elements.articleAuthorLink.dataset.authorId = article.author.id;

  setAvatar(
    elements.articleAuthorAvatar,
    elements.articleAuthorAvatarFallback,
    article.author.avatar,
    article.author.username
  );
  setDate(elements.articleDate, article.createdAt);

  elements.articleDetail.hidden = false;
  elements.articleLoading.hidden = true;
  elements.articleError.hidden = true;
  document.title = `${article.title} — Caderno`;

  updateArticleOwnerControls();
  updateLikeControls();
}

async function loadComments(articleId, routeVersion) {
  elements.commentsLoading.hidden = false;
  elements.commentsError.hidden = true;
  elements.commentsEmpty.hidden = true;
  elements.commentsList.hidden = true;
  clearChildren(elements.commentsList);

  try {
    const data = await apiRequest(
      `/api/articles/${encodeURIComponent(articleId)}/comments`
    );

    if (!Array.isArray(data.comments)) {
      throw new ApiError("invalid_response");
    }

    if (routeVersion !== state.routeVersion) {
      return;
    }

    elements.commentsLoading.hidden = true;

    if (data.comments.length === 0) {
      elements.commentsEmpty.hidden = false;
      return;
    }

    for (const comment of data.comments) {
      if (
        comment === null ||
        typeof comment !== "object" ||
        typeof comment.content !== "string" ||
        !comment.author ||
        typeof comment.author.username !== "string" ||
        normalizeAuthorId(comment.author.id) === null
      ) {
        throw new ApiError("invalid_response");
      }

      const fragment = elements.commentTemplate.content.cloneNode(true);
      const authorLink = fragment.querySelector(
        "[data-comment-author-link]"
      );
      const authorName = fragment.querySelector(
        "[data-comment-author]"
      );
      const avatar = fragment.querySelector("[data-comment-avatar]");
      const avatarFallback = fragment.querySelector(
        "[data-comment-avatar-fallback]"
      );
      const content = fragment.querySelector("[data-comment-content]");
      const date = fragment.querySelector("[data-comment-date]");

      authorLink.href = routeHref("author", comment.author.id);
      authorLink.dataset.authorId = comment.author.id;
      authorName.textContent = comment.author.username;
      content.textContent = comment.content;

      setAvatar(
        avatar,
        avatarFallback,
        comment.author.avatar,
        comment.author.username
      );
      setDate(date, comment.createdAt);

      elements.commentsList.appendChild(fragment);
    }

    elements.commentsList.hidden = false;
  } catch (error) {
    if (routeVersion !== state.routeVersion) {
      return;
    }

    elements.commentsLoading.hidden = true;
    showStateError(
      elements.commentsError,
      error,
      "Não foi possível carregar os comentários."
    );
  }
}

function updateLikeState(data) {
  if (
    !Number.isSafeInteger(data.likes) ||
    data.likes < 0 ||
    typeof data.liked !== "boolean"
  ) {
    throw new ApiError("invalid_response");
  }

  state.likes = data.likes;
  state.liked = data.liked;
  state.likeLoaded = true;
  updateLikeControls();
}

async function loadLikes(articleId, routeVersion) {
  state.likeLoaded = false;
  state.likes = 0;
  state.liked = false;
  updateLikeControls();

  try {
    const data = await apiRequest(
      `/api/articles/${encodeURIComponent(articleId)}/likes`
    );

    if (routeVersion !== state.routeVersion) {
      return;
    }

    updateLikeState(data);
  } catch (error) {
    if (routeVersion !== state.routeVersion) {
      return;
    }

    state.likeLoaded = false;
    updateLikeControls();
    showGlobalMessage(
      getErrorMessage(error, "Não foi possível carregar as curtidas."),
      "error"
    );
  }
}

async function loadArticle(articleId, routeVersion) {
  elements.articleLoading.hidden = false;
  elements.articleError.hidden = true;
  elements.articleDetail.hidden = true;
  elements.commentsLoading.hidden = false;
  elements.commentsError.hidden = true;
  elements.commentsEmpty.hidden = true;
  elements.commentsList.hidden = true;
  elements.likeCount.textContent = "0";

  try {
    const data = await apiRequest(
      `/api/articles/${encodeURIComponent(articleId)}`
    );

    if (routeVersion !== state.routeVersion) {
      return;
    }

    if (!isValidArticle(data.article)) {
      throw new ApiError("invalid_response");
    }

    renderArticle(data.article);

    await Promise.all([
      loadComments(articleId, routeVersion),
      loadLikes(articleId, routeVersion),
    ]);
  } catch (error) {
    if (routeVersion !== state.routeVersion) {
      return;
    }

    elements.articleLoading.hidden = true;
    elements.articleDetail.hidden = true;
    showStateError(
      elements.articleError,
      error,
      "Não foi possível carregar este artigo."
    );
  }
}

async function loadAuthor(authorId, routeVersion) {
  elements.authorLoading.hidden = false;
  elements.authorError.hidden = true;
  elements.authorProfile.hidden = true;
  elements.authorArticlesEmpty.hidden = true;
  elements.authorArticlesList.hidden = true;
  clearChildren(elements.authorArticlesList);

  try {
    const data = await apiRequest(
      `/api/authors/${encodeURIComponent(authorId)}`
    );

    if (
      !data.author ||
      !isValidUser(data.author) ||
      !Array.isArray(data.articles) ||
      !Number.isSafeInteger(data.articleCount) ||
      data.articleCount < 0
    ) {
      throw new ApiError("invalid_response");
    }

    if (routeVersion !== state.routeVersion) {
      return;
    }

    state.currentAuthor = data.author;
    elements.authorName.textContent = data.author.username;
    elements.authorArticleCount.textContent = String(data.articleCount);
    elements.authorArticleCountLabel.textContent =
      data.articleCount === 1 ? "artigo publicado" : "artigos publicados";

    setAvatar(
      elements.authorAvatar,
      elements.authorAvatarFallback,
      data.author.avatar,
      data.author.username
    );

    elements.authorLoading.hidden = true;
    elements.authorProfile.hidden = false;
    document.title = `${data.author.username} — Caderno`;

    if (data.articles.length === 0) {
      elements.authorArticlesEmpty.hidden = false;
      return;
    }

    renderArticleCards(data.articles, elements.authorArticlesList);
    elements.authorArticlesList.hidden = false;
  } catch (error) {
    if (routeVersion !== state.routeVersion) {
      return;
    }

    elements.authorLoading.hidden = true;
    elements.authorProfile.hidden = true;
    showStateError(
      elements.authorError,
      error,
      "Não foi possível carregar o perfil do autor."
    );
  }
}

async function renderCurrentRoute() {
  const routeVersion = ++state.routeVersion;
  const params = new URLSearchParams(window.location.search);
  const articleParam = params.get("article");
  const authorParam = params.get("author");

  closeEditor();
  state.currentArticle = null;
  state.currentAuthor = null;
  state.likeLoaded = false;
  state.likeBusy = false;
  state.likes = 0;
  state.liked = false;

  elements.articleOwnerActions.hidden = true;
  elements.articleDetail.hidden = true;
  elements.articleError.hidden = true;
  elements.articleLoading.hidden = true;
  elements.authorProfile.hidden = true;
  elements.authorError.hidden = true;
  elements.authorLoading.hidden = true;

  if (articleParam !== null) {
    const articleId = normalizeArticleId(articleParam);

    if (!articleId) {
      setActiveView("home");
      showGlobalMessage("O identificador do artigo é inválido.", "error");
      await loadArticles(routeVersion);
      return;
    }

    setActiveView("article");
    await loadArticle(articleId, routeVersion);
    return;
  }

  if (authorParam !== null) {
    const authorId = normalizeAuthorId(authorParam);

    if (!authorId) {
      setActiveView("home");
      showGlobalMessage("O identificador do autor é inválido.", "error");
      await loadArticles(routeVersion);
      return;
    }

    setActiveView("author");
    await loadAuthor(authorId, routeVersion);
    return;
  }

  setActiveView("home");
  document.title = "Caderno — Motor de Blog Multi-Autor";
  await loadArticles(routeVersion);
}

function openEditor(mode) {
  if (!state.user) {
    showGlobalMessage(
      "Entre com o Discord para publicar ou editar artigos.",
      "error"
    );
    return;
  }

  if (mode === "edit") {
    if (
      !state.currentArticle ||
      String(state.currentArticle.author.id) !== String(state.user.id)
    ) {
      showGlobalMessage(
        "Somente o autor pode editar este artigo.",
        "error"
      );
      return;
    }

    state.editorMode = "edit";
    elements.editorHeading.textContent = "Editar artigo";
    elements.articleTitleInput.value = state.currentArticle.title;
    elements.articleContentInput.value = state.currentArticle.content;
    elements.saveArticleButton.textContent = "Salvar alterações";
  } else {
    state.editorMode = "create";
    elements.articleForm.reset();
    elements.editorHeading.textContent = "Escrever artigo";
    elements.saveArticleButton.textContent = "Publicar artigo";
  }

  clearFormMessage(elements.articleFormMessage);
  elements.saveArticleButton.disabled = false;
  elements.editorSection.hidden = false;
  scrollToElement(elements.editorSection);
  elements.articleTitleInput.focus({ preventScroll: true });
}

function cancelEditor() {
  closeEditor();
}

async function saveArticle(event) {
  event.preventDefault();

  if (state.articleSaving) {
    return;
  }

  if (!state.user) {
    showGlobalMessage(
      "Entre com o Discord para publicar ou editar artigos.",
      "error"
    );
    return;
  }

  const title = elements.articleTitleInput.value.trim();
  const content = elements.articleContentInput.value.trim();

  if (!title || !content) {
    showFormMessage(
      elements.articleFormMessage,
      "Informe o título e o conteúdo do artigo.",
      "error"
    );
    return;
  }

  const mode = state.editorMode;
  const articleId =
    mode === "edit" && state.currentArticle
      ? normalizeArticleId(state.currentArticle.id)
      : null;

  if (mode === "edit" && !articleId) {
    showFormMessage(
      elements.articleFormMessage,
      "Não foi possível identificar o artigo que será editado.",
      "error"
    );
    return;
  }

  const endpoint =
    mode === "edit"
      ? `/api/articles/${encodeURIComponent(articleId)}`
      : "/api/articles";
  const method = mode === "edit" ? "PUT" : "POST";
  const originalButtonText =
    mode === "edit" ? "Salvar alterações" : "Publicar artigo";

  state.articleSaving = true;
  elements.saveArticleButton.disabled = true;
  elements.saveArticleButton.textContent =
    mode === "edit" ? "Salvando..." : "Publicando...";
  clearFormMessage(elements.articleFormMessage);

  try {
    const data = await apiRequest(endpoint, {
      method,
      body: JSON.stringify({ title, content }),
    });

    if (!isValidArticle(data.article)) {
      throw new ApiError("invalid_response");
    }

    const savedArticleId = normalizeArticleId(data.article.id);

    closeEditor();
    navigateTo("article", savedArticleId);
    showGlobalMessage(
      mode === "edit"
        ? "As alterações foram salvas."
        : "Artigo publicado com sucesso.",
      "success"
    );
  } catch (error) {
    showFormMessage(
      elements.articleFormMessage,
      getErrorMessage(
        error,
        mode === "edit"
          ? "Não foi possível salvar as alterações."
          : "Não foi possível publicar o artigo."
      ),
      "error"
    );
  } finally {
    state.articleSaving = false;
    elements.saveArticleButton.disabled = false;

    if (!elements.editorSection.hidden) {
      elements.saveArticleButton.textContent = originalButtonText;
    }
  }
}

async function deleteCurrentArticle() {
  if (
    state.articleDeleting ||
    !state.currentArticle ||
    !state.user ||
    String(state.currentArticle.author.id) !== String(state.user.id)
  ) {
    return;
  }

  const articleId = normalizeArticleId(state.currentArticle.id);

  if (!articleId) {
    showGlobalMessage("O identificador do artigo é inválido.", "error");
    return;
  }

  const confirmed = window.confirm(
    `Excluir “${state.currentArticle.title}”? Esta ação não pode ser desfeita.`
  );

  if (!confirmed) {
    return;
  }

  state.articleDeleting = true;
  elements.deleteArticleButton.disabled = true;
  elements.deleteArticleButton.textContent = "Excluindo...";

  try {
    const data = await apiRequest(
      `/api/articles/${encodeURIComponent(articleId)}`,
      { method: "DELETE" }
    );

    if (data.deleted !== true) {
      throw new ApiError("invalid_response");
    }

    state.articleDeleting = false;
    navigateToHome();
    showGlobalMessage("O artigo foi excluído.", "success");
  } catch (error) {
    showGlobalMessage(
      getErrorMessage(error, "Não foi possível excluir o artigo."),
      "error"
    );
  } finally {
    state.articleDeleting = false;
    elements.deleteArticleButton.disabled = false;
    elements.deleteArticleButton.textContent = "Excluir";
  }
}

async function submitComment(event) {
  event.preventDefault();

  if (state.commentSaving) {
    return;
  }

  if (!state.user) {
    showGlobalMessage(
      "Entre com o Discord para publicar um comentário.",
      "error"
    );
    return;
  }

  if (!state.currentArticle) {
    showGlobalMessage("Abra um artigo antes de comentar.", "error");
    return;
  }

  const content = elements.commentContent.value.trim();

  if (!content) {
    showFormMessage(
      elements.commentFormMessage,
      "Escreva um comentário antes de publicar.",
      "error"
    );
    return;
  }

  if (content.length > 2000) {
    showFormMessage(
      elements.commentFormMessage,
      "O comentário pode ter no máximo 2.000 caracteres.",
      "error"
    );
    return;
  }

  const articleId = normalizeArticleId(state.currentArticle.id);

  if (!articleId) {
    showFormMessage(
      elements.commentFormMessage,
      "O identificador do artigo é inválido.",
      "error"
    );
    return;
  }

  const routeVersion = state.routeVersion;
  state.commentSaving = true;
  elements.submitCommentButton.disabled = true;
  elements.submitCommentButton.textContent = "Publicando...";
  clearFormMessage(elements.commentFormMessage);

  try {
    const data = await apiRequest(
      `/api/articles/${encodeURIComponent(articleId)}/comments`,
      {
        method: "POST",
        body: JSON.stringify({ content }),
      }
    );

    if (
      !data.comment ||
      typeof data.comment.content !== "string"
    ) {
      throw new ApiError("invalid_response");
    }

    elements.commentContent.value = "";
    await loadComments(articleId, routeVersion);

    if (routeVersion === state.routeVersion) {
      showFormMessage(
        elements.commentFormMessage,
        "Comentário publicado.",
        "success"
      );
    }
  } catch (error) {
    showFormMessage(
      elements.commentFormMessage,
      getErrorMessage(error, "Não foi possível publicar o comentário."),
      "error"
    );
  } finally {
    state.commentSaving = false;
    elements.submitCommentButton.disabled = false;
    elements.submitCommentButton.textContent = "Publicar comentário";
  }
}

async function toggleLike() {
  if (state.likeBusy || !state.currentArticle) {
    return;
  }

  if (!state.user) {
    showGlobalMessage(
      "Entre com o Discord para curtir este artigo.",
      "error"
    );
    return;
  }

  const routeVersion = state.routeVersion;
  const articleId = normalizeArticleId(state.currentArticle.id);

  if (!articleId) {
    showGlobalMessage("O identificador do artigo é inválido.", "error");
    return;
  }

  const isCurrentRequest = () =>
    routeVersion === state.routeVersion &&
    state.currentArticle !== null &&
    normalizeArticleId(state.currentArticle.id) === articleId;

  const method = state.liked ? "DELETE" : "POST";
  state.likeBusy = true;
  updateLikeControls();

  try {
    const data = await apiRequest(
      `/api/articles/${encodeURIComponent(articleId)}/likes`,
      { method }
    );

    if (!isCurrentRequest()) {
      return;
    }

    updateLikeState(data);
  } catch (error) {
    if (!isCurrentRequest()) {
      return;
    }

    showGlobalMessage(
      getErrorMessage(error, "Não foi possível atualizar a curtida."),
      "error"
    );
  } finally {
    if (isCurrentRequest()) {
      state.likeBusy = false;
      updateLikeControls();
    }
  }
}

async function logout() {
  if (!state.user) {
    return;
  }

  const originalButtonText = elements.logoutButton.textContent;
  elements.logoutButton.disabled = true;
  elements.logoutButton.textContent = "Saindo...";

  try {
    const data = await apiRequest("/api/auth/logout", {
      method: "POST",
    });

    if (data.ok !== true) {
      throw new ApiError("invalid_response");
    }

    state.user = null;
    renderAuth();
    closeEditor();
    showGlobalMessage("Você saiu da sua conta.", "success");
  } catch (error) {
    showGlobalMessage(
      getErrorMessage(error, "Não foi possível encerrar a sessão."),
      "error"
    );
  } finally {
    elements.logoutButton.disabled = false;
    elements.logoutButton.textContent = originalButtonText;
  }
}

function handleInternalLinks(event) {
  if (!(event.target instanceof Element)) {
    return;
  }

  const articleLink = event.target.closest("[data-article-link]");

  if (articleLink) {
    const articleId = normalizeArticleId(
      articleLink.dataset.articleId
    );

    if (articleId) {
      event.preventDefault();
      navigateTo("article", articleId);
      return;
    }
  }

  const authorLink = event.target.closest(
    "[data-author-link], #articleAuthorLink, #userProfileLink"
  );

  if (authorLink) {
    const authorId = normalizeAuthorId(
      authorLink.dataset.authorId
    );

    if (authorId) {
      event.preventDefault();
      navigateTo("author", authorId);
    }
  }
}

function bindEvents() {
  document.addEventListener("click", handleInternalLinks);

  elements.homeLink.addEventListener("click", (event) => {
    event.preventDefault();
    navigateToHome();
  });

  elements.homeNavLink.addEventListener("click", (event) => {
    event.preventDefault();
    navigateToHome();
  });

  elements.articleBackLink.addEventListener("click", (event) => {
    event.preventDefault();
    navigateToHome();
  });

  elements.authorBackLink.addEventListener("click", (event) => {
    event.preventDefault();
    navigateToHome();
  });

  elements.newArticleButton.addEventListener("click", () => {
    openEditor("create");
  });

  elements.editArticleButton.addEventListener("click", () => {
    openEditor("edit");
  });

  elements.deleteArticleButton.addEventListener("click", () => {
    void deleteCurrentArticle();
  });

  elements.cancelArticleButton.addEventListener("click", cancelEditor);

  elements.articleForm.addEventListener("submit", (event) => {
    void saveArticle(event);
  });

  elements.commentForm.addEventListener("submit", (event) => {
    void submitComment(event);
  });

  elements.likeButton.addEventListener("click", () => {
    void toggleLike();
  });

  elements.logoutButton.addEventListener("click", () => {
    void logout();
  });

  window.addEventListener("popstate", () => {
    void renderCurrentRoute();
  });
}

async function initialize() {
  bindEvents();
  handleOAuthReturn();

  const sessionPromise = loadSession();
  await renderCurrentRoute();
  await sessionPromise;
}

void initialize();