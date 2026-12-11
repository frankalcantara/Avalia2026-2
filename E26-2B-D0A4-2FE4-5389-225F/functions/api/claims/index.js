// GET /api/claims: reivindicações feitas e recebidas pelo usuário da sessão (com contatos).
import { json, naoPermitido, tratar } from '../../../src/lib/http.js';
import { exigirSessao } from '../../../src/lib/sessao.js';
import { listarDoUsuario } from '../../../src/lib/reivindicacoes.js';

export const onRequestGet = tratar(async ({ request, env }) => {
  const usuario = await exigirSessao(request, env);
  const { feitas, recebidas } = await listarDoUsuario(env, usuario);
  return json({ ok: true, feitas, recebidas });
});

export const onRequest = naoPermitido(['GET']);
