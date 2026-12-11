export function getSessionUser(request) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const match = cookieHeader.match(/(?:^|;\s*)discord_session=([^;]+)/);
  if (!match) return null;
  try {
    const decoded = decodeURIComponent(atob(match[1]));
    const parsed = JSON.parse(decoded);
    if (!parsed || !parsed.userId) return null;
    return {
      user_id: String(parsed.userId),
      username: String(parsed.username || "Jogador"),
      avatar: parsed.avatar ? String(parsed.avatar) : ""
    };
  } catch {
    return null;
  }
}

export function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}
