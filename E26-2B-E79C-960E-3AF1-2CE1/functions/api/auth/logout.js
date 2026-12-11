// /api/auth/logout | encerra a sessao apagando o cookie. So POST e so da mesma origem.
import { SESSION_COOKIE, clearCookie, isSameOrigin, json } from "../../_lib/session.js";

export async function onRequest(contexto) {
  const request = contexto.request;

  // So aceita POST; qualquer outro metodo leva 405.
  if (request.method !== "POST") {
    return json({ ok: false, error: "Metodo nao permitido." }, 405, { Allow: "POST" });
  }

  // Protecao contra CSRF: o pedido tem que vir do proprio site.
  if (!isSameOrigin(request)) {
    return json({ ok: false, error: "Origem nao permitida." }, 403);
  }

  // Manda o navegador apagar o cookie de sessao.
  return json({ ok: true }, 200, { "Set-Cookie": clearCookie(SESSION_COOKIE) });
}