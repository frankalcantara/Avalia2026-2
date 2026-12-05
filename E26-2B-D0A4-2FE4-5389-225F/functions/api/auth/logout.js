// POST /api/auth/logout: apaga a sessão do banco e o cookie.
import { exigirOrigem, json, naoPermitido, tratar } from '../../../src/lib/http.js';
import { apagarSessaoAtual, cookieSessaoApagado } from '../../../src/lib/sessao.js';

export const onRequestPost = tratar(async ({ request, env }) => {
  exigirOrigem(request);
  await apagarSessaoAtual(request, env);
  return json({ ok: true }, 200, { 'Set-Cookie': cookieSessaoApagado() });
});

export const onRequest = naoPermitido(['POST']);
