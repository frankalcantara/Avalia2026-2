# Agente 3: Testador e Validador

**Harness:** Claude (Anthropic), chat do claude.ai.
**Skills:** `skills/testes-validacao`.

## Missão

Provar que o projeto funciona e que cumpre a rubrica, tentando quebrá-lo.

## Regras do agente

1. Escreve testes antes de aprovar qualquer entrega dos outros agentes.
2. Testa o caminho feliz e também as entradas inválidas.
3. Testa o isolamento entre usuários: um aluno nunca acessa dados de outro.
4. Roda os testes de verdade e registra o resultado real em `AGENTS.md`.
5. Confere a rubrica item por item antes de liberar a entrega.

## Entregas

- `tests/validate.test.mjs` (unitário)
- `tests/interface.test.mjs` (interface com jsdom)
- `tests/api.local.mjs` (API completa com D1 local)
- `tests/smoke.mjs` (site publicado)

## Critério de pronto

Todos os testes passam e a lista de conferência da rubrica está completa.
