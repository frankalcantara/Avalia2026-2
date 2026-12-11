const CHAVE_PROJETO = "E26-2B-AD59-2491-4B87-8AE4";

// Datas locais do navegador (o servidor trabalha em UTC, por isso enviamos "today")
const pad = (n) => String(n).padStart(2, "0");
const agora = new Date();
const ano = agora.getFullYear();
const mesNum = agora.getMonth() + 1;
const month = `${ano}-${pad(mesNum)}`;
const today = `${month}-${pad(agora.getDate())}`;
const diasNoMes = new Date(ano, mesNum, 0).getDate();

const $ = (id) => document.getElementById(id);
let habits = [];
let stats = {};

// Cria um elemento do DOM: el("td", { class: "x", textContent: "oi" }, filho1, filho2)
function el(tag, props = {}, ...filhos) {
  const no = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") no.className = v;
    else if (k in no) no[k] = v;
    else no.setAttribute(k, v);
  }
  no.append(...filhos);
  return no;
}

function mostrarErro(texto) {
  $("msg").textContent = texto || "";
}

// fetch que trata sessão expirada (401) voltando para a tela de login
async function api(caminho, opcoes) {
  const res = await fetch(caminho, opcoes);
  if (res.status === 401) {
    mostrarLogin();
    return null;
  }
  return res;
}

function mostrarLogin() {
  $("login-box").hidden = false;
  $("app").hidden = true;
  $("user-area").replaceChildren();
}

async function iniciar() {
  const erro = new URLSearchParams(location.search).get("auth_error");
  if (erro) $("auth-msg").textContent = "Falha no login: " + erro;

  const res = await fetch("/api/me");
  if (!res.ok) return mostrarLogin();
  const user = await res.json();

  const sair = el("button", { type: "button", textContent: "Sair" });
  sair.addEventListener("click", async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    location.reload();
  });
  $("user-area").replaceChildren(
    el("img", { src: user.avatar || "", alt: "" }),
    el("span", { textContent: user.username }),
    sair
  );

  $("login-box").hidden = true;
  $("app").hidden = false;
  $("month-title").textContent = agora.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  await carregar();
}

async function carregar() {
  const [rh, rs] = await Promise.all([
    api(`/api/habits?month=${month}`),
    api(`/api/stats?month=${month}&today=${today}`),
  ]);
  if (!rh || !rs) return;
  habits = (await rh.json()).habits;
  stats = await rs.json();
  desenhar();
}

function indicador(rotulo, valor) {
  return el("span", { class: "stat" }, el("strong", { textContent: String(valor) }), " " + rotulo);
}

function desenhar() {
  const grade = $("grid");
  grade.replaceChildren();
  $("empty-msg").hidden = habits.length > 0;
  if (habits.length === 0) return;

  const cab = el("tr", {}, el("th", { textContent: "Hábito" }));
  for (let d = 1; d <= diasNoMes; d++) {
    const data = `${month}-${pad(d)}`;
    cab.append(el("th", { textContent: String(d), class: data === today ? "today" : "" }));
  }
  cab.append(el("th", { textContent: "Progresso" }), el("th", { textContent: "Indicadores" }), el("th"));
  grade.append(cab);

  for (const h of habits) {
    const s = stats[h.id] || { maxStreak: 0, currentStreak: 0, monthRate: 0 };
    const linha = el("tr", {}, el("td", { class: "name", textContent: h.name }));

    for (let d = 1; d <= diasNoMes; d++) {
      const data = `${month}-${pad(d)}`;
      const cb = el("input", { type: "checkbox", checked: h.dates.includes(data), disabled: data > today });
      cb.dataset.habit = h.id;
      cb.dataset.date = data;
      linha.append(el("td", { class: data === today ? "today" : "" }, cb));
    }

    const barra = el("div");
    barra.dataset.w = s.monthRate;
    linha.append(el("td", {}, el("div", { class: "progress" }, barra)));
    linha.append(el("td", { class: "stats" },
      indicador("streak máx.", s.maxStreak),
      indicador("streak atual", s.currentStreak),
      indicador("no mês", s.monthRate + "%")
    ));

    const apagar = el("button", { type: "button", textContent: "✕", title: "Excluir hábito" });
    apagar.dataset.del = h.id;
    linha.append(el("td", {}, apagar));
    grade.append(linha);
  }

  // A largura é aplicada depois do desenho para a barra animar até o valor
  requestAnimationFrame(() => requestAnimationFrame(() => {
    grade.querySelectorAll(".progress > div").forEach((b) => { b.style.width = b.dataset.w + "%"; });
  }));
}

// Marcar / desmarcar um dia
$("grid").addEventListener("change", async (e) => {
  const cb = e.target;
  if (!cb.dataset.habit) return;
  mostrarErro("");
  cb.disabled = true;
  const res = await api("/api/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ habitId: Number(cb.dataset.habit), date: cb.dataset.date, done: cb.checked }),
  });
  if (!res || !res.ok) {
    cb.checked = !cb.checked;
    cb.disabled = false;
    mostrarErro("Não foi possível salvar. Tente de novo.");
    return;
  }
  await carregar();
});

// Excluir hábito
$("grid").addEventListener("click", async (e) => {
  const id = e.target.dataset.del;
  if (!id || !confirm("Excluir este hábito e todos os seus registros?")) return;
  await api(`/api/habits/${id}`, { method: "DELETE" });
  await carregar();
});

// Criar hábito
$("habit-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  mostrarErro("");
  const botao = e.target.querySelector("button");
  botao.disabled = true;
  const res = await api("/api/habits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: $("habit-name").value }),
  });
  botao.disabled = false;
  if (res && res.ok) {
    $("habit-name").value = "";
    await carregar();
  } else if (res) {
    mostrarErro((await res.json()).error || "Erro ao criar hábito.");
  }
});

iniciar();
