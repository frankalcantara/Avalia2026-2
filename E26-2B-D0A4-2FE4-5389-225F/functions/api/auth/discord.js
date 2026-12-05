// GET /api/auth/discord: inicia o OAuth2 do Discord (state em cookie HttpOnly de 10 minutos).
import { naoPermitido, redirecionar } from '../../../src/lib/http.js';
import { gerarTokenAleatorio, cookieState } from '../../../src/lib/sessao.js';
import { uriDeRedirecionamento, urlDeAutorizacao } from '../../../src/lib/discord.js';

export async function onRequestGet({ request, env }) {
  if (!env.DISCORD_CLIENT_ID) return redirecionar('/?erro=config');
  const state = gerarTokenAleatorio();
  const destino = urlDeAutorizacao({
    clientId: env.DISCORD_CLIENT_ID,
    redirectUri: uriDeRedirecionamento(request),
    state,
  });
  return redirecionar(destino, { 'Set-Cookie': cookieState(state) });
}

export const onRequest = naoPermitido(['GET']);
