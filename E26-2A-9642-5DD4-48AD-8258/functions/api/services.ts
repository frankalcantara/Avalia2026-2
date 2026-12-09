import { errorJson, json } from "../_shared/http";
import type { Env, ServiceRow } from "../_shared/types";

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  try {
    const result = await env.DB.prepare(
      "SELECT id, name, description, duration_minutes, price_cents FROM services WHERE active = 1 ORDER BY sort_order, id",
    ).all<ServiceRow>();
    return json({ services: (result.results || []).map((service) => ({
      id: service.id,
      name: service.name,
      description: service.description,
      durationMinutes: service.duration_minutes,
      priceCents: service.price_cents,
    })) });
  } catch {
    return errorJson("Não foi possível carregar os serviços.", 500);
  }
};
