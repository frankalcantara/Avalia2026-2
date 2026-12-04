/**
 * Cloudflare Pages Function — /api/auth/logout
 * Encerra a sessão removendo o cookie discord_session.
 */
export async function onRequest({ request }) {
  const headers = {
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
  };

  if (request.method !== "POST") {
    return new Response(
      JSON.stringify({ ok: false, error: "method_not_allowed" }),
      {
        status: 405,
        headers: {
          ...headers,
          Allow: "POST",
        },
      }
    );
  }

  const requestOrigin = request.headers.get("Origin");
  const expectedOrigin = new URL(request.url).origin;

  if (!requestOrigin || requestOrigin !== expectedOrigin) {
    return new Response(
      JSON.stringify({ ok: false, error: "forbidden_origin" }),
      {
        status: 403,
        headers,
      }
    );
  }

  headers["Set-Cookie"] =
    "discord_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";

  return new Response(
    JSON.stringify({ ok: true, message: "Logout realizado com sucesso." }),
    {
      status: 200,
      headers,
    }
  );
}