# Projeto #39: Construtor de Portfólio e Currículo Acadêmico

- **Modalidade:** Projeto de Exame / Recuperação (Valendo 100 pontos · Prazo: 10/12/2026 23:59)
- **Estudante:** Lucas Carneiro Schuindt
- **Turma:** 2B
- **Chave Única:** `E26-2B-E79C-960E-3AF1-2CE1`
- **URL_CLOUDFLARE:** `https://e26-2b-e79c-960e-3af1-2ce1.pages.dev`

---

## Especificação do Projeto

Desenvolva uma aplicação na qual o estudante preenche seus dados profissionais, formação, projetos desenvolvidos, habilidades técnicas e links de repositórios em formulários estruturados. O login via OAuth2 do Discord garante que o aluno possa editar e manter suas informações atualizadas no banco Cloudflare D1 ao longo do curso.

O diferencial do projeto no frontend é um motor de visualização em tempo real com seletor de temas CSS (ex: layout Clássico, Moderno em duas colunas, ou Minimalista). Além de gerar uma rota pública compartilhável (seu-app.pages.dev/?user=id) que renderiza o currículo lendo os dados da API, o sistema deve configurar regras CSS @media print para exportação direta em PDF nativo pelo navegador.

---

## O que foi implementado

- Login com Discord (OAuth2, scope `identify`), com `state` anti-CSRF e sessão em cookie assinado (HMAC-SHA256).
- Editor com formulários para dados pessoais, experiências, formação, projetos, habilidades e links.
- Pré-visualização em tempo real e três temas: Clássico, Moderno (2 colunas) e Minimalista.
- Rota pública `/?user=<id do Discord>` que renderiza o currículo lendo a API, sem login.
- Exportação em PDF pelo navegador, com `@media print`.
- Banco Cloudflare D1 (migrations `0001` e `0002`) e validação de todos os dados no servidor.

## Rotas da API

| Rota | Método | Função |
|---|---|---|
| `/api/me` | GET | Diz quem está logado |
| `/api/auth/discord` | GET | Inicia o login com o Discord |
| `/api/auth/discord/callback` | GET | Conclui o login e cria a sessão |
| `/api/auth/logout` | POST | Encerra a sessão |
| `/api/curriculo` | GET | Currículo do usuário logado |
| `/api/curriculo?user=<id>` | GET | Currículo público de um usuário |
| `/api/curriculo` | PUT | Salva o currículo do usuário logado |
| `/api/status` | GET | Diagnóstico (D1 e segredos configurados) |

## Testes

Dentro desta pasta: `node --test tests/backend.test.mjs` (14 testes do backend com um D1 simulado). Na raiz do repositório: `node validar-local.mjs E26-2B-E79C-960E-3AF1-2CE1`.

---

## Como Publicar esta Subpasta no Cloudflare Pages + D1 + Discord OAuth2

1. No painel da Cloudflare (**Workers & Pages** → **Create** → **Pages** → **Connect to Git**), selecione o seu fork do repositório `Avalia2026-2`.
2. Configure os parâmetros de build apontando para esta subpasta:
   - **Root directory (Diretório raiz):** `E26-2B-E79C-960E-3AF1-2CE1`
   - **Build command:** *(deixe em branco — HTML/CSS/JS puro)*
   - **Build output directory:** `public`
3. Crie o banco de dados D1 e aplique as migrations (no terminal Linux):
   ```bash
   cd E26-2B-E79C-960E-3AF1-2CE1
   npx wrangler d1 create db-e26-2b-e79c-960e-3af1-2ce1
   # Copie o database_id gerado para o arquivo wrangler.jsonc e execute:
   npx wrangler d1 migrations apply DB --remote
   ```
4. Vincule o banco D1 ao projeto Pages: **Settings** → **Functions** → **D1 database bindings** → **Add binding** com **Variable name** `DB` e o banco criado.
5. Configure o Discord OAuth2: no **Discord Developer Portal**, crie uma Application, copie o **Client ID**, gere o **Client Secret** e, em **Redirects**, adicione `https://e26-2b-e79c-960e-3af1-2ce1.pages.dev/api/auth/discord/callback`.
6. No projeto Pages, em **Settings** → **Variables and secrets**, crie estes três **Secrets**: `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` e `SESSION_SECRET` (um texto aleatório longo, por exemplo gerado com `openssl rand -base64 32`). Faça um novo deploy depois de criar.
7. Na raiz do repositório, execute `node validar-local.mjs E26-2B-E79C-960E-3AF1-2CE1` antes de fazer o commit e abrir o Pull Request.
