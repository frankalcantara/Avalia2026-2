# Documentação de Engenharia de Agentes e Harness (E26-2B-DFA1-3E73-7168-45BD)

Projeto #36: Sistema de Reserva de Salas de Estudo e Laboratórios (Exame / Recuperação, turma 2B).

## 1. Ambiente de Orquestração (Harness Utilizado)

- **Harness dos Agentes 1 e 2:** Claude, na interface de chat claude.ai (Anthropic).
- **Harness do Agente 3:** Microsoft Copilot, versão integrada ao navegador Microsoft Edge.
- **Modelos base:** Claude Sonnet 5.5 (Agentes 1 e 2); modelo do Microsoft Copilot (Agente 3), versão não informada pela ferramenta.
- **Estratégia de coordenação:** orquestração manual pelo estudante. Cada agente recebeu o enunciado do projeto e o conteúdo do `SKILL.md` correspondente. Os agentes não tiveram acesso direto ao repositório: o estudante aplicou o código gerado, executou os comandos (`git`, `wrangler`), configurou o Discord e o Cloudflare, publicou o deploy e revisou os resultados. A conferência final usa `node validar-local.mjs E26-2B-DFA1-3E73-7168-45BD`.
- **Observação:** são 3 papéis (agentes) executados por 2 ferramentas de IA, com o estudante como orquestrador e revisor.

---

## 2. Agentes Criados e Responsabilidades

### Agente 1: Arquiteto Serverless, Cloudflare D1 e Segurança Discord OAuth2
- **Ferramenta:** Claude (claude.ai).
- **Papel:** esquema relacional no Cloudflare D1, login Discord OAuth2, sessão e regras de negócio validadas no servidor.
- **Skill Utilizada:** [`skills/serverless-d1-discord/SKILL.md`](./skills/serverless-d1-discord/SKILL.md)
- **Entregas Realizadas:**
  - `migrations/0002_reservas.sql`: tabelas `salas` e `reservas`, com `UNIQUE (sala_id, data, hora_inicio)` contra sobreposição.
  - `functions/_shared/session.js`: sessão assinada com HMAC-SHA256 em cookie `HttpOnly`, `Secure` e `SameSite=Lax`.
  - `functions/api/auth/discord/callback.js`: importa `user_id`, nome e avatar do Discord e grava no D1.
  - `functions/api/me.js`, `salas.js` e `reservas.js`: queries parametrizadas (`env.DB.prepare(...).bind(...)`) e as três regras no servidor: sem reserva em horário passado (horário de Brasília), sem sobreposição na mesma sala e no máximo 2 horas ativas por estudante por dia, aplicado de forma atômica no `INSERT`.

### Agente 2: Especialista em Interface Web Vanilla (HTML5, CSS3 e DOM)
- **Ferramenta:** Claude (claude.ai).
- **Papel:** interface responsiva e acessível, exclusivamente com HTML5, CSS3 e JavaScript puro, consumindo as rotas serverless via `fetch`.
- **Skill Utilizada:** [`skills/vanilla-dom-ui/SKILL.md`](./skills/vanilla-dom-ui/SKILL.md)
- **Entregas Realizadas:**
  - `public/index.html`, `public/app.js` e `public/reservas.css` (o `public/styles.css` do esqueleto foi mantido).
  - Grade horária diária por sala com cores para horário livre, reserva própria, reserva de terceiros e horário indisponível; navegação entre dias; contador de horas do dia; rolagem horizontal no celular.
  - Cabeçalho com avatar e nome do Discord e rodapé com a Chave Única `E26-2B-DFA1-3E73-7168-45BD`.
  - Nenhum framework de interface e nenhum `text-shadow`.

### Agente 3: Agente de Teste e Validação (Obrigatório)
- **Ferramenta:** Microsoft Copilot (Edge).
- **Papel:** verificação independente do sistema publicado.
- **Skill Utilizada:** [`skills/teste-validacao/SKILL.md`](./skills/teste-validacao/SKILL.md)
- **Entregas Realizadas:**
  - O Copilot recebeu o conteúdo do skill e gerou um roteiro de testes: disponibilidade da aplicação, chamadas à API sem autenticação, payloads vazios ou inválidos, SQL injection e XSS, integridade e persistência no D1, segurança no front-end, mensagens de erro e isolamento da subpasta.
  - O estudante executou o roteiro contra `https://e26-2b-dfa1-3e73-7168-45bd.pages.dev` e informou aprovação nos itens aplicáveis.
  - Evidências e resultados em [`testes/RESULTADOS.md`](./testes/RESULTADOS.md) e prints em `testes/`.
  - Conformidade de entrega conferida com `validar-local.mjs`.
