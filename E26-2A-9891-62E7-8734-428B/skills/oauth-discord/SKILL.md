---
name: oauth-discord
description: Implementa login com Discord OAuth2 (fluxo de código de autorização) em Cloudflare Pages Functions, com state anti-falsificação e sessão em cookie seguro guardada no D1. Use ao criar autenticação pelo Discord.
---

# Login com Discord OAuth2

## Configuração no Discord

1. Em https://discord.com/developers/applications, crie uma aplicação (**New Application**).
2. Em **OAuth2**, copie o **Client ID** e gere o **Client Secret** (**Reset Secret**).
3. Em **Redirects**, cadastre `https://SEU-SITE.pages.dev/api/auth/callback` e `http://localhost:8788/api/auth/callback`, e salve.
4. O escopo necessário é `identify`: dá o `id`, o nome de usuário e o avatar.

## Fluxo

1. **Login** (`GET /api/auth/login`): gera um `state` aleatório, guarda em um cookie curto e redireciona para `https://discord.com/oauth2/authorize` com `client_id`, `redirect_uri`, `response_type=code`, `scope=identify` e `state`.
2. **Callback** (`GET /api/auth/callback`): confere se o `state` da URL é igual ao do cookie. Se for diferente, recusa.
3. Troca o `code` por um token em `POST https://discord.com/api/oauth2/token` (corpo `application/x-www-form-urlencoded`, com o mesmo `redirect_uri`).
4. Lê o perfil em `GET https://discord.com/api/users/@me` com `Authorization: Bearer <token>`.
5. Grava ou atualiza o usuário no D1 (`id`, nome e hash do avatar).
6. Cria a sessão: token aleatório de 32 bytes no cookie e só o SHA-256 dele no banco.
7. **Logout**: apaga a sessão do banco e zera o cookie.

## Regras

- O cookie de sessão é `HttpOnly; Secure; SameSite=Lax; Path=/`.
- O `client_secret` fica só em variável secreta do servidor, nunca no código nem no repositório.
- O `redirect_uri` precisa ser idêntico nos três lugares: Discord, pedido de login e troca do código.
- A URL do avatar é `https://cdn.discordapp.com/avatars/<id>/<hash>.png`. Sem avatar, usa um dos avatares padrão do Discord.
