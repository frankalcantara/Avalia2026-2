import { exigirUsuario } from "../../../src/auth.js";
import { comTratamento, json } from "../../../src/http.js";
import { buscarJogoAtual, jogoParaResposta } from "../../../src/jogos.js";

export async function jogoAtual(request, env) {
  return comTratamento(async () => {
    const { usuario, resposta } = await exigirUsuario(request, env);
    if (resposta) return resposta;
    const row = await buscarJogoAtual(env, usuario.id);
    return json({ jogo: row ? await jogoParaResposta(env, row) : null });
  });
}

export const onRequestGet = ({ request, env }) => jogoAtual(request, env);
