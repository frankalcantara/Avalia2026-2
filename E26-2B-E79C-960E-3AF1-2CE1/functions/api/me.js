// /api/me | diz quem esta logado, lendo a sessao assinada do cookie.
import { getSession, json } from "../_lib/session.js";

export async function onRequestGet(contexto) {
  // Le e verifica o cookie; devolve null se faltar, for falso ou estiver vencido.
  const sessao = await getSession(contexto.request, contexto.env);

  // Sem sessao valida: responde "nao autenticado".
  if (!sessao) {
    return json({ ok: true, authenticated: false, user: null });
  }

  // Com sessao: os dados vem do cookie assinado, nunca do cliente.
  return json({
    ok: true,
    authenticated: true,
    user: { userId: sessao.uid, username: sessao.name, avatar: sessao.avatar },
  });
}