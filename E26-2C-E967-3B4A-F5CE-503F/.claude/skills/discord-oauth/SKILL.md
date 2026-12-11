---
name: discord-oauth
description: Fluxo Discord OAuth2 (authorization code) em Pages Functions com state anti-CSRF e sessão em D1.
---
# Discord OAuth2
1. `/login`: gera `state`, grava em cookie e redireciona para `discord.com/oauth2/authorize` (scope `identify`).
2. `/callback`: confere `state`, troca `code` em `/api/oauth2/token`, lê `/users/@me`.
3. Upsert do usuário: INSERT cria com saldo padrão; ON CONFLICT só atualiza nome/avatar.
4. Sessão: id aleatório de 32 bytes em tabela `sessions`, cookie HttpOnly+Secure+SameSite=Lax.
5. Segredos (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`) apenas em variáveis do Cloudflare.
