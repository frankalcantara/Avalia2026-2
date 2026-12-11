# Documentação de Engenharia de Agentes e Harness (E26-3A-D002-FA8A-4833-07CD)

## 1. Ambiente de Orquestração (Harness Utilizado)

- **Harness Principal:** Visual Studio Code / PowerShell / GitHub + Cloudflare Pages
- **Estratégia de Coordenação:** Execução modular sobre `E26-3A-D002-FA8A-4833-07CD/`, mantendo o esquema SQLite no D1 (`db_e26_3a_d002_fa8a_4833_07cd`), as rotas em `functions/`, a interface em `public/` e a validação via `validar-local.mjs`.

## 2. Agentes Criados e Responsabilidades

### Agente 1: Arquiteto Serverless, Cloudflare D1 e Segurança Discord OAuth2
- **Papel:** Modelagem das tabelas no Cloudflare D1 (`discord_users`, `ttt_matches`, `ttt_moves`, `ttt_rankings`), autenticação Discord OAuth2 (`/api/auth/discord` e `/api/auth/discord/callback`), motor Minimax e validação de turno/regras no servidor (`functions/lib/ttt.js`, `functions/api/matches.js`, `functions/api/matches/[id]/move.js`, `functions/api/ranking.js`).
- **Skill Utilizada:** [`skills/serverless-d1-discord/SKILL.md`](./skills/serverless-d1-discord/SKILL.md)

### Agente 2: Especialista em Interface Web Vanilla (HTML5, CSS3 e DOM)
- **Papel:** Construção da interface responsiva em HTML5, CSS3 e Vanilla JS (`public/index.html`, `public/styles.css`, `public/app.js`) com perfil Discord, criação e retomada de partidas, tabuleiro interativo, ranking e chave `E26-3A-D002-FA8A-4833-07CD` no rodapé.
- **Skill Utilizada:** [`skills/vanilla-dom-ui/SKILL.md`](./skills/vanilla-dom-ui/SKILL.md)

### Agente 3: Agente de Teste, Auditoria de Segurança e Validação
- **Papel:** Verificação de contratos da API, testes de jogada contra Minimax, persistência de partidas em andamento e ranking no D1, checagem de erros HTTP e execução de `validar-local.mjs`.
- **Skill Utilizada:** [`skills/teste-validacao/SKILL.md`](./skills/teste-validacao/SKILL.md)
