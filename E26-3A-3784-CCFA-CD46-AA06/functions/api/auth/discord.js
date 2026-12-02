import { bytesAleatoriosHex, COOKIE_STATE, STATE_SEGUNDOS } from "../../../src/auth.js";
import { comTratamento, erro, montarCookie, redirecionar } from "../../../src/http.js";

export async function iniciarLoginDiscord(request, env) {
  return comTratamento(async () => {
    if (!env.DISCORD_CLIENT_ID) {
      return erro(500, "OAUTH_NAO_CONFIGURADO", "Login com Discord não configurado.");
    }
    const origem = new URL(request.url).origin;
    const state = bytesAleatoriosHex(16);
    const url = new URL("https://discord.com/oauth2/authorize");
    url.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", "identify");
    url.searchParams.set("redirect_uri", `${origem}/api/auth/discord/callback`);
    url.searchParams.set("state", state);
    return redirecionar(url.toString(), [montarCookie(COOKIE_STATE, state, { maxAge: STATE_SEGUNDOS, request })]);
  });
}

export const onRequestGet = ({ request, env }) => iniciarLoginDiscord(request, env);
