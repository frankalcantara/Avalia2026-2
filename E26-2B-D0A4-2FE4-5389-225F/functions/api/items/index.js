// GET /api/items (lista pública, sem contatos) e POST /api/items (cria item do usuário da sessão).
import { exigirOrigem, json, lerCorpoJson, naoPermitido, tratar } from '../../../src/lib/http.js';
import { exigirSessao, usuarioDaSessao } from '../../../src/lib/sessao.js';
import { validarFiltrosDeItens, validarNovoItem } from '../../../src/lib/validacao.js';
import { criarItem, listarItens } from '../../../src/lib/itens.js';

export const onRequestGet = tratar(async ({ request, env }) => {
  const filtros = validarFiltrosDeItens(new URL(request.url).searchParams);
  const usuario = await usuarioDaSessao(request, env);
  const itens = await listarItens(env, filtros, usuario);
  return json({ ok: true, itens });
});

export const onRequestPost = tratar(async ({ request, env }) => {
  exigirOrigem(request);
  const usuario = await exigirSessao(request, env);
  const dados = validarNovoItem(await lerCorpoJson(request));
  const item = await criarItem(env, usuario, dados);
  return json({ ok: true, item }, 201);
});

export const onRequest = naoPermitido(['GET', 'POST']);
