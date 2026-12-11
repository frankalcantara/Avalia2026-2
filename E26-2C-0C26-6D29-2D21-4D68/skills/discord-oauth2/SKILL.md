---
name: discord-oauth2
description: Fluxo de login OAuth2 do Discord e sessão por cookie assinado. Use ao mexer em autenticação.
---
1. /api/auth/discord gera state aleatório, grava em cookie curto e redireciona para discord.com/oauth2/authorize com scope=identify.
2. /api/auth/discord/callback compara state com o cookie, troca o code em discord.com/api/oauth2/token (redirect_uri idêntico ao cadastrado) e lê /users/@me.
3. Grava id, nome e avatar em users (upsert) e emite cookie session = base64url(payload).HMAC-SHA256, com HttpOnly, Secure e SameSite=Lax.
4. Segredos (DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, SESSION_SECRET) ficam só em env; nunca no repositório.
