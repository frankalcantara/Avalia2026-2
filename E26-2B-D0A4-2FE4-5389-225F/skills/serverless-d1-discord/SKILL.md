---
name: serverless-d1-discord
description: Como escrever as Cloudflare Pages Functions, o esquema D1 e o login Discord OAuth2 da Vitrine de Achados e Perdidos. Use ao criar ou mudar qualquer arquivo em functions/, src/ ou migrations/.
---

# Skill: Pages Functions + D1 + Discord OAuth2

Usada pelo **Agente Arquiteto Serverless**. A fonte da verdade é `docs/CONTRATO.md`; esta skill diz *como*
implementar o contrato.

## Antes de começar

1. Leia `docs/CONTRATO.md` inteiro. Não invente rota, coluna, status ou código de erro que não esteja lá.
   Se o contrato tiver lacuna, registre a dúvida no relatório em vez de decidir sozinho.
2. Confira se já existe helper em `src/lib/` antes de escrever outro.

## Estrutura

- Uma rota por arquivo em `functions/api/` (roteamento por arquivo do Pages: `[id].js` vira parâmetro).
  Exporte `onRequestGet`, `onRequestPost` etc. e um `onRequest` que devolve 405 para o resto.
- Lógica e SQL ficam em `src/lib/*.js` (módulos ES puros, sem dependências npm). As Functions só fazem:
  ler a requisição → chamar `src/lib` → devolver a resposta.
- Tudo é `async` e usa só APIs da plataforma Web (`fetch`, `crypto.subtle`, `crypto.getRandomValues`,
  `URL`, `Response`, `Headers`). Nada de `node:*` no código publicado.

## D1

- Sempre `env.DB.prepare(sql).bind(...valores)`; **nunca** concatene valor em SQL. Nomes de coluna em
  `ORDER BY` ou filtros dinâmicos saem de uma lista fixa no código.
- Mudanças de estado com condição no `WHERE` (`... WHERE id = ? AND status = 'pendente'`) e conferência de
  `meta.changes`; se for 0, outro pedido chegou antes: responda 409.
- Operações que mexem em mais de uma linha vão num único `env.DB.batch([...])` (transação no D1).
- `migrations/0001_init.sql` cria tudo com `CHECK` para os valores fechados e `FOREIGN KEY`. Nunca edite
  uma migração já aplicada em produção; crie `0002_...sql`.

## Sessão e OAuth2

- `state` do OAuth: 32 bytes de `crypto.getRandomValues`, base64url, em cookie HttpOnly de 10 minutos;
  compare com o da query em tempo constante.
- Token de sessão: 32 bytes aleatórios no cookie `ap_session` (HttpOnly, Secure, SameSite=Lax, Path=/);
  no banco só o SHA-256 em hex. Sessão vencida = sem sessão (e é apagada).
- `redirect_uri` é sempre `new URL(request.url).origin + "/api/auth/discord/callback"`.
- O `DISCORD_CLIENT_SECRET` só é lido de `env`; nunca aparece em log, resposta ou arquivo versionado.
- Do Discord guardamos só `id`, `username`, `global_name` e `avatar` (escopo `identify`).

## Erros

- Use os helpers de `src/lib/http.js` (`json`, `erro`). Mensagens em português, sem vazar SQL, stack ou
  segredo. Exceções inesperadas viram 500 `INTERNO` com `console.error` do erro.

## Pronto quando

- Cada regra da seção 3 do contrato está no servidor, com teste correspondente (peça ao Agente de Teste).
- `node --test tests/` passa e nenhuma rota confia em `user_id`, `autor_id` ou `status` vindos do cliente.
