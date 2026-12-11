# Documentação de Engenharia de Agentes e Harness (E26-2B-E79C-960E-3AF1-2CE1)

## 1. Ambiente de Orquestração (Harness Utilizado)

- **Harness:** Claude, no aplicativo claude.ai (conversa com ferramentas de agente: execução de código em ambiente isolado, leitura de arquivos e geração de arquivos).
- **Modelo base:** Claude Sonnet 5.5, o modelo selecionado no aplicativo durante o desenvolvimento.
- **Editor e terminal:** VS Code e terminal Linux (Debian), onde eu mesmo criei pastas e arquivos, colei, reescrevi e salvei o código, e rodei os comandos.
- **Estratégia de coordenação:** um único assistente (Claude) foi usado em três papéis separados (agentes), cada um com um escopo de arquivos e uma skill em `skills/`. O papel de testes e validação conferiu o trabalho dos outros dois. Toda a entrega ficou dentro da pasta `E26-2B-E79C-960E-3AF1-2CE1/`.

## 2. Agentes e Responsabilidades

### Agente 1: Agente de Backend (Cloudflare Pages Functions, D1 e Discord OAuth2)
- **Papel:** modelagem do banco (`migrations/0002_curriculo.sql`), login Discord com sessão assinada (HMAC-SHA256), validação no servidor e rotas da API (`functions/`).
- **Skill:** [`skills/serverless-d1-discord/SKILL.md`](./skills/serverless-d1-discord/SKILL.md)
- **Entregas:**
  - Tabelas `curriculos`, `experiencias`, `formacoes`, `projetos`, `habilidades` e `links`, com índices e exclusão em cascata.
  - Login com `state` anti-CSRF, cookie de sessão assinado (`HttpOnly`, `Secure`, `SameSite=Lax`) e `SESSION_SECRET` guardado como Secret no Cloudflare.
  - Rotas `/api/me`, `/api/auth/logout`, `/api/status` e `/api/curriculo` (GET público com `?user=`, PUT do dono).
  - Validação no servidor: tipos, tamanhos, URLs só `http` e `https`, limite de corpo, verificação de origem. O dono do currículo vem sempre da sessão, e o `user_id` do corpo da requisição é ignorado.

### Agente 2: Agente de Frontend (HTML5, CSS3 e JavaScript puro)
- **Papel:** interface sem frameworks, que consome a API por `fetch`.
- **Skill:** [`skills/vanilla-dom-ui/SKILL.md`](./skills/vanilla-dom-ui/SKILL.md)
- **Entregas:**
  - Editor com formulários para dados pessoais e listas de experiências, formação, projetos, habilidades e links.
  - Pré-visualização em tempo real com seletor de três temas: Clássico, Moderno (2 colunas) e Minimalista.
  - Rota pública `/?user=<id>` que renderiza o currículo vindo da API, e exportação em PDF pelo `@media print`.
  - O texto do usuário entra na página só com `textContent`, nunca com `innerHTML`, e links só são criados para `http` e `https`.
  - Cabeçalho de perfil do Discord e rodapé estático com a Chave Única `E26-2B-E79C-960E-3AF1-2CE1`.
  - Cabeçalhos de segurança (CSP) em `public/_headers`, sem estilos nem scripts inline.

### Agente 3: Agente de Testes, Auditoria e Validação
- **Papel:** verificar de forma independente o trabalho dos outros dois agentes.
- **Skill:** [`skills/teste-validacao/SKILL.md`](./skills/teste-validacao/SKILL.md)
- **Entregas:**
  - Suíte automatizada `tests/backend.test.mjs` (14 testes, `node --test tests/backend.test.mjs`) com um simulador de D1 em `tests/d1-shim.mjs`. Ela cobre: assinatura, adulteração e expiração da sessão; recusa de cookie sem assinatura; respostas 401, 403, 413, 415, 400 e 405; isolamento entre usuários (um não altera o currículo do outro); substituição das listas; recusa de URLs perigosas, tema e e-mail inválidos; `/api/me` e logout; e o fluxo de login completo (state e callback) com o Discord simulado.
  - Conferência de sintaxe com `node --check` em cada arquivo alterado.
  - Execução de `node validar-local.mjs E26-2B-E79C-960E-3AF1-2CE1` antes do envio.
  - Testes manuais em produção: login com Discord, salvar e recarregar o currículo, troca de tema, link público e exportação em PDF.

## 3. Declaração de uso de IA e autoria

- A **base do código** do backend e do frontend foi **gerada por IA (Claude)**, a partir da especificação do Projeto #39. Declaro isso expressamente.
- Eu, Lucas, **li e estudei cada arquivo** com explicações do assistente e **reescrevi à mão no VS Code** partes do código: nomes de variáveis e de funções (por exemplo `agoraEmSegundos`, `limparTexto`, `lerCampo`, `buscarCurriculo`, `atualizarCurriculo`, `mostrarAviso`, `coletarDados`, `desenharCurriculo`, `codigoState`, `enderecoDiscord`), mensagens de erro e de interface, comentários e a paleta de cores (`#0f172a` e tons associados).
- As etapas de **infraestrutura foram feitas por mim**: fork do repositório, criação do banco D1 e aplicação das migrations, configuração do aplicativo no Discord, criação do projeto no Cloudflare Pages e dos Secrets, commits, push e o Pull Request.
- A IA **não** executou nenhuma ação na minha conta do Cloudflare, do Discord ou do GitHub; eu executei os comandos e conferi os resultados.
- Os arquivos do professor (`.github/`, `iniciar.mjs`, `validar-local.mjs`, `LICENSE` e `README.md` da raiz) **não foram alterados**.