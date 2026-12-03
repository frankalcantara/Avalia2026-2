import { avatarUrl } from "../../src/auth.js";
import { comTratamento, erro, json } from "../../src/http.js";
import { chaveConfig, validarConfig } from "../../src/minesweeper.js";

function configDaQuery(params) {
  const dif = params.get("dificuldade");
  if (dif !== null) return validarConfig({ dificuldade: dif });
  const num = (k) => {
    const v = params.get(k);
    return v !== null && /^\d{1,4}$/.test(v) ? Number(v) : NaN;
  };
  return validarConfig({ linhas: num("linhas"), colunas: num("colunas"), minas: num("minas") });
}

export async function ranking(request, env) {
  return comTratamento(async () => {
    const v = configDaQuery(new URL(request.url).searchParams);
    if (!v.ok) return erro(400, "CONFIG_INVALIDA", v.erro);
    const chave = chaveConfig(v.config);
    const { results } = await env.DB
      .prepare(
        "SELECT r.usuario_id AS usuario_id, r.tempo_ms AS tempo_ms, r.alcancado_em AS alcancado_em, u.nome AS nome, u.avatar AS avatar FROM recordes r JOIN usuarios u ON u.id = r.usuario_id WHERE r.config_chave = ?1 ORDER BY r.tempo_ms ASC, r.alcancado_em ASC LIMIT 20",
      )
      .bind(chave)
      .all();
    const recordes = (results || []).map((r, i) => ({
      posicao: i + 1,
      usuario: { id: r.usuario_id, nome: r.nome, avatarUrl: avatarUrl(r.usuario_id, r.avatar) },
      tempoMs: r.tempo_ms,
      em: r.alcancado_em,
    }));
    return json({ config: { ...v.config, chave }, recordes });
  });
}

export const onRequestGet = ({ request, env }) => ranking(request, env);
