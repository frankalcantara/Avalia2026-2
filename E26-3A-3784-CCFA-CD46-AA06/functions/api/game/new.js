import { exigirUsuario } from "../../../src/auth.js";
import { comTratamento, erro, json, lerJson } from "../../../src/http.js";
import { criarJogo, serializarJogo } from "../../../src/jogos.js";
import { validarConfig } from "../../../src/minesweeper.js";

export async function novoJogo(request, env) {
  return comTratamento(async () => {
    const { usuario, resposta } = await exigirUsuario(request, env);
    if (resposta) return resposta;
    const corpo = await lerJson(request);
    const v = validarConfig(corpo);
    if (!v.ok) return erro(400, "CONFIG_INVALIDA", v.erro);
    const row = await criarJogo(env, usuario.id, v.config);
    return json({ jogo: serializarJogo(row) }, 201);
  });
}

export const onRequestPost = ({ request, env }) => novoJogo(request, env);
