import { encerrarSessao } from "../../../src/auth.js";
import { comTratamento, json } from "../../../src/http.js";

export async function logout(request, env) {
  return comTratamento(async () => {
    const cookie = await encerrarSessao(request, env);
    return json({ ok: true }, 200, { "Set-Cookie": cookie });
  });
}

export const onRequestPost = ({ request, env }) => logout(request, env);
