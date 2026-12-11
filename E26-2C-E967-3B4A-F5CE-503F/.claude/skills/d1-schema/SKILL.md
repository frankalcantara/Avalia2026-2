---
name: d1-schema
description: Modelagem de tabelas no Cloudflare D1 (SQLite) com integridade por CHECK e escrita atômica via batch.
---
# D1 Schema
- Valores monetários em inteiros (créditos), nunca float.
- `CHECK (balance >= 0)` e `CHECK (stock >= 0)` fazem o batch inteiro falhar em corrida.
- Escritas relacionadas vão em `env.DB.batch([...])` (transação implícita).
- Snapshot de nome/preço em `order_items` para o recibo histórico não mudar.
- Aplicar: `wrangler d1 execute loja-db --remote --file=schema.sql`.
