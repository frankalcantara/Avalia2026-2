import { obterUsuario, usuarioPublico } from "../../src/auth.js";
import { comTratamento, json } from "../../src/http.js";

export async function me(request, env) {
  return comTratamento(async () => {
    const u = await obterUsuario(request, env);
    return json({ usuario: u ? usuarioPublico(u) : null });
  });
}

export const onRequestGet = ({ request, env }) => me(request, env);
