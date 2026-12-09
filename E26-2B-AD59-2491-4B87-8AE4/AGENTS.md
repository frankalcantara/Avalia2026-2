# Documentação de Engenharia de Agentes e Harness (E26-2B-AD59-2491-4B87-8AE4)

> Projeto #10: Rastreador de Hábitos (Habit Tracker). Exame individual do aluno Eduardo Alves Teixeira, Turma 2B.

## 1. Ambiente de Orquestração (Harness Utilizado)

- **Harness Principal:** interface de chat do Claude (claude.ai), usada como assistente de programação, com execução e testes feitos por mim no meu computador (Git Bash, Node.js, Wrangler).
- **Modelo Base:** Claude (Anthropic).
- **Estratégia de Coordenação:** o trabalho foi dividido em três papéis, cada um guiado por uma skill versionada em `skills/`. Eu li, entendi, colei, executei e testei cada parte, e decidi o que entrava no projeto.

---

## 2. Agentes e Responsabilidades

### Agente 1: Arquiteto Serverless, Cloudflare D1 e Discord OAuth2
- **Papel:** esquema do banco, autenticação Discord e API REST.
- **Skill:** [`skills/serverless-d1-discord/SKILL.md`](./skills/serverless-d1-discord/SKILL.md)
- **Entregas:**
  - `migrations/0002_habitos.sql`: tabelas `sessions`, `habits` e `completions`.
  - Login com Discord com `state` anti-falsificação e sessão por token aleatório guardado no D1.
  - Endpoints em `functions/api/`: `me`, `habits`, `habits/[id]`, `completions` e `stats`.
  - Cálculo de streak máximo, streak atual e taxa mensal feito no servidor (`stats.js`).

### Agente 2: Interface Web Vanilla (HTML5, CSS3 e DOM)
- **Papel:** grade mensal de hábitos, checkboxes e barras de progresso em CSS.
- **Skill:** [`skills/vanilla-dom-ui/SKILL.md`](./skills/vanilla-dom-ui/SKILL.md)
- **Entregas:** `public/index.html`, `public/styles.css` e `public/app.js` em JavaScript puro, com o DOM montado por `createElement` e `textContent`, sem frameworks, e rodapé com a chave única.

### Agente 3: Teste e Validação
- **Papel:** conferir o funcionamento de ponta a ponta e a conformidade com a rubrica.
- **Skill:** [`skills/teste-validacao/SKILL.md`](./skills/teste-validacao/SKILL.md)
- **Entregas:** os testes abaixo.

## 3. Testes Realizados

Roteiro manual, executado por mim no ambiente local e no site publicado:

- [x] Login com Discord (ambiente local)
- [x] Criar hábitos e marcar dias, com atualização das barras e dos indicadores
- [x] Persistência após recarregar a página
- [ ] Login e uso no site publicado em https://habit-tracker-eduardo.pages.dev
- [ ] Desmarcar um dia do meio e conferir a queda do streak máximo
- [ ] Logout
- [ ] `node validar-local.mjs E26-2B-AD59-2491-4B87-8AE4`

*(Marque `[x]` só no que você realmente testou e apague as linhas que não fizer.)*