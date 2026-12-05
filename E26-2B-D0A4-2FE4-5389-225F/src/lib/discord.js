// URLs e chamadas do OAuth2 do Discord (escopo identify). O segredo só é lido de env.

export const URL_AUTORIZACAO = 'https://discord.com/api/oauth2/authorize';
export const URL_TOKEN = 'https://discord.com/api/oauth2/token';
export const URL_PERFIL = 'https://discord.com/api/users/@me';

/** redirect_uri é sempre a origem da requisição + o caminho do callback. */
export function uriDeRedirecionamento(request) {
  return `${new URL(request.url).origin}/api/auth/discord/callback`;
}

export function urlDeAutorizacao({ clientId, redirectUri, state }) {
  const url = new URL(URL_AUTORIZACAO);
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', 'identify');
  url.searchParams.set('state', state);
  return url.href;
}

/** Troca o code pelo access_token. Lança erro se o Discord recusar. */
export async function trocarCodigo(env, code, redirectUri) {
  const resposta = await fetch(URL_TOKEN, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      client_id: env.DISCORD_CLIENT_ID,
      client_secret: env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!resposta.ok) throw new Error(`Discord recusou o código (HTTP ${resposta.status}).`);
  const dados = await resposta.json();
  if (!dados || typeof dados.access_token !== 'string' || !dados.access_token) {
    throw new Error('Resposta do Discord sem access_token.');
  }
  return dados.access_token;
}

/** Lê o perfil do usuário e devolve só { id, username, global_name, avatar }. */
export async function buscarPerfil(accessToken) {
  const resposta = await fetch(URL_PERFIL, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json' },
  });
  if (!resposta.ok) throw new Error(`Discord recusou a leitura do perfil (HTTP ${resposta.status}).`);
  const perfil = await resposta.json();
  if (
    !perfil ||
    typeof perfil.id !== 'string' ||
    !/^[0-9]{1,25}$/.test(perfil.id) ||
    typeof perfil.username !== 'string' ||
    !perfil.username
  ) {
    throw new Error('Perfil do Discord inválido.');
  }
  return {
    id: perfil.id,
    username: perfil.username,
    global_name: typeof perfil.global_name === 'string' && perfil.global_name ? perfil.global_name : null,
    avatar: typeof perfil.avatar === 'string' && perfil.avatar ? perfil.avatar : null,
  };
}
