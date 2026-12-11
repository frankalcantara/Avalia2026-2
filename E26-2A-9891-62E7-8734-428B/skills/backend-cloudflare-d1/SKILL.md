---
name: backend-cloudflare-d1
description: Cria APIs serverless com Cloudflare Pages Functions e banco D1 (SQLite), com validação no servidor, consultas seguras e isolamento por usuário. Use ao construir rotas, tabelas e regras de negócio na Cloudflare.
---

# Backend com Cloudflare Pages Functions e D1

## Rotas

- Cada arquivo dentro de `functions/` vira uma rota. `functions/api/links/index.js` atende `/api/links` e `functions/api/links/[id].js` atende `/api/links/123`.
- Cada método HTTP é uma função exportada: `onRequestGet`, `onRequestPost`, `onRequestPatch`, `onRequestDelete`.
- Código compartilhado fica em uma pasta com prefixo `_` (por exemplo `functions/_lib`), que não vira rota.
- Um `_middleware.js` em `functions/api/` captura erros e devolve JSON em vez de uma página de erro.

## D1

- O banco chega no código como `env.DB`, ligado pelo `binding = "DB"` no `wrangler.toml`.
- Sempre use `env.DB.prepare(sql).bind(...valores)`. Nunca monte SQL juntando texto do usuário.
- Nomes de colunas em `UPDATE` dinâmico só podem vir de uma lista fixa já validada.
- `.first()` devolve uma linha, `.all()` devolve `{ results }`, `.run()` devolve `meta.changes` e `meta.last_row_id`.
- `env.DB.batch([...])` executa vários comandos juntos, como uma única operação.
- Use `CHECK`, `UNIQUE`, `REFERENCES` e `ON DELETE CASCADE` no `migrations/0001_init.sql` para o banco também proteger os dados.

## Regras de negócio

1. Valide toda entrada no servidor: tipo, tamanho, valores permitidos e formato da URL (só `http` e `https`).
2. Toda consulta filtra pelo `user_id` da sessão. Se `meta.changes` for 0 em um `UPDATE` ou `DELETE`, responda 404.
3. Limite a quantidade de registros por usuário.
4. Responda JSON com status certo: 400 entrada inválida, 401 sem login, 403 origem não permitida, 404 não encontrado, 409 conflito.
5. Em requisições que alteram dados, compare o cabeçalho `Origin` com a origem do site.
