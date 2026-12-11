const HORAS = Array.from({ length: 14 }, (_, i) => i + 8); // 08:00 a 21:00
const LIMITE_DIA = 2;
const $ = (id) => document.getElementById(id);
let usuario = null;
let ocupado = false;

function agoraSP() {
  const [data, h] = new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).split(" ");
  return { data, hora: Number(h.slice(0, 2)) };
}

function somarDias(data, n) {
  const d = new Date(data + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function api(url, opts) {
  const r = await fetch(url, opts);
  const d = r.status === 204 ? {} : await r.json().catch(() => ({}));
  return { ok: r.ok, d };
}

function aviso(texto, erro) {
  const el = $("mensagem");
  el.textContent = texto;
  el.className = erro ? "erro" : "ok";
}

function criarCelula(sala, h, r, data, agora) {
  const b = document.createElement("button");
  b.type = "button";
  const hh = String(h).padStart(2, "0") + ":00";
  const passado = data < agora.data || (data === agora.data && h <= agora.hora);
  let estado;
  if (r && r.minha) { b.className = "slot minha"; b.textContent = "Sua reserva"; b.onclick = () => cancelar(r.id); estado = "sua reserva, clique para cancelar"; }
  else if (r) { b.className = "slot terceiro"; b.textContent = r.username || "Reservado"; b.disabled = true; estado = "reservado por " + (r.username || "outro estudante"); }
  else if (passado) { b.className = "slot passado"; b.textContent = "Indisponível"; b.disabled = true; estado = "indisponível"; }
  else { b.className = "slot livre"; b.textContent = "Livre"; b.onclick = () => reservar(sala.id, h); estado = "livre, clique para reservar"; }
  b.setAttribute("aria-label", sala.nome + ", " + hh + ", " + estado);
  return b;
}

async function carregarGrade() {
  const data = $("dia").value;
  const head = $("gradeHead"), body = $("gradeBody"), wrap = $("tabelaWrap");
  if (!usuario || !data) return;
  wrap.setAttribute("aria-busy", "true");

  const [rs, rr] = await Promise.all([api("/api/salas"), api("/api/reservas?data=" + data)]);
  wrap.setAttribute("aria-busy", "false");
  if (!rs.ok || !rr.ok) return aviso(rr.d.erro || rs.d.erro || "Não foi possível carregar a grade.", true);

  head.replaceChildren();
  body.replaceChildren();
  const minhas = rr.d.reservas.filter((r) => r.minha).length;
  const contador = $("contador");
  contador.hidden = false;
  contador.textContent = "Suas horas neste dia: " + minhas + "/" + LIMITE_DIA;
  contador.classList.toggle("cheio", minhas >= LIMITE_DIA);

  const ocupadas = new Map(rr.d.reservas.map((r) => [r.sala_id + "-" + r.hora_inicio, r]));
  const agora = agoraSP();

  const cab = document.createElement("tr");
  cab.appendChild(document.createElement("th"));
  rs.d.salas.forEach((s) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.textContent = s.nome;
    cab.appendChild(th);
  });
  head.appendChild(cab);

  HORAS.forEach((h) => {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = String(h).padStart(2, "0") + ":00";
    tr.appendChild(th);
    rs.d.salas.forEach((s) => {
      const td = document.createElement("td");
      td.appendChild(criarCelula(s, h, ocupadas.get(s.id + "-" + h), data, agora));
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
}

async function executar(url, opts, sucesso, falha) {
  if (ocupado) return;
  ocupado = true;
  const r = await api(url, opts);
  aviso(r.ok ? sucesso : r.d.erro || falha, !r.ok);
  ocupado = false;
  carregarGrade();
}

function reservar(salaId, hora) {
  executar("/api/reservas", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ salaId, data: $("dia").value, hora }),
  }, "Reserva confirmada!", "Erro ao reservar.");
}

function cancelar(id) {
  executar("/api/reservas?id=" + id, { method: "DELETE" }, "Reserva cancelada.", "Erro ao cancelar.");
}

function mudarDia(data) {
  const dia = $("dia");
  if (!data || data < dia.min) return;
  dia.value = data;
  atualizarBotoesDia();
  carregarGrade();
}

function atualizarBotoesDia() {
  $("diaAnterior").disabled = $("dia").value <= $("dia").min;
}

async function iniciar() {
  const dia = $("dia");
  dia.value = dia.min = agoraSP().data;
  atualizarBotoesDia();
  dia.addEventListener("change", () => mudarDia(dia.value));
  $("diaAnterior").addEventListener("click", () => mudarDia(somarDias(dia.value, -1)));
  $("diaProximo").addEventListener("click", () => mudarDia(somarDias(dia.value, 1)));
  $("sairBtn").addEventListener("click", async () => {
    await api("/api/me", { method: "DELETE" });
    location.href = "/";
  });

  const erroAuth = new URLSearchParams(location.search).get("auth_error");
  if (erroAuth) aviso("Falha no login com o Discord: " + erroAuth, true);

  const me = await api("/api/me");
  if (me.ok) {
    usuario = me.d;
    $("discordUserText").textContent = "Discord: " + usuario.username;
    $("discordLoginLink").removeAttribute("href");
    if (usuario.avatar) { $("avatar").src = usuario.avatar; $("avatar").hidden = false; }
    $("sairBtn").hidden = false;
    carregarGrade();
  } else if (!erroAuth) {
    aviso("Entre com o Discord para ver a grade e fazer reservas.", false);
  }
}

iniciar();
