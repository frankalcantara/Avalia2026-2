// POST /api/claims/:id/:acao, com acao = aceitar, recusar, cancelar ou concluir (regras 7 a 9).
import {
  ErroApi,
  exigirJson,
  exigirOrigem,
  idDeRota,
  json,
  naoPermitido,
  tratar,
} from '../../../../src/lib/http.js';
import { exigirSessao } from '../../../../src/lib/sessao.js';
import { ACOES, transicionarReivindicacao } from '../../../../src/lib/reivindicacoes.js';

export const onRequestPost = tratar(async ({ request, env, params }) => {
  const id = idDeRota(params?.id);
  const acao = typeof params?.acao === 'string' ? params.acao : '';
  if (!ACOES.includes(acao)) throw new ErroApi(404, 'NAO_ENCONTRADO', 'Ação não encontrada.');
  exigirOrigem(request);
  const usuario = await exigirSessao(request, env);
  exigirJson(request);
  const reivindicacao = await transicionarReivindicacao(env, usuario, id, acao);
  return json({ ok: true, reivindicacao });
});

export const onRequest = naoPermitido(['POST']);
