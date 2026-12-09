# Documentação de Engenharia de Agentes e Harness (E26-2A-B7E7-BC20-7E3A-8B41)

> **Requisito da Rubrica (25 pontos):** Uso obrigatório de no mínimo **3 agentes diferentes** (sendo obrigatoriamente **1 agente dedicado a teste e validação**), documentando em qual *harness* operaram e relacionando as *skills* na pasta `skills/`.

## 1. Ambiente de Orquestração (Harness Utilizado)

- **Harness Principal:** GitHub Copilot Workspace no VS Code
- **Modelo(s) Base:** MAI Code 2 Flash
- **Estratégia de Coordenação:** Trabalho modular nesta subpasta; os agentes backend, interface e validação utilizaram contratos JSON compartilhados e o banco D1.

Harness e skills utilizados:
- Harness: GitHub Copilot Workspace no VS Code; modelo registrado: MAI Code 2 Flash.
- Agente backend: `skills/serverless-d1-discord/SKILL.md`.
- Agente de interface: `skills/vanilla-dom-ui/SKILL.md`.
- Agente de teste e validação: `skills/teste-validacao/SKILL.md`.

---

## 2. Agentes Utilizados

### Agente 1: Backend Serverless, D1 e Discord OAuth2
- **Papel:** Implementar migração D1, autenticação Discord, sessão assinada, cadastro e consulta de atividades.
- **Skill Utilizada:** [`skills/serverless-d1-discord/SKILL.md`](./skills/serverless-d1-discord/SKILL.md)
- **Entregas Realizadas:**
  - Migração `migrations/0002_activity_manager.sql` com limites configuráveis e gatilhos no banco.
  - Endpoints `GET/POST /api/activities`, `GET /api/me` e atualização dos endpoints OAuth/status.
  - Regras de negócio no servidor e queries D1 parametrizadas.
  - Sessão assinada HMAC-SHA256 com expiração de 24 horas e cookies seguros.
  - Proteção OAuth2 por `state`.
  - Correção dos cookies para omitir `Secure` somente em HTTP local, preservando `HttpOnly` e `SameSite=Lax`; em HTTPS, `Secure` permanece habilitado.

### Agente 2: Especialista em Interface Web Vanilla (HTML5, CSS3 e DOM)
- **Papel:** Implementar a interface responsiva do Gerenciador de Horas Complementares usando HTML5, CSS3 e JavaScript puro, consumindo os endpoints reais do backend.
- **Skill Utilizada:** [`skills/vanilla-dom-ui/SKILL.md`](./skills/vanilla-dom-ui/SKILL.md)
- **Entregas Realizadas:**
  - Tela de login pelo Discord e visualização do perfil autenticado.
  - Painel com total concluído, horas restantes e quantidade de atividades.
  - Barras de progresso por ensino, pesquisa e extensão usando os limites da API.
  - Formulário de cadastro e listagem das atividades reais obtidas do D1.
  - Estados de carregamento, sucesso e erro para autenticação e cadastro.
  - Botão de sair da conta integrado ao endpoint `POST /api/logout`.
  - Interface responsiva em azul escuro e branco, sem fontes com sombras.
  - Nenhuma alteração em regras de backend além da adição necessária de `/api/logout`.

### Agente 3: Agente de Teste e Validação (Obrigatório)
- **Papel:** Executar validações automatizadas locais e registrar evidências do teste manual de produção informado pelo estudante.
- **Skill Utilizada:** [`skills/teste-validacao/SKILL.md`](./skills/teste-validacao/SKILL.md)
- **Entregas Realizadas:**
  - Verificação de sintaxe das Cloudflare Pages Functions e do JavaScript frontend.
  - Aplicação das migrações em SQLite/D1 local.
  - Teste do bloqueio de 60 horas em uma categoria.
  - Teste do bloqueio após atingir 180 horas totais.
  - Execução de `node validar-local.mjs E26-2A-B7E7-BC20-7E3A-8B41`.
  - Validação final: 9 de 9 critérios aprovados, incluindo a URL online oficial.
  - Reprodução local de `/api/auth/discord`, callback com state inválido/cancelamento e `/api/me` sem sessão.
  - Registro em `EVIDENCIAS.md` dos testes manuais em produção realizados pelo estudante em 09/12/2026; os resultados de produção são relatos do estudante, não uma execução independente deste agente.

Arquivos de frontend modificados: `public/index.html`, `public/styles.css` e `public/app.js`. Foi criado `functions/api/logout.js` para suportar o botão de sair da conta.

Correção da investigação OAuth2:
- Confirmada a causa principal no ambiente Wrangler HTTP: os cookies de `state` e sessão eram emitidos com `Secure`, mas o navegador local não deve rejeitar o cookie em HTTP.
- O helper de cookie passou a adicionar `Secure` apenas em URLs HTTPS e manteve `HttpOnly` e `SameSite=Lax` nos dois ambientes.
- Essa correção foi aplicada ao início do OAuth, callback da sessão e logout.
- O callback passou a distinguir ausência do binding D1 e falha de persistência do perfil, redirecionando para códigos `db_unavailable` e `db_persistence_failed`.
- A interface passou a apresentar mensagens específicas para `invalid_state`, falha de troca de token, falha no perfil e falhas de D1.

Resultados reais dos testes:
- `/api/auth/discord` respondeu `302` e gerou cookie `discord_oauth_state` com `HttpOnly` e `SameSite=Lax`.
- Em HTTP local, o cookie deixou de incluir `Secure`, permitindo armazenamento pelo navegador durante o teste local.
- `/api/me` sem cookie respondeu corretamente `401 Unauthorized`.
- Callback com `state` incorreto respondeu `302` para `/?auth_error=invalid_state`.
- Callback com cancelamento Discord respondeu `302` para `/?auth_error=access_denied`.
- Sessão sintética assinada foi criada e validada com HMAC-SHA256; o parser retornou o usuário esperado.
- A consulta local do D1 confirmou as tabelas `discord_users`, `activities`, `project_config`, `project_records` e `d1_migrations`.
- As credenciais reais de `.dev.vars` não foram exibidas, registradas ou modificadas neste teste.

Teste de produção informado pelo estudante em 09/12/2026:
- Deploy confirmado em `https://projeto-e26-2a-b7e7-bc20-7e3a-8b41.pages.dev/`.
- D1 remoto criado e duas migrações aplicadas; deploy Pages e Functions concluído; secrets de produção configurados e renovados.
- Login Discord confirmado com nome, ID e avatar.
- Três atividades confirmadas: Ensino 40 h, Pesquisa 30 h e Extensão 20 h; painel exibiu 90 h concluídas, 90 h restantes e três atividades.
- Cadastro adicional de 30 h em Ensino foi bloqueado; as três atividades persistiram após atualizar a página.
- Detalhamento e origem dessas evidências em `EVIDENCIAS.md`.

Segurança local de credenciais:
- `.dev.vars` existe no workspace local e está ignorado por `.gitignore`; seu conteúdo não foi lido nem incluído na documentação.

Nenhum commit, push ou deploy foi realizado nesta etapa.
