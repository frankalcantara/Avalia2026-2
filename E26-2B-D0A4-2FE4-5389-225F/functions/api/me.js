// GET /api/me: usuário da sessão (ou null) e limpeza das sessões vencidas dele.
import { json, naoPermitido, tratar } from '../../src/lib/http.js';
import { limparSessoesVencidas, usuarioDaSessao, usuarioPublico } from '../../src/lib/sessao.js';

export const onRequestGet = tratar(async ({ request, env }) => {
  const usuario = await usuarioDaSessao(request, env);
  if (!usuario) return json({ ok: true, usuario: null });
  await limparSessoesVencidas(env, usuario.id);
  return json({ ok: true, usuario: { ...usuarioPublico(usuario), username: usuario.username } });
});

export const onRequest = naoPermitido(['GET']);
