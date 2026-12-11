// POST /api/items/:id/claims: abre uma reivindicação (regras 3 a 6 e 12).
import {
  exigirOrigem,
  idDeRota,
  json,
  lerCorpoJson,
  naoPermitido,
  tratar,
} from '../../../../src/lib/http.js';
import { exigirSessao } from '../../../../src/lib/sessao.js';
import { validarNovaReivindicacao } from '../../../../src/lib/validacao.js';
import { abrirReivindicacao } from '../../../../src/lib/reivindicacoes.js';

export const onRequestPost = tratar(async ({ request, env, params }) => {
  const itemId = idDeRota(params?.id);
  exigirOrigem(request);
  const usuario = await exigirSessao(request, env);
  const dados = validarNovaReivindicacao(await lerCorpoJson(request));
  const reivindicacao = await abrirReivindicacao(env, usuario, itemId, dados);
  return json({ ok: true, reivindicacao }, 201);
});

export const onRequest = naoPermitido(['POST']);
