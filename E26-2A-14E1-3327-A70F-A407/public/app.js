
const $ = (id) => document.getElementById(id);

let projects = [];
let currentTimer = null;
let timerInterval = null;

const phaseNames = {
  Requirements: "Requisitos",
  Architecture: "Arquitetura",
  Coding: "Codificação",
  Tests: "Testes"
};

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.error || "Ocorreu um erro na comunicação com o servidor.");
  }

  return data;
}

function showMessage(message, error = false) {
  const element = $("statusMessage");
  element.textContent = message;
  element.style.color = error ? "#b91c1c" : "#166534";
}

function formatHours(minutes) {
  return (Number(minutes || 0) / 60).toFixed(2).replace(".", ",") + " h";
}

function formatDuration(milliseconds) {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainingSeconds = seconds % 60;

  return [hours, minutes, remainingSeconds]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}

function addText(parent, text, tag = "p") {
  const element = document.createElement(tag);
  element.textContent = text;
  parent.appendChild(element);
  return element;
}

function showEmpty(container, message) {
  container.replaceChildren();
  addText(container, message);
}

function fillProjectSelect(select, selectedId = "") {
  const previousValue = selectedId || select.value;

  select.replaceChildren();

  const placeholder = document.createElement("option");
  placeholder.value = "";
  placeholder.textContent = "Selecione um projeto";
  select.appendChild(placeholder);

  projects.forEach((project) => {
    const option = document.createElement("option");
    option.value = project.id;
    option.textContent = project.name;
    select.appendChild(option);
  });

  if (projects.some((project) => String(project.id) === String(previousValue))) {
    select.value = String(previousValue);
  }
}

function renderProjects() {
  const container = $("projectsList");
  container.replaceChildren();

  if (projects.length === 0) {
    showEmpty(container, "Nenhum projeto cadastrado ainda.");
    return;
  }

  projects.forEach((project) => {
    const item = document.createElement("article");
    item.className = "record-item";

    addText(item, project.name, "strong");
    addText(item, project.description || "Sem descrição.");
    addText(item, "Criado por: " + project.created_by);

    container.appendChild(item);
  });
}

async function loadProjects() {
  const data = await api("/api/projects");
  projects = data.projects || [];

  renderProjects();

  [
    "moduleProject",
    "timerProject",
    "manualProject",
    "analyticsProject"
  ].forEach((id) => fillProjectSelect($(id)));

  await Promise.all([
    loadModules("moduleProject", "modulesList"),
    loadModules("timerProject", null),
    loadModules("manualProject", null)
  ]);
}

async function loadModules(projectSelectId, listId) {
  const projectId = $(projectSelectId).value;

  const moduleSelectId = {
    timerProject: "timerModule",
    manualProject: "manualModule"
  }[projectSelectId];

  if (moduleSelectId) {
    const select = $(moduleSelectId);
    select.replaceChildren();

    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "Selecione um módulo";
    select.appendChild(placeholder);
  }

  if (!projectId) {
    if (listId) {
      showEmpty($(listId), "Selecione um projeto para visualizar os módulos.");
    }
    return;
  }

  try {
    const data = await api(
      "/api/modules?projectId=" + encodeURIComponent(projectId)
    );

    const modules = data.modules || [];

    if (moduleSelectId) {
      modules.forEach((module) => {
        const option = document.createElement("option");
        option.value = module.id;
        option.textContent = module.name;
        $(moduleSelectId).appendChild(option);
      });
    }

    if (listId) {
      const container = $(listId);
      container.replaceChildren();

      if (modules.length === 0) {
        showEmpty(container, "Nenhum módulo cadastrado neste projeto.");
        return;
      }

      modules.forEach((module) => {
        const item = document.createElement("article");
        item.className = "record-item";

        addText(item, module.name, "strong");
        addText(item, "Estimativa: " + formatHours(module.estimated_minutes));

        container.appendChild(item);
      });
    }
  } catch (error) {
    if (listId) showEmpty($(listId), error.message);
    showMessage(error.message, true);
  }
}

async function loadAnalytics() {
  const projectId = $("analyticsProject").value;
  const url = projectId
    ? "/api/analytics?projectId=" + encodeURIComponent(projectId)
    : "/api/analytics";

  const data = await api(url);

  $("personalHours").textContent = formatHours(data.summary.personal_minutes);
  $("teamHours").textContent = formatHours(data.summary.team_minutes);
  $("teamUsers").textContent = data.summary.total_users;
  $("teamEntries").textContent = data.summary.team_entries;

  renderModuleAnalytics(data.modules || []);
  renderPhaseAnalytics(data.phases || []);
  renderUserAnalytics(data.users || []);
}

function renderModuleAnalytics(modules) {
  const container = $("moduleAnalytics");
  container.replaceChildren();

  if (modules.length === 0) {
    showEmpty(container, "Ainda não existem dados de módulos.");
    return;
  }

  modules.forEach((module) => {
    const item = document.createElement("article");
    item.className = "record-item";

    addText(item, module.project_name + " — " + module.module_name, "strong");
    addText(item, "Estimado: " + formatHours(module.estimated_minutes));
    addText(item, "Realizado pela equipe: " + formatHours(module.actual_minutes));
    addText(item, "Realizado por você: " + formatHours(module.personal_minutes));

    const deviation = Number(module.deviation_minutes || 0);
    const label = deviation > 0
      ? "Acima da estimativa"
      : deviation < 0
        ? "Abaixo da estimativa"
        : "Dentro da estimativa";

    addText(
      item,
      label + ": " + formatHours(Math.abs(deviation)) +
      (module.deviation_percent === null
        ? " (sem estimativa definida)"
        : " (" + module.deviation_percent + "%)")
    );

    container.appendChild(item);
  });
}

function renderPhaseAnalytics(phases) {
  const container = $("phaseAnalytics");
  container.replaceChildren();

  if (phases.length === 0) {
    showEmpty(container, "Nenhum apontamento por fase ainda.");
    return;
  }

  phases.forEach((phase) => {
    const name = phaseNames[phase.phase] || phase.phase;
    addText(
      container,
      name + ": " + formatHours(phase.total_minutes),
      "p"
    );
  });
}

function renderUserAnalytics(users) {
  const container = $("userAnalytics");
  container.replaceChildren();

  if (users.length === 0) {
    showEmpty(container, "Nenhum integrante possui horas registradas.");
    return;
  }

  users.forEach((user) => {
    addText(
      container,
      (user.username || "Usuário Discord") +
      ": " + formatHours(user.total_minutes) +
      " (" + user.total_entries + " apontamentos)",
      "p"
    );
  });
}

async function loadEntries() {
  const data = await api("/api/time-entries");
  const container = $("entriesList");
  container.replaceChildren();

  if (!data.entries || data.entries.length === 0) {
    showEmpty(container, "Nenhum apontamento registrado ainda.");
    return;
  }

  data.entries.forEach((entry) => {
    const item = document.createElement("article");
    item.className = "record-item";

    addText(item, entry.project_name + " — " + entry.module_name, "strong");
    addText(item, "Fase: " + (phaseNames[entry.phase] || entry.phase));
    addText(item, "Atividade: " + entry.description);
    addText(item, "Duração: " + formatHours(entry.duration_minutes));
    addText(item, "Início: " + new Date(entry.started_at).toLocaleString("pt-BR"));
    addText(item, "Término: " + new Date(entry.ended_at).toLocaleString("pt-BR"));

    container.appendChild(item);
  });
}

function updateTimerDisplay() {
  if (!currentTimer) {
    $("timerDisplay").textContent = "00:00:00";
    return;
  }

  const elapsed = Date.now() - new Date(currentTimer.started_at).getTime();
  $("timerDisplay").textContent = formatDuration(elapsed);
}

function renderTimer() {
  const active = Boolean(currentTimer);

  $("startTimerBtn").disabled = active;
  $("stopTimerBtn").disabled = !active;

  if (active) {
    $("timerStatus").textContent =
      "Em andamento: " + currentTimer.description;

    updateTimerDisplay();

    if (timerInterval) clearInterval(timerInterval);
    timerInterval = setInterval(updateTimerDisplay, 1000);
  } else {
    $("timerStatus").textContent = "Nenhum cronômetro em andamento.";

    if (timerInterval) clearInterval(timerInterval);
    timerInterval = null;

    updateTimerDisplay();
  }
}

async function loadTimer() {
  const data = await api("/api/timer");
  currentTimer = data.timer || null;
  renderTimer();
}

async function refreshDashboard() {
  await Promise.all([
    loadAnalytics(),
    loadEntries(),
    loadTimer()
  ]);
}

$("projectForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    await api("/api/projects", {
      method: "POST",
      body: JSON.stringify({
        name: $("projectName").value,
        description: $("projectDescription").value
      })
    });

    $("projectForm").reset();
    showMessage("Projeto criado com sucesso!");
    await loadProjects();
    await loadAnalytics();
  } catch (error) {
    showMessage(error.message, true);
  }
});

$("moduleProject").addEventListener("change", () => {
  loadModules("moduleProject", "modulesList");
});

$("timerProject").addEventListener("change", () => {
  loadModules("timerProject", null);
});

$("manualProject").addEventListener("change", () => {
  loadModules("manualProject", null);
});

$("analyticsProject").addEventListener("change", async () => {
  try {
    await loadAnalytics();
  } catch (error) {
    showMessage(error.message, true);
  }
});

$("moduleForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const projectId = $("moduleProject").value;

    await api("/api/modules?projectId=" + encodeURIComponent(projectId), {
      method: "POST",
      body: JSON.stringify({
        name: $("moduleName").value,
        estimatedHours: Number($("moduleEstimate").value)
      })
    });

    $("moduleForm").reset();
    fillProjectSelect($("moduleProject"), projectId);

    showMessage("Módulo cadastrado com sucesso!");

    await loadModules("moduleProject", "modulesList");
    await loadModules("timerProject", null);
    await loadModules("manualProject", null);
    await loadAnalytics();
  } catch (error) {
    showMessage(error.message, true);
  }
});

$("timerForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const data = await api("/api/timer", {
      method: "POST",
      body: JSON.stringify({
        projectId: Number($("timerProject").value),
        moduleId: Number($("timerModule").value),
        phase: $("timerPhase").value,
        description: $("timerDescription").value
      })
    });

    currentTimer = {
      started_at: data.startedAt,
      description: $("timerDescription").value
    };

    $("timerDescription").value = "";
    renderTimer();
    showMessage("Cronômetro iniciado!");
  } catch (error) {
    showMessage(error.message, true);
  }
});

$("stopTimerBtn").addEventListener("click", async () => {
  try {
    const data = await api("/api/timer", {
      method: "DELETE"
    });

    currentTimer = null;
    renderTimer();

    showMessage(
      "Cronômetro parado! Tempo registrado: " +
      formatHours(data.durationMinutes)
    );

    await refreshDashboard();
  } catch (error) {
    showMessage(error.message, true);
  }
});

$("manualForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    const startedAt = new Date($("manualStart").value);
    const endedAt = new Date($("manualEnd").value);

    if (
      !Number.isFinite(startedAt.getTime()) ||
      !Number.isFinite(endedAt.getTime()) ||
      endedAt <= startedAt
    ) {
      throw new Error("Confira as datas e os horários informados.");
    }

    await api("/api/time-entries", {
      method: "POST",
      body: JSON.stringify({
        projectId: Number($("manualProject").value),
        moduleId: Number($("manualModule").value),
        phase: $("manualPhase").value,
        description: $("manualDescription").value,
        startedAt: startedAt.toISOString(),
        endedAt: endedAt.toISOString()
      })
    });

    $("manualForm").reset();
    showMessage("Apontamento manual salvo com sucesso!");
    await refreshDashboard();
  } catch (error) {
    showMessage(error.message, true);
  }
});

async function initializeApp() {
  try {
    const status = await api("/api/status");

    if (!status.authenticated || !status.sessionUser) {
      $("loginNotice").hidden = false;
      $("appContent").hidden = true;
      $("discordUserText").textContent = "Entrar com Discord";
      return;
    }

    $("loginNotice").hidden = true;
    $("appContent").hidden = false;

    $("discordUserText").textContent =
      "Discord: " + status.sessionUser.username;

    await loadProjects();
    await refreshDashboard();

    showMessage("Bem-vindo! Sistema conectado.");
  } catch (error) {
    $("loginNotice").hidden = false;
    $("appContent").hidden = true;
    showMessage(error.message, true);
  }
}

initializeApp();
