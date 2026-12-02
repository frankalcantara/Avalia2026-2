# Documentação de Engenharia de Agentes e Harness (E26-3A-3784-CCFA-CD46-AA06)

Projeto #6 — Campo Minado com Tabela de Recordes · Estudante: Eduardo Grabowski dos Santos · Turma 3A

## 1. Ambiente de Orquestração (Harness Utilizado)

- **Harness principal:** Claude (Anthropic) em modo agente, sobre o *Claude Agent SDK* (base do Claude Code). A sessão principal atua como orquestradora e dispara subagentes pela ferramenta `Agent`, cada um com contexto próprio, em paralelo quando possível.
- **Modelo base:** Claude Sonnet 5.5 (`claude-sonnet-5-5`), tanto na sessão orquestradora quanto nos três subagentes.
- **Definição dos agentes:** arquivos em [`agents/`](./agents/) (papel, escopo de escrita, ferramentas e skills de cada um). As *skills* ficam em [`skills/`](./skills/).
- **Estratégia de coordenação:**
  1. O orquestrador escreveu primeiro os artefatos compartilhados que servem de contrato: [`src/minesweeper.js`](./src/minesweeper.js) (núcleo do jogo), [`migrations/0001_init.sql`](./migrations/0001_init.sql) (esquema D1) e [`docs/API.md`](./docs/API.md) (contrato JSON das rotas).
  2. Os Agentes 1 e 2 rodaram **em paralelo**, cada um restrito ao seu escopo de escrita (backend × interface), só conversando pelo contrato.
  3. O Agente 3, **independente** (não escreveu código de produção), testou o resultado e registrou o relatório em [`docs/RELATORIO-VALIDACAO.md`](./docs/RELATORIO-VALIDACAO.md).
  4. O orquestrador integrou, corrigiu o que o relatório apontou e redigiu `README.md`, `LICENSE` e este documento.

## 2. Agentes Criados e Responsabilidades

### Agente 1: Arquiteto Serverless (Cloudflare Functions, D1 e Discord OAuth2)
- **Definição:** [`agents/agente-1-arquiteto-serverless.md`](./agents/agente-1-arquiteto-serverless.md)
- **Skills utilizadas:** [`skills/serverless-d1-discord/SKILL.md`](./skills/serverless-d1-discord/SKILL.md) e [`skills/campo-minado-regras/SKILL.md`](./skills/campo-minado-regras/SKILL.md)
- **Escopo de escrita:** `functions/**`, `src/http.js`, `src/auth.js`, `src/jogos.js`
- **Entregas:**
  - Rotas `/api/auth/discord`, `/api/auth/discord/callback`, `/api/auth/logout`, `/api/me`, `/api/game/{new,current,reveal,flag}` e `/api/leaderboard`.
  - Sessão por cookie `HttpOnly` com apenas o SHA-256 do token no D1; `state` OAuth; checagem de `Origin` em middleware.
  - Regras de negócio no servidor: sorteio das minas na primeira jogada, cascata de áreas vazias, vitória/derrota, tempo medido pelo servidor, recordes e trava otimista contra jogadas concorrentes.

### Agente 2: Especialista em Interface Web Vanilla (HTML5, CSS3 e DOM)
- **Definição:** [`agents/agente-2-especialista-vanilla-ui.md`](./agents/agente-2-especialista-vanilla-ui.md)
- **Skills utilizadas:** [`skills/vanilla-dom-ui/SKILL.md`](./skills/vanilla-dom-ui/SKILL.md) e [`skills/campo-minado-regras/SKILL.md`](./skills/campo-minado-regras/SKILL.md)
- **Escopo de escrita:** `public/**`
- **Entregas:**
  - Interface responsiva e acessível em HTML5/CSS3/JavaScript puro, sem frameworks e sem scripts/estilos inline (CSP estrita em `public/_headers`).
  - Clique esquerdo (revelar), clique direito e toque longo (bandeira), recursão no DOM (`abrirNoDom`) para abrir áreas vazias.
  - Login Discord (avatar e nome), tabuleiro personalizado, cronômetro do servidor, tabela de recordes e rodapé com a Chave Única.

### Agente 3: Agente de Teste, Auditoria de Segurança e Validação (obrigatório)
- **Definição:** [`agents/agente-3-testador-validador.md`](./agents/agente-3-testador-validador.md)
- **Skills utilizadas:** [`skills/teste-validacao/SKILL.md`](./skills/teste-validacao/SKILL.md) e [`skills/campo-minado-regras/SKILL.md`](./skills/campo-minado-regras/SKILL.md)
- **Escopo de escrita:** `tests/**` e `docs/RELATORIO-VALIDACAO.md` (não altera código de produção)
- **Entregas:**
  - Testes automatizados (`node --test tests/`): núcleo do jogo, rotas com D1 simulado sobre `node:sqlite`, tentativas de trapaça e checagens estáticas do front-end.
  - Auditoria contra a rubrica e execução do `validar-local.mjs`, com o relatório em `docs/RELATORIO-VALIDACAO.md`.

## 3. Skills (`skills/`)

| Skill | Usada por | Conteúdo |
|---|---|---|
| `serverless-d1-discord` | Agente 1 | Padrões de Functions, D1 parametrizado, OAuth2 Discord, sessão e CSRF |
| `vanilla-dom-ui` | Agente 2 | Vanilla JS, segurança no DOM, recursão, responsividade e acessibilidade |
| `teste-validacao` | Agente 3 | Protocolo de testes, D1 simulado, anti-trapaça e checklist da rubrica |
| `campo-minado-regras` | Todos | Regras do domínio e decisões de projeto |

## 4. Limites assumidos

Os agentes não tiveram acesso à conta Cloudflare nem ao aplicativo Discord do estudante. O deploy, a criação do banco D1 e o cadastro do OAuth2 foram feitos pelo estudante, conforme o `README.md`. O fluxo OAuth real com o Discord só pode ser verificado após o deploy; os testes o cobrem com `fetch` simulado.
