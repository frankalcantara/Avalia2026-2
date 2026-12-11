/**
 * GET  /api/activities — lista somente as atividades do usuário autenticado.
 * POST /api/activities — cadastra uma atividade após validações no servidor.
 */
import { requireSession } from "../_lib/session.js";

const CHAVE_PROJETO = "E26-2A-B7E7-BC20-7E3A-8B41";
const CATEGORIES = ["ensino", "pesquisa", "extensao"];

function normalizeCategory(value) {
  const category = String(value || "").trim().toLowerCase();
  return category === "extensão" ? "extensao" : category;
}

function validateUrl(value) {
  if (typeof value !== "string") return false;
  if (value.length > 2048) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

async function getConfig(env) {
  const config = await env.DB.prepare(
    "SELECT config_key, config_value FROM project_config WHERE config_key IN (?, ?)"
  ).bind("category_limit", "total_limit").all();

  const values = { categoryLimit: 60, totalLimit: 180 };
  for (const row of config.results || []) {
    if (row.config_key === "category_limit") values.categoryLimit = Number(row.config_value);
    if (row.config_key === "total_limit") values.totalLimit = Number(row.config_value);
  }
  return values;
}

export async function onRequestGet(context) {
  const { env } = context;
  const session = await requireSession(context.request, env);
  if (!session) {
    return Response.json({ ok: false, error: "Unauthorized", message: "Usuário não autenticado." }, { status: 401 });
  }
  if (!env.DB) {
    return Response.json({ ok: false, error: "D1Unavailable", message: "Banco D1 não configurado." }, { status: 503 });
  }

  const [config, activityResult, sumResult] = await Promise.all([
    getConfig(env),
    env.DB.prepare(
      "SELECT id, title, category, hours, certificate_url, created_at FROM activities WHERE user_id = ? ORDER BY created_at DESC, id DESC"
    ).bind(session.userId).all(),
    env.DB.prepare(
      "SELECT category, COALESCE(SUM(hours), 0) AS used FROM activities WHERE user_id = ? GROUP BY category"
    ).bind(session.userId).all(),
  ]);

  const totals = Object.fromEntries(CATEGORIES.map((category) => [category, 0]));
  for (const row of sumResult.results || []) {
    if (CATEGORIES.includes(row.category)) totals[row.category] = Number(row.used);
  }

  const totalUsed = CATEGORIES.reduce((sum, category) => sum + totals[category], 0);
  const categories = {};
  for (const category of CATEGORIES) {
    categories[category] = {
      used: totals[category],
      limit: config.categoryLimit,
      remaining: Math.max(0, config.categoryLimit - totals[category]),
    };
  }

  return Response.json({
    ok: true,
    chave: CHAVE_PROJETO,
    activities: activityResult.results || [],
    summary: {
      totalLimit: config.totalLimit,
      totalUsed,
      totalRemaining: Math.max(0, config.totalLimit - totalUsed),
      categories,
    },
  });
}

export async function onRequestPost(context) {
  const { env, request } = context;
  const session = await requireSession(request, env);
  if (!session) {
    return Response.json({ ok: false, error: "Unauthorized", message: "Usuário não autenticado." }, { status: 401 });
  }
  if (!env.DB) {
    return Response.json({ ok: false, error: "D1Unavailable", message: "Banco D1 não configurado." }, { status: 503 });
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return Response.json({ ok: false, error: "InvalidJson", message: "Envie um objeto JSON válido." }, { status: 400 });
  }

  const title = typeof body.title === "string" ? body.title.trim() : "";
  const category = normalizeCategory(body.category);
  const hours = typeof body.hours === "number" ? body.hours : Number(body.hours);
  const certificateUrl = typeof body.certificateUrl === "string" ? body.certificateUrl.trim() : "";

  if (!title || title.length > 150) {
    return Response.json({ ok: false, error: "InvalidTitle", message: "Título deve ter entre 1 e 150 caracteres." }, { status: 400 });
  }
  if (!CATEGORIES.includes(category)) {
    return Response.json({ ok: false, error: "InvalidCategory", message: "Categoria deve ser ensino, pesquisa ou extensao." }, { status: 400 });
  }
  if (!Number.isFinite(hours) || hours <= 0 || hours > 60) {
    return Response.json({ ok: false, error: "InvalidHours", message: "Horas devem ser um número maior que zero e até 60." }, { status: 400 });
  }
  if (!validateUrl(certificateUrl)) {
    return Response.json({ ok: false, error: "InvalidCertificateUrl", message: "Informe uma URL HTTP ou HTTPS válida." }, { status: 400 });
  }

  const config = await getConfig(env);
  const result = await env.DB.prepare(`
    INSERT INTO activities (user_id, title, category, hours, certificate_url)
    SELECT ?, ?, ?, ?, ?
    WHERE
      (SELECT COALESCE(SUM(hours), 0) FROM activities WHERE user_id = ? AND category = ?) + ? <= ?
      AND
      (SELECT COALESCE(SUM(hours), 0) FROM activities WHERE user_id = ?) + ? <= ?
  `).bind(
    session.userId, title, category, hours, certificateUrl,
    session.userId, category, hours, config.categoryLimit,
    session.userId, hours, config.totalLimit
  ).run();

  if (!result.meta?.changes) {
    return Response.json({
      ok: false,
      error: "LimitExceeded",
      message: "A atividade excederia o limite de 60 horas da categoria ou o total de 180 horas.",
    }, { status: 409 });
  }

  return Response.json({
    ok: true,
    activity: {
      title,
      category,
      hours,
      certificateUrl,
    },
  }, { status: 201 });
}

export async function onRequest(context) {
  if (context.request.method !== "GET" && context.request.method !== "POST") {
    return Response.json({ ok: false, error: "MethodNotAllowed", message: "Use GET ou POST." }, { status: 405 });
  }
  return context.request.method === "POST" ? onRequestPost(context) : onRequestGet(context);
}
