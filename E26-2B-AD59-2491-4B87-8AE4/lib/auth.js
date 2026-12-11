// Funções compartilhadas pelas Pages Functions (sessão, JSON e datas)

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export function readCookie(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  const m = cookie.match(new RegExp("(?:^|;\\s*)" + name + "=([^;]+)"));
  return m ? m[1] : null;
}

// Procura o token do cookie na tabela sessions e devolve o usuário (ou null)
export async function getUser(request, env) {
  const token = readCookie(request, "session");
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  return await env.DB.prepare(
    `SELECT u.user_id AS id, u.username, u.avatar
       FROM sessions s JOIN discord_users u ON u.user_id = s.user_id
      WHERE s.token = ? AND s.expires_at > ?`
  ).bind(token, Date.now()).first();
}

export function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

// "2026-12-06" vira um número de dias, para saber se dois dias são consecutivos
export function dayNum(s) {
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}
