// GET /api/auth/discord/callback: confere o state, troca o code, salva o usuário e cria a sessão.
import { naoPermitido, redirecionar } from '../../../../src/lib/http.js';
import {
  COOKIE_STATE,
  compararConstante,
  cookieStateApagado,
  criarSessao,
  lerCookie,
  salvarUsuario,
} from '../../../../src/lib/sessao.js';
import { buscarPerfil, trocarCodigo, uriDeRedirecionamento } from '../../../../src/lib/discord.js';

export async function onRequestGet({ request, env }) {
  const apagarState = { 'Set-Cookie': cookieStateApagado() };
  try {
    const url = new URL(request.url);
    if (url.searchParams.has('error')) return redirecionar('/?erro=cancelado', apagarState);

    if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET) {
      return redirecionar('/?erro=config', apagarState);
    }

    const state = url.searchParams.get('state');
    const doCookie = lerCookie(request, COOKIE_STATE);
    const code = url.searchParams.get('code');
    if (!state || !doCookie || !compararConstante(state, doCookie) || !code) {
      return redirecionar('/?erro=login', apagarState);
    }

    const accessToken = await trocarCodigo(env, code, uriDeRedirecionamento(request));
    const perfil = await buscarPerfil(accessToken);
    await salvarUsuario(env, perfil);
    const { cookie } = await criarSessao(env, perfil.id);
    return redirecionar('/', { 'Set-Cookie': [cookie, cookieStateApagado()] });
  } catch (e) {
    // Só a mensagem, sem detalhes do Discord, para não vazar código ou token no log.
    console.error('Falha no login com o Discord:', e instanceof Error ? e.message : 'erro desconhecido');
    return redirecionar('/?erro=login', apagarState);
  }
}

export const onRequest = naoPermitido(['GET']);
