import { comTratamento } from "../../../src/http.js";
import { executarFlag } from "../../../src/jogos.js";

export async function bandeira(request, env) {
  return comTratamento(() => executarFlag(request, env));
}

export const onRequestPost = ({ request, env }) => bandeira(request, env);
