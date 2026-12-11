/**
 * lib/http.js — utilitários HTTP compartilhados pelas Cloudflare Pages Functions.
 *
 * Regras:
 *  - Envelope de erro único: { ok: false, error: { code, message } }.
 *  - Nunca vazar stack trace, segredo ou detalhe interno.
 *  - `Cache-Control: no-store` em toda resposta JSON.
 *  - Toda rota mutante chama `assertSameOrigin` (CSRF por origem).
 */

const JSON_CONTENT_TYPE = "application/json; charset=utf-8";

/** Erro de aplicação com código estável e status HTTP. */
export class HttpError extends Error {
  constructor(code, status, message) {
    super(message || code);
    this.name = "HttpError";
    this.code = code;
    this.status = status;
  }
}

/** Resposta JSON padronizada. */
export function json(data, status = 200, extraHeaders = undefined) {
  const headers = new Headers({
    "Content-Type": JSON_CONTENT_TYPE,
    "Cache-Control": "no-store",
  });
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers.set(key, value);
    }
  }
  return new Response(JSON.stringify(data), { status, headers });
}

/** Envelope de erro padrão. */
export function fail(code, status, message) {
  return json({ ok: false, error: { code, message } }, status);
}

/** Resposta sem corpo (204) — usada em logout. */
export function noContent(extraHeaders = undefined) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (extraHeaders) {
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers.set(key, value);
    }
  }
  return new Response(null, { status: 204, headers });
}

/**
 * Lê e valida um corpo JSON.
 * @throws {HttpError} INVALID_BODY (400) | PAYLOAD_TOO_LARGE (413)
 */
export async function readJson(request, maxBytes = 8192) {
  const contentType = (request.headers.get("Content-Type") || "").trim().toLowerCase();
  if (!contentType.startsWith("application/json")) {
    throw new HttpError("INVALID_BODY", 400, "Content-Type deve ser application/json.");
  }

  const text = await request.text();
  const bytes = new TextEncoder().encode(text).byteLength;
  if (bytes > maxBytes) {
    throw new HttpError("PAYLOAD_TOO_LARGE", 413, "Corpo da requisição excede o limite permitido.");
  }

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HttpError("INVALID_BODY", 400, "JSON inválido.");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new HttpError("INVALID_BODY", 400, "Corpo deve ser um objeto JSON.");
  }
  return parsed;
}

/**
 * Origem declarada pela requisição (Origin, ou Referer como fallback).
 * Devolve `null` quando ausente ou não parseável (inclusive "null" literal).
 */
export function originOf(request) {
  const raw = request.headers.get("Origin") || request.headers.get("Referer") || "";
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

/**
 * Compara a origem declarada com a origem real da requisição.
 * Ausente ou divergente -> 403 ORIGIN_MISMATCH (fail closed).
 * @throws {HttpError}
 */
export function assertSameOrigin(request) {
  const declared = originOf(request);
  const expected = new URL(request.url).origin;
  if (!declared || declared !== expected) {
    throw new HttpError("ORIGIN_MISMATCH", 403, "Origem da requisição não permitida.");
  }
}

/** Garante o binding D1; sem ele nada é gravado nem lido (fail closed). */
export function requireDb(env) {
  if (!env || !env.DB || typeof env.DB.prepare !== "function") {
    throw new HttpError("DB_UNAVAILABLE", 503, "Banco de dados indisponível.");
  }
  return env.DB;
}

/** Coordenada inteira 0..9 ou `null`. Rejeita string, float, booleano e NaN. */
export function toIntCoord(value) {
  if (!Number.isInteger(value)) return null;
  if (value < 0 || value > 9) return null;
  return value;
}

/** Somente leitura? Usado por handlers para responder 405 de forma explícita. */
export function methodNotAllowed(allowed) {
  return json(
    { ok: false, error: { code: "METHOD_NOT_ALLOWED", message: "Método não permitido." } },
    405,
    { Allow: allowed },
  );
}

/**
 * Wrapper de handler: captura qualquer exceção e devolve o envelope de erro,
 * nunca stack trace.
 */
export function handle(fn) {
  return async function wrapped(context) {
    try {
      return await fn(context);
    } catch (err) {
      if (err instanceof HttpError) {
        return fail(err.code, err.status, err.message);
      }
      if (err && typeof err.code === "string" && Number.isInteger(err.status)) {
        return fail(err.code, err.status, err.message || err.code);
      }
      return fail("INTERNAL_ERROR", 500, "Erro interno do servidor.");
    }
  };
}

/**
 * Retenção das janelas de rate limit, em segundos.
 *
 * O expurgo é GLOBAL (uma tabela, vários buckets), então o corte NÃO pode
 * depender da janela do bucket que o disparou: um bucket de 60 s jamais pode
 * apagar a janela CORRENTE de um bucket de 1 h. Por isso usa-se um teto
 * absoluto — nenhuma janela de duração <= 24 h é alcançável.
 *
 * Observação: `rate_limits` tem `bucket` como PK, ou seja, já é no máximo uma
 * linha por bucket; este expurgo apenas remove buckets inativos há mais de um
 * dia (crescimento por churn de usuários).
 */
const RATE_LIMIT_RETENTION_SECONDS = 86400;

/**
 * Expurgo best-effort de janelas vencidas na tabela `rate_limits`.
 * Nunca lança: falha de limpeza não pode negar/derrubar a operação principal.
 */
async function sweepRateLimits(db, cutoff) {
  try {
    await db.prepare("DELETE FROM rate_limits WHERE window_start < ?").bind(cutoff).run();
  } catch {
    /* opcional: só evita crescimento indefinido da tabela */
  }
}

/**
 * Rate limit por janela fixa em segundos, persistido em D1 (tabela rate_limits).
 * Uma janela nova por bucket dispara (no máximo uma vez) o expurgo das janelas
 * antigas. Nunca lança: em caso de falha do banco, nega por segurança.
 * @returns {Promise<{allowed: boolean, remaining: number}>}
 */
export async function consumeRateLimit(env, bucket, limit, windowSeconds) {
  try {
    const db = requireDb(env);
    const nowSec = Math.floor(Date.now() / 1000);
    const windowStart = nowSec - (nowSec % windowSeconds);

    const row = await db
      .prepare("SELECT window_start, count FROM rate_limits WHERE bucket = ?")
      .bind(bucket)
      .first();

    if (!row || Number(row.window_start) !== windowStart) {
      await db
        .prepare(
          `INSERT INTO rate_limits (bucket, window_start, count) VALUES (?, ?, 1)
           ON CONFLICT(bucket) DO UPDATE SET window_start = excluded.window_start, count = 1`,
        )
        .bind(bucket, windowStart)
        .run();
      // Corte absoluto (independe da janela deste bucket) — ver comentário de
      // RATE_LIMIT_RETENTION_SECONDS.
      await sweepRateLimits(db, nowSec - RATE_LIMIT_RETENTION_SECONDS);
      return { allowed: true, remaining: Math.max(0, limit - 1) };
    }

    const used = Number(row.count) || 0;
    if (used >= limit) return { allowed: false, remaining: 0 };

    await db
      .prepare("UPDATE rate_limits SET count = count + 1 WHERE bucket = ? AND window_start = ?")
      .bind(bucket, windowStart)
      .run();
    return { allowed: true, remaining: Math.max(0, limit - used - 1) };
  } catch {
    return { allowed: false, remaining: 0 };
  }
}
