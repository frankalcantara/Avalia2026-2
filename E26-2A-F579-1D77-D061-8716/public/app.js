const loginCard = document.getElementById("login-card");
const gameCard = document.getElementById("game-card");
const userBox = document.getElementById("user-box");
const categorySelect = document.getElementById("category-select");
const startBtn = document.getElementById("start-btn");
const timerLabel = document.getElementById("timer-label");
const scoreLabel = document.getElementById("score-label");
const progressBar = document.getElementById("progress-bar");
const questionBox = document.getElementById("question-box");
const questionPrompt = document.getElementById("question-prompt");
const optionsList = document.getElementById("options-list");
const feedbackBox = document.getElementById("feedback-box");

let currentAttempt = null;
let timerInterval = null;
let locked = false;

function setFeedback(text, type = "") {
  feedbackBox.textContent = text;
  feedbackBox.className = `feedback ${type}`.trim();
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function startTimer(sentAtMs, deadlineMs, serverNowMs) {
  stopTimer();
  const clockOffset = serverNowMs - Date.now();
  const totalMs = Math.max(1000, deadlineMs - sentAtMs);

  function tick() {
    const nowServer = Date.now() + clockOffset;
    const remainingMs = Math.max(0, deadlineMs - nowServer);
    const sec = Math.ceil(remainingMs / 1000);
    const pct = Math.max(0, Math.min(100, (remainingMs / totalMs) * 100));

    timerLabel.textContent = `Tempo restante: ${sec}s`;
    progressBar.style.width = `${pct}%`;
    progressBar.classList.remove("warning", "danger");
    if (pct <= 25) {
      progressBar.classList.add("danger");
    } else if (pct <= 50) {
      progressBar.classList.add("warning");
    }

    if (remainingMs <= 0) {
      stopTimer();
      locked = true;
      setOptionsDisabled(true);
      setFeedback("Tempo esgotado! Resposta bloqueada no servidor.", "bad");
    }
  }

  tick();
  timerInterval = setInterval(tick, 150);
}

function setOptionsDisabled(disabled) {
  const buttons = optionsList.querySelectorAll("button");
  buttons.forEach((btn) => {
    btn.disabled = disabled;
  });
}

async function submitAnswer(optionKey) {
  if (!currentAttempt || locked) return;
  locked = true;
  setOptionsDisabled(true);
  stopTimer();

  try {
    const res = await fetch("/api/quiz/answer", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        attempt_id: currentAttempt.attempt_id,
        selected_option: optionKey
      })
    });
    const data = await res.json();

    if (typeof data.total_score === "number") {
      scoreLabel.textContent = `Pontos: ${data.total_score}`;
    }

    if (res.status === 408 || data.expired) {
      setFeedback(data.message || "Tempo esgotado no servidor!", "bad");
      return;
    }

    if (!res.ok) {
      setFeedback(data.error || "Não foi possível registrar resposta.", "bad");
      return;
    }

    if (data.is_correct) {
      setFeedback(
        `Acertou (+${data.points_awarded} pts em ${(data.elapsed_ms / 1000).toFixed(1)}s)!`,
        "ok"
      );
    } else {
      setFeedback(
        `Resposta incorreta (correta: ${data.correct_option}).`,
        "bad"
      );
    }
  } catch {
    setFeedback("Erro de rede ao enviar resposta.", "bad");
  }
}

function renderQuestion(payload) {
  currentAttempt = payload;
  locked = false;
  setFeedback("");

  questionBox.classList.remove("hidden");
  questionPrompt.textContent = payload.question.prompt;
  optionsList.innerHTML = "";

  ["A", "B", "C", "D"].forEach((key) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "option-btn";
    btn.textContent = `${key}) ${payload.question.options[key]}`;
    btn.addEventListener("click", () => submitAnswer(key));
    optionsList.appendChild(btn);
  });

  startTimer(payload.sent_at_ms, payload.deadline_ms, payload.server_now_ms);
}

async function loadNextQuestion() {
  const category = categorySelect.value;
  if (!category) return;

  stopTimer();
  setFeedback("Carregando pergunta...");
  questionBox.classList.add("hidden");

  try {
    const res = await fetch(`/api/quiz/next?category=${encodeURIComponent(category)}`);
    const data = await res.json();

    if (!res.ok) {
      setFeedback(data.error || "Erro ao buscar próxima pergunta.", "bad");
      return;
    }

    if (data.completed) {
      currentAttempt = null;
      timerLabel.textContent = "Tempo restante: --s";
      progressBar.style.width = "0%";
      setFeedback(data.message || "Categoria concluída!", "ok");
      return;
    }

    renderQuestion(data);
  } catch {
    setFeedback("Erro de rede ao buscar pergunta.", "bad");
  }
}

async function loadCategories() {
  const res = await fetch("/api/categories");
  const data = await res.json();
  categorySelect.innerHTML = "";
  (data.categories || []).forEach((item) => {
    const opt = document.createElement("option");
    opt.value = item.category;
    opt.textContent = `${item.category} (${item.total_questions})`;
    categorySelect.appendChild(opt);
  });
}

async function init() {
  const res = await fetch("/api/me");
  const data = await res.json();

  if (!data.authenticated || !data.user) {
    loginCard.classList.remove("hidden");
    gameCard.classList.add("hidden");
    return;
  }

  loginCard.classList.add("hidden");
  gameCard.classList.remove("hidden");

  const avatarUrl = data.user.avatar
    ? `https://cdn.discordapp.com/avatars/${data.user.user_id}/${data.user.avatar}.png`
    : "https://cdn.discordapp.com/embed/avatars/0.png";

  userBox.innerHTML = `
    <img src="${avatarUrl}" alt="${data.user.username}" />
    <span>${data.user.username}</span>
  `;
  scoreLabel.textContent = `Pontos: ${data.user.score || 0}`;

  await loadCategories();
}

startBtn.addEventListener("click", loadNextQuestion);
init();
