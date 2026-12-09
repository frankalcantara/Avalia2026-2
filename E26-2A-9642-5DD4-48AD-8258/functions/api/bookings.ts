import { requireUser } from "../_shared/auth";
import { errorJson, json, readJson } from "../_shared/http";
import { dateInBookingWindow, formatLocal, isValidDate, timeZone, validateBookingTime } from "../_shared/time";
import type { BookingRow, Env, ServiceRow } from "../_shared/types";

interface CreateBookingBody {
  serviceId?: unknown;
  date?: unknown;
  time?: unknown;
  notes?: unknown;
}

function publicBooking(row: BookingRow, zone: string) {
  const start = formatLocal(row.starts_at, zone);
  const end = formatLocal(row.ends_at, zone);
  return {
    id: row.id,
    serviceId: row.service_id,
    serviceName: row.service_name,
    durationMinutes: row.duration_minutes,
    priceCents: row.price_cents,
    date: start.date,
    time: start.time,
    endTime: end.time,
    notes: row.notes,
    status: row.status,
  };
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await requireUser(request, env);
  if (user instanceof Response) return user;
  try {
    const result = await env.DB.prepare(
      `SELECT b.id, b.service_id, s.name AS service_name, s.duration_minutes, s.price_cents,
              b.starts_at, b.ends_at, b.notes, b.status
       FROM bookings b JOIN services s ON s.id = b.service_id
       WHERE b.user_id = ? ORDER BY b.starts_at DESC LIMIT 100`,
    ).bind(user.id).all<BookingRow>();
    return json({ bookings: (result.results || []).map((row) => publicBooking(row, timeZone(env))) });
  } catch {
    return errorJson("Não foi possível carregar seus agendamentos.", 500);
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const auth = await requireUser(request, env);
  if (auth instanceof Response) return auth;
  const body = await readJson<CreateBookingBody>(request);
  const serviceId = typeof body?.serviceId === "number" ? body.serviceId : typeof body?.serviceId === "string" && /^\d+$/.test(body.serviceId) ? Number(body.serviceId) : NaN;
  if (!body || !Number.isInteger(serviceId) || serviceId < 1 || typeof body.date !== "string" || typeof body.time !== "string") {
    return errorJson("Confira o serviço, a data e o horário.", 400);
  }
  const notes = typeof body.notes === "string" ? body.notes.trim() : "";
  if (notes.length > 500) return errorJson("A observação pode ter no máximo 500 caracteres.", 400);
  if (!isValidDate(body.date)) return errorJson("A data informada não é válida.", 400);
  const zone = timeZone(env);
  if (!dateInBookingWindow(body.date, zone)) return errorJson("Escolha uma data entre hoje e os próximos 60 dias.", 400);

  try {
    const service = await env.DB.prepare(
      "SELECT id, duration_minutes FROM services WHERE id = ? AND active = 1 LIMIT 1",
    ).bind(serviceId).first<Pick<ServiceRow, "id" | "duration_minutes">>();
    if (!service) return errorJson("Esse serviço não está disponível.", 404);
    const slot = validateBookingTime(body.date, body.time, zone, service.duration_minutes);
    if (!slot || slot.start <= Math.floor(Date.now() / 1000)) return errorJson("Esse horário não pode ser reservado.", 400);

    const bookingId = crypto.randomUUID();
    const now = Math.floor(Date.now() / 1000);
    const insert = await env.DB.prepare(
      `INSERT INTO bookings (id, user_id, service_id, starts_at, ends_at, notes, status, created_at)
       SELECT ?, ?, ?, ?, ?, ?, 'confirmed', ?
       WHERE NOT EXISTS (
         SELECT 1 FROM bookings WHERE status = 'confirmed' AND starts_at < ? AND ends_at > ?
       )`,
    ).bind(bookingId, auth.id, serviceId, slot.start, slot.end, notes || null, now, slot.end, slot.start).run();
    if (!insert.meta.changes) return errorJson("Esse horário acabou de ser reservado. Escolha outro.", 409);
    return json({ booking: {
      id: bookingId,
      serviceId: service.id,
      date: body.date,
      time: body.time,
      endTime: formatLocal(slot.end, zone).time,
      status: "confirmed",
      notes: notes || null,
    } }, 201);
  } catch {
    return errorJson("Não foi possível concluir o agendamento.", 500);
  }
};
