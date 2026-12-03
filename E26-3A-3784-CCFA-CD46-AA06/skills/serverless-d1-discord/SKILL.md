---
name: serverless-d1-discord
description: Padrões para Cloudflare Pages Functions com persistência no Cloudflare D1 e login Discord OAuth2 (sessão por cookie HttpOnly, regras de negócio no servidor).
---

# Skill: Serverless Cloudflare Functions + D1 + Discord OAuth2

Use esta skill ao escrever qualquer arquivo em `functions/` ou `src/` (exceto `src/minesweeper.js`, que é o núcleo puro do jogo).

## Regras obrigatórias

1. **Servidor é a fonte da verdade.** Matriz de minas, cálculo de vizinhança, vitória/derrota e tempo final são decididos nas Functions. O cliente nunca envia resultado, apenas intenção (`linha`, `coluna`).
2. **D1 sempre parametrizado:** `env.DB.prepare("... ?1 ...").bind(valor)`. Nunca concatenar entrada do usuário em SQL.
3. **Rotas por arquivo** (Pages Functions): `functions/api/game/reveal.js` exporta `onRequestPost`, `onRequestGet`, etc. Contrato exato em `docs/API.md`.
4. **OAuth2 Discord (authorization code):**
   - `GET /api/auth/discord` → `state` aleatório em cookie HttpOnly + `302` ao Discord (`scope=identify`).
   - `GET /api/auth/discord/callback` → conferir `state`, trocar `code` por token (`POST` form-urlencoded), ler `/users/@me`, upsert do usuário.
   - Segredos só em variáveis de ambiente (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`), nunca no repositório.
5. **Sessão:** token aleatório (`crypto.getRandomValues`, 32 bytes, hex) no cookie `sid` (`HttpOnly; SameSite=Lax; Path=/; Secure` em HTTPS). No D1 guarda-se somente o SHA-256 do token.
6. **Anti-CSRF:** rotas `POST` conferem `Origin === new URL(request.url).origin`.
7. **Concorrência:** atualizar jogada com `UPDATE ... WHERE id = ? AND versao = ?` e checar `meta.changes`; se for 0, responder `409 CONFLITO`.
8. **Erros** sempre `{erro, codigo}` com o status HTTP correto (400, 401, 404, 409, 500). Nunca vazar stack trace.
9. **Nada de estado global** entre requisições: Workers são efêmeros.
10. Exportar a lógica testável (funções que recebem `env`/`request`) para permitir testes com um D1 simulado.
