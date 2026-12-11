---
name: cloudflare-pages-d1
description: Convenções para Cloudflare Pages Functions e D1 neste projeto. Use ao criar rotas de API ou alterar o schema.
---
- Rotas são arquivos em functions/api/: onRequestGet/Post/Put/Delete; parâmetro dinâmico em [id].js (ctx.params.id).
- O banco chega em ctx.env.DB (binding DB no wrangler.toml). Use sempre prepare(...).bind(...), nunca concatene valores no SQL.
- Várias escritas relacionadas vão em DB.batch([...]).
- Toda consulta de nota filtra por user_id da sessão; atualização e exclusão conferem r.meta.changes e respondem 404 se for 0.
- Validação fica em functions/_lib/util.js (validate) e roda no servidor em toda escrita.
- Mudanças de schema entram em migrations/ com IF NOT EXISTS.
