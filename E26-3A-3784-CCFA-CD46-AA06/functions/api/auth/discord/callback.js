import { apagarCookie, comTratamento, lerCookies, redirecionar } from "../../../../src/http.js";
import { COOKIE_STATE, criarSessao, iguaisSeguro } from "../../../../src/auth.js";

export async function callbackDiscord(request, env) {
  return comTratamento(async () => {
    const url = new URL(request.url);
    const falha = () => redirecionar(new URL("/?erro=login", url.origin).toString(), [apagarCookie(COOKIE_STATE, request)]);

    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const esperado = lerCookies(request)[COOKIE_STATE];
    if (!code || !state || !esperado || !iguaisSeguro(state, esperado)) return falha();
    if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) return falha();

    let perfil;
    try {
      const tokenResp = await fetch("https://discord.com/api/oauth2/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          client_id: env.DISCORD_CLIENT_ID,
          client_secret: env.DISCORD_CLIENT_SECRET,
          grant_type: "authorization_code",
          code,
          redirect_uri: `${url.origin}/api/auth/discord/callback`,
        }).toString(),
      });
      if (!tokenResp.ok) return falha();
      const token = await tokenResp.json();
      if (!token || typeof token.access_token !== "string") return falha();
      const perfilResp = await fetch("https://discord.com/api/users/@me", {
        headers: { Authorization: `Bearer ${token.access_token}` },
      });
      if (!perfilResp.ok) return falha();
      perfil = await perfilResp.json();
    } catch {
      return falha();
    }
    if (!perfil || typeof perfil.id !== "string" || !/^\d+$/.test(perfil.id)) return falha();

    const nome = String(perfil.global_name || perfil.username || "Jogador").slice(0, 100);
    const avatar = typeof perfil.avatar === "string" ? perfil.avatar : null;
    const agora = Date.now();
    await env.DB
      .prepare(
        "INSERT INTO usuarios (id, nome, avatar, criado_em, atualizado_em) VALUES (?1, ?2, ?3, ?4, ?4) ON CONFLICT(id) DO UPDATE SET nome = excluded.nome, avatar = excluded.avatar, atualizado_em = excluded.atualizado_em",
      )
      .bind(perfil.id, nome, avatar, agora)
      .run();
    const cookieSessao = await criarSessao(env, request, perfil.id, agora);
    return redirecionar(new URL("/", url.origin).toString(), [cookieSessao, apagarCookie(COOKIE_STATE, request)]);
  });
}

export const onRequestGet = ({ request, env }) => callbackDiscord(request, env);
