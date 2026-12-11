# Engenharia de Agentes e Harness — Batalha Naval Tático (`E26-2A-CC4A-8F84-61DB-8F8B`)

> **Requisito da rubrica (25 pontos):** mínimo de **3 agentes diferentes**, sendo **1 obrigatoriamente de teste e validação**, com documentação do *harness* e dos *skills* utilizados.
>
> Este documento registra agentes que **existem, foram executados e produziram artefatos verificáveis** no OpenCode — não personas descritas. Cada sessão citada é uma sessão real do harness.

---

## 1. Harness utilizado

| Item | Valor |
| --- | --- |
| **Harness** | **OpenCode V2** (aplicativo desktop, modo Code/Agent) |
| **Workspace** | `V:\dev\Avalia2026-2\E26-2A-CC4A-8F84-61DB-8F8B` |
| **Modelo base** | `opencode-go/deepseek-v4.1-flash` (subagentes herdam o modelo da sessão pai) |
| **Definição dos agentes** | `.opencode/agents/*.md` (frontmatter V2 + system prompt no corpo) |
| **Definição dos skills** | `.opencode/skills/<id>/SKILL.md` (descobertos automaticamente pelo OpenCode) |
| **Espelho exigido pela rubrica** | `skills/<id>/SKILL.md` (cópia byte a byte dos skills operacionais) |
| **Acionamento dos agentes** | ferramenta `subagent`: cada agente roda em **sessão filha própria**, com contexto novo, em background, e devolve relatório ao agente principal |
| **Acionamento dos skills** | ferramenta `skill`, pelo ID exato (ex.: `serverless-d1-discord`) |
| **Ferramentas do agente principal** | shell, leitura/escrita de arquivos, MCP **Browse** (Chrome real) para validação visual |

O OpenCode recarrega configuração sem reiniciar. Os três agentes e os três skills foram reconhecidos e usados em tempo de execução.

---

## 2. Os três agentes reais

| ID | Arquivo | Modo | Permissões efetivas | Skill | Papel |
| --- | --- | --- | --- | --- | --- |
| `architect` | `.opencode/agents/architect.md` | `subagent` | read/glob/grep/edit/shell/webfetch: **allow** | `serverless-d1-discord` | Backend: D1, Pages Functions, OAuth2, regras de negócio no servidor |
| `frontend-developer` | `.opencode/agents/frontend-developer.md` | `subagent` | read/glob/grep/edit/shell/webfetch: **allow** | `vanilla-dom-ui` | Interface HTML5/CSS3/JS vanilla, DOM, malhas, acessibilidade |
| `tester` | `.opencode/agents/tester.md` | `subagent` | read/glob/grep/skill/shell/webfetch: **allow**; **`edit: deny`**; shell bloqueia `git add/commit/push/checkout/reset` e `npm/npx/pnpm/yarn/bun/wrangler` | `teste-validacao` | Auditoria, testes, segurança, validação — **nunca edita código** |

### Agente 1 — `architect` (Backend serverless / D1 / OAuth2)

- **Escopo:** schema D1 (`migrations/0002_game.sql`), bibliotecas compartilhadas (`lib/http.js`, `lib/session.js`, `lib/game-rules.js`, `lib/shot-batch.js`, `lib/fleet-batch.js`), as 14 rotas em `functions/`, OAuth2 do Discord e a máquina de estados da partida.
- **Regras no system prompt:** servidor é a única fonte de verdade; queries sempre parametrizadas; identidade só da sessão; nunca enviar a frota do oponente; não fazer deploy/commit.
- **Sessões reais:** `ses_db3b55d56ffeutDk8au6eLLEgi` (análise do scaffold, 06/12) · `ses_db39cab34ffeoKjUleThyirWYC` (implementação do backend, 09/12) · `ses_da2506501ffeF4hiaOBte1s6dy` (correções pós-auditoria: expurgo de retenção, 09/12).

### Agente 2 — `frontend-developer` (Interface vanilla)

- **Escopo:** `public/index.html`, `public/styles.css`, `public/app.js` — 7 telas em `<template>`, roteamento por hash, malhas 10×10, posicionamento H/V, combate, resultado, acessibilidade e responsividade.
- **Regras no system prompt:** zero frameworks e zero CDN; DOM nativo com `textContent`; proibido `innerHTML` com dado não confiável; sem sombra em texto; chave no rodapé; o cliente nunca decide o jogo.
- **Sessões reais:** `ses_db3b55d55ffeVqow1pZ4xrCxDP` (análise do scaffold, 06/12) · `ses_da2b0b35dffeMseEUcJwfu90E3` (implementação completa da SPA, 09/12) · `ses_da25064ffffeJW7TWg553D1u7j` (correção de semântica do cabeçalho, 09/12).

### Agente 3 — `tester` (Teste, auditoria e validação)

- **Escopo:** requisitos eliminatórios, validações de backend, segurança, integridade do D1, matriz de testes e aderência à rubrica.
- **Restrição real e comprovável:** `edit: deny` no frontmatter. Durante toda a auditoria ele **não alterou nenhum arquivo** — apenas leu, executou `node --test`, `validar-local.mjs`, `curl` e `Select-String`.
- **Sessões reais:** `ses_db3b55d52ffethuZdUU0DHKYpp` (auditoria do scaffold, 06/12) · `ses_db3852f5cffebjSKZCCMUmrl0U` (auditoria do backend, 09/12) · `ses_da257c28bffeE59qrsFs90s8vM` (auditoria completa da UI + backend, 09/12) · `ses_da24c186fffe9evDRcY0OMjDTz` (revalidação das correções, 09/12 — veredito: APTO COM RESSALVAS para deploy).
- **Registro honesto:** uma execução anterior (`ses_da294cb13ffeUVeR3fToCj25Ui`) foi interrompida pelo próprio ambiente com `Free usage limit reached`, sem entregar relatório. Ela **não** é contada como evidência; a auditoria válida é a de `ses_da257c28bffeE59qrsFs90s8vM`.

---

## 3. Skills operacionais

| ID | Arquivo operacional | Espelho na rubrica | Usado por |
| --- | --- | --- | --- |
| `serverless-d1-discord` | `.opencode/skills/serverless-d1-discord/SKILL.md` | `skills/serverless-d1-discord/SKILL.md` | `architect` |
| `vanilla-dom-ui` | `.opencode/skills/vanilla-dom-ui/SKILL.md` | `skills/vanilla-dom-ui/SKILL.md` | `frontend-developer` |
| `teste-validacao` | `.opencode/skills/teste-validacao/SKILL.md` | `skills/teste-validacao/SKILL.md` | `tester` |

- Os três pares foram verificados por **SHA-256** e estão **idênticos** entre `.opencode/skills/` e `skills/`.
- Conteúdo:
  - **serverless-d1-discord:** sessão opaca, tabelas reais, máquina de estados, contratos de todas as rotas, validação de frota/tiro e a explicação da corrida do tiro (guarda por `row`/`col`).
  - **vanilla-dom-ui:** estrutura das 7 telas, regras de DOM seguro, malha (estados + glifos), single-flight, polling, `<dialog>` e contraste AA.
  - **teste-validacao:** eliminatórios, matriz de testes, segurança, rubrica e comandos de verificação.

---

## 4. Como os agentes foram efetivamente usados

### Fase 1 — 06/12/2026 · análise do scaffold

O projeto só tinha OAuth2 básico e healthcheck. Os três agentes rodaram **em paralelo**, somente leitura, cada um produzindo um relatório independente:

| Agente | Entrega |
| --- | --- |
| `architect` | Diagnóstico (~20% do backend), lista de bloqueadores (sessão forjável, `body.userId`, OAuth sem `state`, DDL em runtime) e proposta de schema/máquina de estados/contratos |
| `frontend-developer` | Diagnóstico (painel de diagnóstico, sessão fictícia, `innerHTML`) e proposta de fluxo de telas, malha, acessibilidade e responsividade |
| `tester` | Veredito **NÃO APTO** para entrega naquele momento (~31/100), matriz de 46 cenários e prioridades |

### Fase 2 — 09/12/2026 · implementação

1. `architect` implementou o backend completo (migrations, libs, 14 rotas) e o contrato em `docs/api-contract.md`.
2. O agente principal implementou a rota `GET /api/games/open` no padrão do backend, com 7 testes.
3. `frontend-developer` implementou a SPA completa contra o contrato congelado.
4. `tester` auditou o conjunto (código + HTTP real + testes) e produziu relatório com achados por severidade.

### Fase 3 — 09–10/12/2026 · correção com separação de papéis

Os defeitos encontrados foram devolvidos **aos agentes de implementação**, nunca ao auditor:

| Achado | Responsável pela correção | Resultado |
| --- | --- | --- |
| M1 — `rate_limits`/`sessions`/`oauth_states` sem expurgo | `architect` | `sweepRateLimits()`, `sweepDeadSessions()`, expurgo de states; +6 testes (`tests/retention.test.mjs`) |
| M2 — bucket OAuth global | `architect` | Comentário documentando o fallback intencional (sem mudança de lógica) |
| M3 — cabeçalho somava partidas abertas em "J" | `frontend-developer` | "J" = finalizadas (`wins + losses`); total em `title`/`aria-label` |
| Contraste AA das células (achado do agente principal) | agente principal | Glifos de "água" e "não atacada" passaram a ≥ 4.5:1 |
| M4 / B1–B4 | decisão documentada | Mantidos por serem contrato/escopo (ver §7) |

Depois disso, `tester` foi acionado novamente para **revalidar** as correções — mantendo a separação: quem corrige não é quem aprova.

---

## 5. Estado atual verificado (09/12/2026, horário de Brasília)

| Verificação | Resultado |
| --- | --- |
| `node --test tests/` | **91 testes, 91 pass, 0 fail** (unit, schema, sessão, API, hardening, retenção) |
| `node --check public/app.js` | OK |
| `node validar-local.mjs E26-2A-CC4A-8F84-61DB-8F8B` | **8/9** — pendente apenas o deploy online |
| `wrangler pages functions build` | **Compiled Worker successfully** (14 rotas) |
| Greps de segurança em `public/` | **0** ocorrências de `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval(`, `new Function`, handler inline, `text-shadow`, `drop-shadow` |
| E2E no Chrome real (MCP Browse) | Login, lobby, criar/entrar por código, espera, posicionamento H/V (mouse e teclado), prévia válida/inválida, combate (água/acerto/afundado), histórico, turnos, vitória, derrota, cancelamento, classificação, logout, F5 no meio do combate |
| Console/rede do navegador | **0 erros de console**, **143 requisições sem falha** |
| Responsividade | 360×640, 768×1024, 1280×800 sem scroll horizontal; células ≥ 30 px |
| XSS com username hostil | Renderizado como texto; `window.__XSS__` nulo |
| Contraste WCAG | Todos os pares de texto ≥ 4.5:1 (pior caso 4.63:1 nos glifos) |
| Auditoria HTTP real do `tester` | 269 requisições; apenas 1 `503` esperado (`/api/auth/discord` sem credenciais); **nenhum 500** |
| Isolamento | `git status` na raiz mostra apenas `?? E26-2A-CC4A-8F84-61DB-8F8B/` |

### 5.1 Resultado da revalidação independente

O `tester` reexecutou a bateria sobre o código já corrigido (sessão `ses_da24c186fffe9evDRcY0OMjDTz`):

- `node --test tests/` → **91/91** (inclui os 7 testes de retenção);
- `node validar-local.mjs` → **8/9** (só deploy pendente);
- **rate limit ao vivo:** 11 `POST /api/games` → 10×`201` e 1×`429`, com o contador do D1 intacto (o expurgo não zerou a janela corrente);
- **expurgo observado no D1 local:** buckets com mais de 24 h sumiram, nenhuma janela corrente foi atingida;
- **fluxo HTTP completo** (criar → entrar → frota → tiro → turno errado → tiro repetido → IDOR 404 → CSRF 403) **sem nenhum 500**;
- confirmou **M1, M3 e o contraste AA** como corrigidos.

**Veredito:** **APTO COM RESSALVAS para deploy**; **NÃO APTO como entrega final** enquanto **Deploy** e **PR** não existirem.

Achados novos da revalidação, já tratados: (a) o comentário do `/api/scoreboard` dizia "só username/avatar" mas devolve `user_id` — comentário corrigido e decisão documentada (o `user_id` é o snowflake público previsto no contrato); (b) o expurgo de `rate_limits` era global mas usava a retenção do bucket que o disparava — passou a usar corte absoluto de 24 h, com teste dedicado (`tests/retention.test.mjs` nº 5).

---

## 6. Governança e limites respeitados

- Escritas restritas a `E26-2A-CC4A-8F84-61DB-8F8B/`.
- Projeto antigo `P26-2A-63CE-527A-2990-8D25` intocado; nenhum arquivo da raiz alterado.
- **Nenhum** commit, push, PR, deploy, `wrangler login`, D1 remoto ou app Discord criado.
- Nenhum segredo exposto: `.dev.vars` é ignorado pelo Git; só existe `.dev.vars.example` sem valores.
- `tester` sem permissão de edição; nenhum agente de auditoria virou implementador.
- Sessões de teste do D1 **local** usam tokens sintéticos (`"P"×43` etc.) apenas para E2E; não existem em produção nem na aplicação.

---

## 7. Pendências e o que depende de ação humana

| Item | Situação | Depende de |
| --- | --- | --- |
| Deploy Cloudflare Pages | ❌ não feito | login `wrangler` + criar projeto + publicar |
| D1 remoto | ❌ não criado | `wrangler d1 create` → colar `database_id` em `wrangler.jsonc` |
| App Discord (Client ID/Secret + redirect) | ❌ não criado | Discord Developer Portal |
| PR no repositório oficial | ❌ não aberto | autorização explícita + commit/push |
| M4 (sair de partida em `placing` sem perder) | ⚠️ não implementado | decisão de produto; hoje desistir dá vitória ao oponente |
| B1 `project_records` (tabela não usada) | ⚠️ mantida | vem da migração `0001`; não deve ser alterada |
| B4 `Cache-Control` do HTML estático | ⚠️ aceito | HTML não tem segredo; API já usa `no-store` |

Conforme a rubrica, **Deploy** e **PR** são eliminatórios: enquanto não existirem, o projeto **não deve ser declarado entregue**, por melhor que esteja o código.

---

## 8. Situação do critério de agentes (25 pontos)

- **3 agentes reais**, cada um com arquivo, permissões, skill e sessões comprovadas. ✅
- **1 agente dedicado a testes e validação**, com `edit: deny` e evidência de que não editou. ✅
- **Harness documentado** (OpenCode V2, modelo, modo de execução, ferramenta `subagent`). ✅
- **Skills operacionais** versionados, coerentes com o código e espelhados com SHA-256 idêntico. ✅
- **Separação implementação × auditoria** praticada e registrada (achado → agente de implementação → revalidação pelo auditor). ✅
- **Uso real comprovado** por relatórios, contagens de teste e 269 requisições HTTP auditadas. ✅
