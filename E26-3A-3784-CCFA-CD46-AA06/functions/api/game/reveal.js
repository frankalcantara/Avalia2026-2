import { comTratamento } from "../../../src/http.js";
import { executarReveal } from "../../../src/jogos.js";

export async function revelar(request, env) {
  return comTratamento(() => executarReveal(request, env));
}

export const onRequestPost = ({ request, env }) => revelar(request, env);
