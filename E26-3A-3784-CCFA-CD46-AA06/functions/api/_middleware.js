// Middleware de /api/*: anti-CSRF (Origin) em métodos que mudam estado e rede de segurança para erros.
import { comTratamento, erro } from "../../src/http.js";

const METODOS_SEGUROS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Devolve uma Response 403 se o Origin não bater com a origem da requisição; senão null. */
export function checarOrigem(request) {
  if (METODOS_SEGUROS.has(request.method)) return null;
  const origem = request.headers.get("Origin");
  if (!origem || origem !== new URL(request.url).origin) {
    return erro(403, "ORIGEM_INVALIDA", "Origem da requisição não permitida.");
  }
  return null;
}

export async function onRequest(context) {
  const bloqueio = checarOrigem(context.request);
  if (bloqueio) return bloqueio;
  return comTratamento(() => context.next());
}
