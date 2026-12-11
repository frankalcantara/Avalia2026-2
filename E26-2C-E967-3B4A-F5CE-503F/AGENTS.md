# Engenharia de Agentes

**Chave de auditoria:** `E26-2C-E967-3B4A-F5CE-503F`

**Harness:** Claude Code (subagentes em `.claude/agents/*.md`, skills em `.claude/skills/*/SKILL.md`).

| # | Agente | Papel | Skills usados | Arquivos que produz |
|---|---|---|---|---|
| 1 | `arquiteto-backend` | Modela o D1, implementa OAuth2 e as Pages Functions | `d1-schema`, `discord-oauth` | `schema.sql`, `seed.sql`, `functions/`, `lib/` |
| 2 | `dev-frontend` | Constrói catálogo, filtros, carrinho e UI em Vanilla JS | (`frontend-design` do harness) | `public/` |
| 3 | `qa-validador` | **Teste e validação**: smoke tests, abuso do checkout, revisão de segurança | `qa-checkout` | `tests/validate.mjs`, relatório em PR |

## Fluxo
1. `arquiteto-backend` define o contrato da API (README) e o schema.
2. `dev-frontend` consome o contrato sem inventar rotas.
3. `qa-validador` roda `tests/validate.mjs` contra o deploy e tenta quebrar o checkout (quantidade negativa, preço forjado, item inexistente, sem login, saldo insuficiente). Falhas voltam ao agente dono do arquivo.

> Ajuste esta seção com os prompts e sessões reais que você executou; a avaliação considera o uso efetivo dos agentes.
