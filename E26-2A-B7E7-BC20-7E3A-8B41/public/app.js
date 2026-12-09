const CHAVE_PROJETO = "E26-2A-B7E7-BC20-7E3A-8B41";

const views = {
  loading: document.getElementById("loadingView"),
  login: document.getElementById("loginView"),
  dashboard: document.getElementById("dashboardView"),
};

const elements = {
  profileArea: document.getElementById("profileArea"),
  profileAvatar: document.getElementById("profileAvatar"),
  profileName: document.getElementById("profileName"),
  profileId: document.getElementById("profileId"),
  logoutButton: document.getElementById("logoutButton"),
  loginStatus: document.getElementById("loginStatus"),
  totalUsed: document.getElementById("totalUsed"),
  totalRemaining: document.getElementById("totalRemaining"),
  totalLimit: document.getElementById("totalLimit"),
  activityCount: document.getElementById("activityCount"),
  categoryProgress: document.getElementById("categoryProgress"),
  activitiesList: document.getElementById("activitiesList"),
  activityForm: document.getElementById("activityForm"),
  submitButton: document.getElementById("submitButton"),
  formStatus: document.getElementById("formStatus"),
};

function showOnly(viewName) {
  views.loading.hidden = viewName !== "loading";
  views.login.hidden = viewName !== "login";
  views.dashboard.hidden = viewName !== "dashboard";
}

function setStatus(element, message, type = "") {
  element.textContent = message;
  element.className = "status-message";
  if (message) element.classList.add("visible", type);
}

async function readJson(response) {
  try {
    return await response.json();
  } catch {
    return { ok: false, message: "O servidor devolveu uma resposta inválida." };
  }
}

function formatHours(value) {
  const number = Number(value);
  return Number.isInteger(number) ? String(number) : number.toFixed(1).replace(".0", "");
}

function renderProfile(user) {
  elements.profileArea.hidden = false;
  elements.profileName.textContent = user.username;
  elements.profileId.textContent = `ID: ${user.userId}`;
  elements.profileAvatar.src = user.avatar || "https://cdn.discordapp.com/embed/avatars/0.png";
  elements.profileAvatar.alt = `Avatar de ${user.username}`;
}

function renderProgress(summary) {
  const names = { ensino: "Ensino", pesquisa: "Pesquisa", extensao: "Extensão" };
  elements.categoryProgress.replaceChildren();

  for (const [category, data] of Object.entries(summary.categories || {})) {
    const limit = Number(data.limit);
    const used = Number(data.used);
    const percentage = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;

    const item = document.createElement("div");
    item.className = "progress-item";

    const label = document.createElement("div");
    label.className = "progress-label";

    const name = document.createElement("strong");
    name.textContent = names[category] || category;

    const values = document.createElement("span");
    values.textContent = `${formatHours(used)} / ${formatHours(limit)} h`;

    const track = document.createElement("div");
    track.className = "progress-track";
    track.setAttribute("role", "progressbar");
    track.setAttribute("aria-label", names[category] || category);
    track.setAttribute("aria-valuemin", "0");
    track.setAttribute("aria-valuemax", String(limit));
    track.setAttribute("aria-valuenow", String(used));

    const bar = document.createElement("div");
    bar.className = `progress-bar ${category}`;
    bar.style.width = `${percentage}%`;

    label.append(name, values);
    track.append(bar);
    item.append(label, track);
    elements.categoryProgress.append(item);
  }
}

function renderActivities(activities) {
  elements.activitiesList.replaceChildren();

  if (!activities.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    empty.textContent = "Nenhuma atividade cadastrada ainda.";
    elements.activitiesList.append(empty);
    return;
  }

  for (const activity of activities) {
    const item = document.createElement("article");
    item.className = "activity-item";

    const content = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = activity.title;

    const meta = document.createElement("div");
    meta.className = "activity-meta";

    const category = document.createElement("span");
    category.className = "category-tag";
    category.textContent = activity.category === "extensao" ? "Extensão" : activity.category;

    const link = document.createElement("a");
    link.className = "certificate-link";
    link.href = activity.certificate_url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = "Ver certificado";

    const hours = document.createElement("span");
    hours.className = "activity-hours";
    hours.textContent = `${formatHours(activity.hours)} h`;

    meta.append(category, link);
    content.append(title, meta);
    item.append(content, hours);
    elements.activitiesList.append(item);
  }
}

async function loadDashboard() {
  showOnly("loading");

  const meResponse = await fetch("/api/me", { headers: { Accept: "application/json" } });
  const meData = await readJson(meResponse);

  if (meResponse.status === 401) {
    elements.profileArea.hidden = true;
    showOnly("login");

    const authError = new URLSearchParams(window.location.search).get("auth_error");
    const authMessages = {
      invalid_state: "O login expirou ou a validação de segurança falhou. Tente entrar novamente.",
      token_exchange_failed: "O Discord não autorizou a troca do código de login.",
      fetch_user_failed: "Não foi possível obter o perfil do Discord.",
      invalid_profile: "O perfil retornado pelo Discord não pôde ser validado.",
      db_unavailable: "O banco D1 não está disponível. Configure o binding DB.",
      db_persistence_failed: "Não foi possível salvar o perfil no D1. Verifique as migrações.",
      exception: "Ocorreu uma falha durante a autenticação.",
    };
    if (authError) setStatus(elements.loginStatus, authMessages[authError] || "Não foi possível concluir o login pelo Discord.", "error");
    return;
  }

  if (!meResponse.ok) {
    elements.profileArea.hidden = true;
    showOnly("login");
    setStatus(elements.loginStatus, meData.message || "Não foi possível verificar sua sessão.", "error");
    return;
  }

  renderProfile(meData.user);

  const activitiesResponse = await fetch("/api/activities", { headers: { Accept: "application/json" } });
  const activitiesData = await readJson(activitiesResponse);

  if (!activitiesResponse.ok) {
    showOnly("dashboard");
    setStatus(elements.formStatus, activitiesData.message || "Não foi possível carregar suas atividades.", "error");
    return;
  }

  const summary = activitiesData.summary;
  elements.totalUsed.textContent = formatHours(summary.totalUsed);
  elements.totalRemaining.textContent = formatHours(summary.totalRemaining);
  elements.totalLimit.textContent = formatHours(summary.totalLimit);
  elements.activityCount.textContent = String(activitiesData.activities.length);
  renderProgress(summary);
  renderActivities(activitiesData.activities);
  showOnly("dashboard");
}

async function submitActivity(event) {
  event.preventDefault();
  setStatus(elements.formStatus, "Cadastrando atividade...", "loading");
  elements.submitButton.disabled = true;

  const formData = new FormData(elements.activityForm);
  const payload = {
    title: String(formData.get("title") || "").trim(),
    category: String(formData.get("category") || ""),
    hours: Number(formData.get("hours")),
    certificateUrl: String(formData.get("certificateUrl") || "").trim(),
  };

  try {
    const response = await fetch("/api/activities", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await readJson(response);

    if (!response.ok) {
      setStatus(elements.formStatus, data.message || "Não foi possível cadastrar a atividade.", "error");
      return;
    }

    elements.activityForm.reset();
    setStatus(elements.formStatus, "Atividade cadastrada com sucesso.", "success");
    await loadDashboard();
  } catch {
    setStatus(elements.formStatus, "Erro de conexão. Tente novamente.", "error");
  } finally {
    elements.submitButton.disabled = false;
  }
}

async function logout() {
  try {
    await fetch("/api/logout", { method: "POST" });
  } finally {
    window.location.href = "/";
  }
}

elements.activityForm.addEventListener("submit", submitActivity);
elements.logoutButton.addEventListener("click", logout);

loadDashboard().catch(() => {
  elements.profileArea.hidden = true;
  showOnly("login");
  setStatus(elements.loginStatus, "Não foi possível conectar à API.", "error");
});
