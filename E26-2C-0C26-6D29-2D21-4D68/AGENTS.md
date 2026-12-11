# Documentação de Engenharia de Agentes e Harness (E26-2C-0C26-6D29-2D21-4D68)

Projeto: Cadernos, notas acadêmicas em Markdown (Exame / Recuperação)
Produção: https://notas-academicas.pages.dev

> **Requisito da Rubrica (25 pontos):** no mínimo **3 agentes diferentes** (1 dedicado a teste e validação), com o harness documentado e as skills na pasta `skills/`.

## 1. Ambiente de Orquestração (Harness Utilizado)

- **Harness:** Claude na interface de chat (claude.ai). [PREENCHER: diga se usou uma conversa por agente ou uma só, e se usou qualquer outra ferramenta de IA.]
- **Modelo base:** Claude (Anthropic). [PREENCHER: versão exata que aparece no seletor de modelos.]
- **Execução local:** PowerShell no Windows, Node.js via Scoop, Wrangler (`npx.cmd wrangler ...`).
- **Coordenação:** cada agente recebe o `SKILL.md` do seu papel como instrução. O contrato entre eles são as rotas JSON em `functions/api/*` e as tabelas em `migrations/`. O estudante executa os comandos, confere os resultados e decide o que entra no repositório.

---

## 2. Agentes Criados e Responsabilidades (Mínimo de 3 Agentes)

### Agente 1: Arquiteto Serverless, Cloudflare D1 e Discord OAuth2
- **Papel:** modelagem D1, login OAuth2, sessão assinada e regras de negócio no servidor.
- **Skills utilizadas:** [`skills/cloudflare-pages-d1/SKILL.md`](./skills/cloudflare-pages-d1/SKILL.md) e [`skills/discord-oauth2/SKILL.md`](./skills/discord-oauth2/SKILL.md)
- **Entradas:** requisitos do projeto, arquivos gerados pelo `iniciar.mjs`, erros do terminal.
- **Saídas:**
  - `migrations/0002_cadernos.sql` (tabelas `cad_users`, `cad_notes`, `cad_note_tags`).
  - `functions/_lib/util.js` (cookie HMAC-SHA256, `validate`, checagem de `Origin`).
  - `functions/api/auth/discord/*`, `auth/logout.js`, `me.js`, `notes/*` e `tags.js`.
- **Decisões de segurança:** `state` anti-CSRF no login; sessão assinada (não forjável); consultas com `bind()`; filtro por `user_id` em toda nota; 404 quando a nota não pertence ao usuário.
- **Evidência:** Reposit�rio https://github.com/Wellington-Bertoldo/Avalia2026-2 (pasta E26-2C-0C26-6D29-2D21-4D68) e deploy em https://notas-academicas.pages.dev.

### Agente 2: Especialista em Interface Web Vanilla (HTML5, CSS3 e DOM)
- **Papel:** interface responsiva, só com HTML5, CSS3 e JavaScript puro.
- **Skill utilizada:** [`skills/vanilla-dom-ui/SKILL.md`](./skills/vanilla-dom-ui/SKILL.md)
- **Entradas:** contrato das rotas do Agente 1.
- **Saídas:**
  - `public/markdown.js`: interpretador por regex (cabeçalhos, listas, negrito, itálico, código em linha e em bloco, links), que escapa o HTML antes de converter.
  - `public/index.html`, `public/style.css` e `public/app.js`: editor e preview lado a lado, pesquisa com debounce de 250 ms, filtro por tag, criação, edição e exclusão.
  - Dados do usuário entram no DOM com `textContent`; a chave fica dentro do `<footer>`.
- **Evidência:** Reposit�rio https://github.com/Wellington-Bertoldo/Avalia2026-2 (pasta E26-2C-0C26-6D29-2D21-4D68) e deploy em https://notas-academicas.pages.dev.

### Agente 3: Agente de Teste, Auditoria de Segurança e Validação (Obrigatório)
- **Papel:** verificação independente, sem alterar o código da aplicação.
- **Skill utilizada:** [`skills/qa-validation/SKILL.md`](./skills/qa-validation/SKILL.md)
- **Entradas:** código do repositório e URL de produção.
- **Saídas:**
  - `tests/app.test.js`: 5 testes automáticos (Markdown, bloqueio de XSS, validação de notas e tags, sessão assinada, adulteração e expiração).
  - `QA-REPORT.md`: resultado dos testes automáticos e roteiro de fumaça em produção.
  - Execução do validador oficial: [PREENCHER: resultado de `node validar-local.mjs E26-2C-0C26-6D29-2D21-4D68`.]
- **Evidência:** [PREENCHER: resultado do roteiro em produção, preenchido no `QA-REPORT.md`.]
