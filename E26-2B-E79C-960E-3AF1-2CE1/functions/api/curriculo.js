/**
 * /api/curriculo
 *   GET ?user=<id>  -> leitura PUBLICA do curriculo (somente leitura).
 *   GET             -> curriculo do usuario logado (ou modelo vazio).
 *   PUT             -> salva o curriculo do usuario logado (id vem SO da sessao assinada).
 */
import { getSession, isSameOrigin, json, secretIsConfigured } from "../_lib/session.js";
import {
  CURRICULO_VAZIO, MAX_BODY_BYTES, lerCurriculo, salvarCurriculo, userIdValido, validarCurriculo,
} from "../_lib/curriculo.js";

export async function onRequest(contexto) {
  const { request, env } = contexto;
  if (!env.DB) return json({ ok: false, error: "Banco de dados indisponivel." }, 503);

  if (request.method === "GET") return buscarCurriculo(request, env);
  if (request.method === "PUT") return atualizarCurriculo(request, env);
  return json({ ok: false, error: "Metodo nao permitido." }, 405, { Allow: "GET, PUT" });
}

async function buscarCurriculo(request, env) {
  const url = new URL(request.url);
  const alvo = url.searchParams.get("user");

  if (alvo !== null) {
    if (!userIdValido(alvo)) return json({ ok: false, error: "Parametro user invalido." }, 400);
    const dados = await lerCurriculo(env.DB, alvo);
    if (!dados || !dados.curriculo) return json({ ok: false, error: "Curriculo nao encontrado." }, 404);
    return json({ ok: true, publico: true, ...dados }, 200, { "Cache-Control": "public, max-age=30" });
  }

  const sessao = await getSession(request, env);
  if (!sessao) return json({ ok: false, error: "Nao autenticado." }, 401);
  const dados = await lerCurriculo(env.DB, sessao.uid);
  if (!dados) {
    return json({
      ok: true, publico: false,
      usuario: { userId: sessao.uid, username: sessao.name, avatar: sessao.avatar },
      curriculo: { ...CURRICULO_VAZIO },
      experiencias: [], formacoes: [], projetos: [], habilidades: [], links: [],
    });
  }
  return json({ ok: true, publico: false, ...dados, curriculo: dados.curriculo || { ...CURRICULO_VAZIO } });
}

async function atualizarCurriculo(request, env) {
  if (!secretIsConfigured(env)) return json({ ok: false, error: "Sessao nao configurada no servidor." }, 503);
  const sessao = await getSession(request, env);
  if (!sessao) return json({ ok: false, error: "Nao autenticado." }, 401);
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origem nao permitida." }, 403);

  const tipo = request.headers.get("Content-Type") || "";
  if (!tipo.toLowerCase().includes("application/json")) {
    return json({ ok: false, error: "Content-Type deve ser application/json." }, 415);
  }

  const texto = await request.text();
  if (new TextEncoder().encode(texto).length > MAX_BODY_BYTES) {
    return json({ ok: false, error: "Corpo grande demais." }, 413);
  }
  let corpo;
  try {
    corpo = JSON.parse(texto);
  } catch {
    return json({ ok: false, error: "JSON invalido." }, 400);
  }

  const validacao = validarCurriculo(corpo);
  if (!validacao.ok) return json({ ok: false, error: "Dados invalidos.", detalhes: validacao.erros }, 400);

  // O dono e SEMPRE o usuario da sessao: qualquer user_id enviado no corpo e ignorado.
  await salvarCurriculo(env.DB, sessao, validacao.dados);
  return json({ ok: true, userId: sessao.uid });
}