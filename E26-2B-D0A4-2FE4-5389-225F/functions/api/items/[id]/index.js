// GET /api/items/:id: detalhe público do item; a lista de reivindicações só vem para o autor.
import { idDeRota, json, naoPermitido, tratar } from '../../../../src/lib/http.js';
import { usuarioDaSessao } from '../../../../src/lib/sessao.js';
import { buscarItem, erroItemNaoEncontrado } from '../../../../src/lib/itens.js';
import {
  minhaReivindicacaoNoItem,
  reivindicacoesDoItem,
} from '../../../../src/lib/reivindicacoes.js';

export const onRequestGet = tratar(async ({ request, env, params }) => {
  const id = idDeRota(params?.id);
  const item = await buscarItem(env, id);
  if (!item) throw erroItemNaoEncontrado();
  const usuario = await usuarioDaSessao(request, env);
  let minha = null;
  let reivindicacoes = [];
  if (usuario) {
    minha = await minhaReivindicacaoNoItem(env, usuario, id);
    if (item.autor.id === usuario.id) reivindicacoes = await reivindicacoesDoItem(env, id);
  }
  return json({ ok: true, item, minha_reivindicacao: minha, reivindicacoes });
});

export const onRequest = naoPermitido(['GET']);
