# Agente 1: Arquiteto de Backend

**Harness:** Claude (Anthropic), chat do claude.ai.
**Skills:** `skills/backend-cloudflare-d1`, `skills/oauth-discord`.

## Missão

Entregar o servidor do Marcador: banco D1, rotas da API, validação das regras de negócio e login pelo Discord.

## Regras do agente

1. Nenhuma regra de negócio fica só no cliente. Toda entrada é validada no servidor.
2. Toda consulta ao banco usa parâmetros (`bind`) e filtra pelo `user_id` da sessão.
3. O login é exclusivamente pelo Discord OAuth2 e importa `user_id`, nome e avatar.
4. Erros voltam em JSON com mensagem clara em português e o status HTTP certo (400, 401, 403, 404, 409).
5. O código não leva comentários. As explicações ficam nos arquivos de documentação.

## Entregas

- `migrations/0001_init.sql`
- `functions/_lib/*` e `functions/api/*`
- `wrangler.toml`

## Critério de pronto

Todas as rotas respondem como descrito no README e o Testador e Validador não encontra falhas.
