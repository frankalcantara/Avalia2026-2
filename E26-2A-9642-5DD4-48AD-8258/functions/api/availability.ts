import { errorJson, json } from "../_shared/http";
import { dayBounds, dateInBookingWindow, isValidDate, makeSlots, timeZone } from "../_shared/time";
import type { Env, ServiceRow } from "../_shared/types";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const day = url.searchParams.get("date") || "";
  const serviceId = Number(url.searchParams.get("serviceId"));
  if (!isValidDate(day) || !Number.isInteger(serviceId) || serviceId < 1) return errorJson("Informe uma data e um serviço válidos.", 400);
  const zone = timeZone(env);
  if (!dateInBookingWindow(day, zone)) return json({ slots: [] });

  try {
    const service = await env.DB.prepare("SELECT id, duration_minutes FROM services WHERE id = ? AND active = 1 LIMIT 1")
      .bind(serviceId).first<Pick<ServiceRow, "id" | "duration_minutes">>();
    if (!service) return errorJson("Esse serviço não está disponível.", 404);
    const bounds = dayBounds(day, zone);
    const busy = await env.DB.prepare(
      "SELECT starts_at, ends_at FROM bookings WHERE status = 'confirmed' AND starts_at < ? AND ends_at > ?",
    ).bind(bounds.end, bounds.start).all<{ starts_at: number; ends_at: number }>();
    return json({ slots: makeSlots(day, zone, service.duration_minutes, busy.results || []) });
  } catch {
    return errorJson("Não foi possível consultar os horários.", 500);
  }
};
