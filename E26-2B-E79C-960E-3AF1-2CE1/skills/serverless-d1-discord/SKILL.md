---
name: serverless-d1-discord
description: Diretrizes e padrões para implementação de Cloudflare Pages Functions com persistência relacional no Cloudflare D1 e autenticação Discord OAuth2.
---

# Skill: Arquitetura Serverless Cloudflare Functions + D1 + Discord OAuth2

## Regras Obrigatórias
1. **Validação na Borda:** Toda regra de negócio, validação de campos e verificação de permissão executa nas Cloudflare Pages Functions (`functions/api/*`). O cliente nunca é fonte da verdade.
2. **Queries Parametrizadas no D1:** Sempre usar `env.DB.prepare("...").bind(...)`. Nunca montar SQL juntando texto do usuário. Nomes de tabela e coluna vêm de listas fixas no código.
3. **Sessão Discord OAuth2:** Importar `user_id`, `username` e `avatar` pelo fluxo OAuth2 (scope `identify`), com `state` aleatório guardado em cookie e conferido no callback (anti-CSRF). A sessão é um cookie `HttpOnly; Secure; SameSite=Lax` assinado com HMAC-SHA256 usando o segredo `SESSION_SECRET`.
4. **Dono sempre vem da sessão:** O `user_id` é lido da sessão assinada. Qualquer `user_id` enviado no corpo da requisição é ignorado.
5. **Rotas que alteram estado:** exigem sessão (401), mesma origem (403), `Content-Type: application/json` (415), corpo de até 100 KB (413) e JSON válido com campos válidos (400).
6. **Gravação atômica:** Substituir o currículo e suas listas numa única `db.batch`, para nunca gravar pela metade.
7. **Segredos:** `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` e `SESSION_SECRET` ficam como Secrets no Cloudflare e nunca entram no repositório.
