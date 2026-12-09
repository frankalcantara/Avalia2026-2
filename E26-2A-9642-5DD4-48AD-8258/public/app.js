const sampleServices = [
  { id: "demo-corte", name: "Corte tradicional", description: "Acabamento na tesoura ou máquina, do seu jeito.", durationMinutes: 45, priceCents: 5500 },
  { id: "demo-corte-barba", name: "Corte + barba", description: "Corte completo e barba desenhada na navalha.", durationMinutes: 75, priceCents: 8500 },
  { id: "demo-barba", name: "Barba na navalha", description: "Toalha quente, desenho e finalização.", durationMinutes: 30, priceCents: 3800 },
  { id: "demo-acabamento", name: "Pezinho e acabamento", description: "Um ajuste rápido para manter tudo em ordem.", durationMinutes: 20, priceCents: 2500 },
];

const state = {
  services: [],
  catalogIsDemo: false,
  user: null,
  bookings: [],
  selectedSlot: "",
};

const serviceList = document.querySelector("#service-list");
const serviceSelect = document.querySelector("#service-select");
const dateInput = document.querySelector("#booking-date");
const slotList = document.querySelector("#slot-list");
const slotStatus = document.querySelector("#slot-status");
const bookingForm = document.querySelector("#booking-form");
const bookingMessage = document.querySelector("#booking-message");
const bookingSummary = document.querySelector("#booking-summary");
const submitBooking = document.querySelector("#submit-booking");

function formatPrice(priceCents) {
  const value = Number(priceCents);
  if (!Number.isFinite(value)) return "Consulte";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value / 100);
}

function formatDuration(minutes) {
  const value = Number(minutes);
  if (!Number.isFinite(value) || value <= 0) return "Duração a confirmar";
  if (value < 60) return `${value} min`;
  const hours = Math.floor(value / 60);
  const rest = value % 60;
  return rest ? `${hours}h ${rest}min` : `${hours}h`;
}

function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseLocalDate(value, time = "00:00") {
  if (!value) return new Date(0);
  const [year, month, day] = value.split("-").map(Number);
  const [hour = 0, minute = 0] = String(time).split(":").map(Number);
  return new Date(year, month - 1, day, hour, minute);
}

function formatDate(value, options = { weekday: "short", day: "numeric", month: "short" }) {
  const date = parseLocalDate(value);
  if (Number.isNaN(date.getTime())) return value || "Data a confirmar";
  return new Intl.DateTimeFormat("pt-BR", options).format(date).replace(".", "");
}

function serviceName(booking) {
  return booking.serviceName || booking.service_name || booking.name || "Atendimento";
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || data.message || `Não foi possível concluir esta ação (${response.status}).`);
    error.status = response.status;
    throw error;
  }
  return data;
}

function makeElement(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function renderServices() {
  serviceList.replaceChildren();
  serviceSelect.replaceChildren(new Option("Escolha um serviço", ""));

  state.services.forEach((service, index) => {
    const card = makeElement("article", "service-card");
    card.append(makeElement("span", "service-index", `0${index + 1}`));
    card.append(makeElement("h3", "", service.name));
    card.append(makeElement("p", "", service.description || "Um cuidado feito com calma e atenção ao detalhe."));

    const meta = makeElement("div", "service-meta");
    meta.append(makeElement("strong", "", formatPrice(service.priceCents)));
    meta.append(makeElement("span", "", formatDuration(service.durationMinutes)));
    card.append(meta);

    const choose = makeElement("button", "service-choose", "Escolher serviço");
    choose.type = "button";
    choose.append(makeElement("span", "", "→"));
    choose.addEventListener("click", () => selectService(service.id));
    card.append(choose);
    serviceList.append(card);

    const option = new Option(`${service.name} · ${formatPrice(service.priceCents)} · ${formatDuration(service.durationMinutes)}`, service.id);
    serviceSelect.add(option);
  });

  if (!state.services.length) {
    const empty = makeElement("p", "status-line", "Ainda não há serviços cadastrados.");
    serviceList.append(empty);
  }

  const status = document.querySelector("#service-status");
  status.textContent = state.catalogIsDemo
    ? "Catálogo de demonstração. Os agendamentos ficam disponíveis quando o sistema estiver conectado ao banco."
    : state.services.length
      ? ""
      : "Não foi possível carregar os serviços agora. Tente atualizar a página.";
  status.hidden = Boolean(state.services.length && !state.catalogIsDemo);
  updateBookingSummary();
}

function selectedService() {
  return state.services.find((service) => String(service.id) === String(serviceSelect.value));
}

function selectService(id) {
  serviceSelect.value = String(id);
  state.selectedSlot = "";
  updateBookingSummary();
  loadAvailability();
  document.querySelector("#reservar").scrollIntoView({ behavior: "smooth", block: "start" });
  serviceSelect.focus({ preventScroll: true });
}

function updateBookingSummary() {
  const service = selectedService();
  bookingSummary.textContent = service
    ? `${formatPrice(service.priceCents)} · ${formatDuration(service.durationMinutes)} de atendimento`
    : "Selecione um serviço para continuar.";
  submitBooking.disabled = !service || !dateInput.value || !state.selectedSlot || state.catalogIsDemo;
}

function renderSlots(slots) {
  slotList.replaceChildren();
  state.selectedSlot = "";
  if (!slots.length) {
    slotStatus.textContent = "Não encontramos horários livres neste dia. Escolha outra data.";
    updateBookingSummary();
    return;
  }
  slotStatus.textContent = "Toque em um horário para selecionar.";
  slots.forEach((slot) => {
    const button = makeElement("button", "slot-button", slot);
    button.type = "button";
    button.setAttribute("aria-pressed", "false");
    button.addEventListener("click", () => {
      state.selectedSlot = slot;
      slotList.querySelectorAll(".slot-button").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
      updateBookingSummary();
    });
    slotList.append(button);
  });
  updateBookingSummary();
}

async function loadAvailability() {
  const service = selectedService();
  state.selectedSlot = "";
  slotList.replaceChildren();
  if (!service || !dateInput.value) {
    slotStatus.textContent = "Escolha um serviço e uma data para ver os horários.";
    updateBookingSummary();
    return;
  }
  if (state.catalogIsDemo) {
    slotStatus.textContent = "Conecte o catálogo ao sistema de reservas para consultar horários reais.";
    updateBookingSummary();
    return;
  }
  slotStatus.textContent = "Buscando horários livres…";
  updateBookingSummary();
  try {
    const query = new URLSearchParams({ date: dateInput.value, serviceId: String(service.id) });
    const data = await api(`/api/availability?${query}`);
    renderSlots(Array.isArray(data.slots) ? data.slots : []);
  } catch (error) {
    slotStatus.textContent = error.status === 401
      ? "Entre na sua conta para consultar e reservar horários."
      : "Não conseguimos consultar os horários agora. Tente novamente em instantes.";
    updateBookingSummary();
  }
}

function setAccountView() {
  const authPrompt = document.querySelector("#auth-prompt");
  const bookingWrap = document.querySelector("#booking-list-wrap");
  const greeting = document.querySelector("#account-greeting");
  authPrompt.hidden = Boolean(state.user);
  bookingWrap.hidden = !state.user;
  greeting.textContent = state.user ? `Olá, ${state.user.displayName || state.user.name || state.user.username || "bem-vindo"}.` : "";
}

function bookingRow(booking, allowCancel) {
  const row = makeElement("article", "booking-row");
  const dateTime = makeElement("div", "booking-date", `${formatDate(booking.date)} · ${booking.time || "Horário a confirmar"}`);
  const info = makeElement("div", "booking-info");
  info.append(makeElement("strong", "", serviceName(booking)));
  const details = [booking.durationMinutes ? formatDuration(booking.durationMinutes) : "", booking.priceCents ? formatPrice(booking.priceCents) : ""]
    .filter(Boolean).join(" · ");
  info.append(makeElement("span", "", details || "Casa do Corte"));
  row.append(dateTime, info);

  const action = makeElement("div", "booking-status", "Confirmado");
  const isCancelled = String(booking.status || "").toLowerCase() === "cancelled";
  if (isCancelled) {
    action.textContent = "Cancelado";
    action.classList.add("is-cancelled");
  } else if (allowCancel) {
    const cancel = makeElement("button", "cancel-button", "Cancelar");
    cancel.type = "button";
    cancel.addEventListener("click", () => cancelBooking(booking));
    action.append(cancel);
  } else if (booking.status === "completed") {
    action.textContent = "Concluído";
  }
  row.append(action);
  return row;
}

function renderBookings() {
  const upcoming = document.querySelector("#upcoming-bookings");
  const past = document.querySelector("#past-bookings");
  const status = document.querySelector("#booking-list-status");
  upcoming.replaceChildren();
  past.replaceChildren();
  const now = new Date();
  const activeFuture = [];
  const older = [];
  state.bookings.forEach((booking) => {
    const start = parseLocalDate(booking.date, booking.time);
    const cancelled = String(booking.status || "").toLowerCase() === "cancelled";
    if (!cancelled && start >= now) activeFuture.push(booking);
    else older.push(booking);
  });
  activeFuture.sort((a, b) => parseLocalDate(a.date, a.time) - parseLocalDate(b.date, b.time));
  older.sort((a, b) => parseLocalDate(b.date, b.time) - parseLocalDate(a.date, a.time));
  activeFuture.forEach((booking) => upcoming.append(bookingRow(booking, true)));
  older.forEach((booking) => past.append(bookingRow(booking, false)));
  document.querySelector("#upcoming-count").textContent = String(activeFuture.length);
  document.querySelector("#past-count").textContent = String(older.length);
  document.querySelector("#past-bookings-details").hidden = !older.length;
  status.textContent = activeFuture.length ? "" : "Você ainda não tem um próximo horário marcado.";
}

async function cancelBooking(booking) {
  const accepted = window.confirm(`Cancelar ${serviceName(booking)} em ${formatDate(booking.date)} às ${booking.time}?`);
  if (!accepted) return;
  try {
    await api(`/api/bookings/${encodeURIComponent(booking.id)}`, { method: "DELETE" });
    await loadBookings();
    const message = document.querySelector("#booking-list-status");
    message.textContent = "Seu horário foi cancelado.";
  } catch (error) {
    const message = document.querySelector("#booking-list-status");
    message.textContent = error.message || "Não foi possível cancelar. Tente novamente.";
  }
}

async function loadBookings() {
  if (!state.user) {
    state.bookings = [];
    return;
  }
  try {
    const data = await api("/api/bookings");
    state.bookings = Array.isArray(data.bookings) ? data.bookings : [];
    renderBookings();
  } catch (error) {
    document.querySelector("#booking-list-status").textContent = error.message || "Não foi possível carregar sua agenda.";
  }
}

async function loadServices() {
  try {
    const data = await api("/api/services");
    state.services = Array.isArray(data.services) ? data.services : [];
    state.catalogIsDemo = false;
  } catch {
    state.services = sampleServices;
    state.catalogIsDemo = true;
  }
  renderServices();
}

async function loadUser() {
  try {
    const data = await api("/api/me");
    state.user = data.user || null;
  } catch {
    state.user = null;
  }
  setAccountView();
  await loadBookings();
}

bookingForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  bookingMessage.classList.remove("is-error");
  bookingMessage.textContent = "";
  if (state.catalogIsDemo) {
    bookingMessage.textContent = "O catálogo de demonstração não aceita reservas. Tente novamente quando o sistema estiver conectado.";
    bookingMessage.classList.add("is-error");
    return;
  }
  if (!state.user) {
    bookingMessage.textContent = "Entre com Discord para confirmar seu horário. A opção está em Minha agenda.";
    document.querySelector("#minha-agenda").scrollIntoView({ behavior: "smooth", block: "start" });
    return;
  }
  const service = selectedService();
  if (!service || !state.selectedSlot) return;
  submitBooking.disabled = true;
  bookingMessage.textContent = "Confirmando seu horário…";
  try {
    await api("/api/bookings", {
      method: "POST",
      body: JSON.stringify({
        serviceId: service.id,
        date: dateInput.value,
        time: state.selectedSlot,
        notes: document.querySelector("#booking-notes").value.trim(),
      }),
    });
    bookingMessage.textContent = "Pronto, seu horário está reservado. Você encontra os detalhes em Minha agenda.";
    bookingForm.reset();
    dateInput.value = localDateString();
    state.selectedSlot = "";
    slotList.replaceChildren();
    slotStatus.textContent = "Escolha um serviço e uma data para ver os horários.";
    updateBookingSummary();
    await loadBookings();
  } catch (error) {
    bookingMessage.textContent = error.status === 409
      ? "Esse horário acabou de ser reservado. Escolha outro disponível."
      : error.message || "Não foi possível reservar. Tente novamente.";
    bookingMessage.classList.add("is-error");
    if (error.status === 409) await loadAvailability();
  } finally {
    updateBookingSummary();
  }
});

serviceSelect.addEventListener("change", () => {
  state.selectedSlot = "";
  updateBookingSummary();
  loadAvailability();
});
dateInput.addEventListener("change", loadAvailability);
document.querySelector("#logout-button").addEventListener("click", async () => {
  try { await api("/api/auth/logout", { method: "POST" }); }
  finally { window.location.reload(); }
});

dateInput.min = localDateString();
dateInput.value = localDateString();
loadServices();
loadUser();
