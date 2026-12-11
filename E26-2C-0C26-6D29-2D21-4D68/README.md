# Cadernos: Notas Acadêmicas em Markdown

- **Modalidade:** Exame / Recuperação (nota de 0,0 a 10,0)
- **Estudante:** Wellington Miguel Bertoldo
- **Turma:** 2C
- **Chave Única:** `E26-2C-0C26-6D29-2D21-4D68`
- **URL_CLOUDFLARE:** `https://notas-academicas.pages.dev` *(troque pela URL pública real depois do deploy)*

---

## Especificação do Projeto

Ambiente de anotações acadêmicas: o estudante escreve em Markdown básico no painel esquerdo e vê a renderização HTML ao vivo no painel direito. O interpretador (cabeçalhos, listas, negrito e blocos de código) é escrito em JavaScript puro, com expressões regulares. Após o login com o Discord, as notas são salvas no Cloudflare D1, cada uma com várias tags. Uma barra de pesquisa e um filtro por tag consultam as Cloudflare Functions, e as notas podem ser organizadas, editadas e excluídas.

## Arquitetura

| Camada | Tecnologia |
|---|---|
| Cliente | HTML5, CSS3 e JavaScript puro em `public/`. Interpretador Markdown em `public/markdown.js` |
| API | Cloudflare Pages Functions em `functions/api/`, regras de negócio em `functions/_lib/util.js` |
| Banco | Cloudflare D1, tabelas `cad_users`, `cad_notes` e `cad_note_tags` (`migrations/0002_cadernos.sql`) |
| Login | OAuth2 do Discord (escopo `identify`): importa `user_id`, nome e avatar |

**Segurança:** parâmetro `state` contra CSRF no login; cookie de sessão HttpOnly assinado com HMAC-SHA256; checagem de `Origin` nas escritas; consultas parametrizadas; toda leitura e escrita de nota filtrada pelo `user_id` da sessão; título, tamanho e tags validados no servidor; HTML escapado antes da conversão Markdown.

## Endpoints

| Rota | Função |
|---|---|
| `GET /api/auth/discord` e `GET /api/auth/discord/callback` | Fluxo OAuth2 do Discord |
| `POST /api/auth/logout` | Encerra a sessão |
| `GET /api/me` | Usuário logado (id, nome, avatar) |
| `GET /api/notes?q=&tag=` | Lista, pesquisa e filtra por tag |
| `POST /api/notes`, `GET`, `PUT`, `DELETE /api/notes/:id` | Criar, ler, editar e excluir |
| `GET /api/tags` | Tags do usuário com contagem |

---

## Como Publicar no Cloudflare Pages + D1 + Discord OAuth2

1. No painel da Cloudflare (**Workers & Pages** → **Create** → **Pages** → **Connect to Git**), selecione o seu fork de `Avalia2026-2`.
   - **Root directory:** `E26-2C-0C26-6D29-2D21-4D68`
   - **Build command:** *(em branco)*
   - **Build output directory:** `public`
2. Crie o banco D1 e aplique as migrações (PowerShell do laboratório):
   ```powershell
   cd E26-2C-0C26-6D29-2D21-4D68
   npx.cmd wrangler d1 create db-e26-2c-0c26-6d29-2d21-4d68
   # copie o database_id para o wrangler.jsonc e execute:
   npx.cmd wrangler d1 migrations apply DB --remote
   ```
3. Vincule o banco: projeto Pages → **Settings** → **Functions** → **D1 database bindings** → **Add binding** com **Variable name** `DB` e o banco criado.
4. No [Discord Developer Portal](https://discord.com/developers/applications), crie uma Application. Em **OAuth2**, copie o **Client ID**, gere o **Client Secret** e adicione em **Redirects** a URL do domínio real do seu projeto Pages:
   `https://<nome-do-projeto>.pages.dev/api/auth/discord/callback`
5. No projeto Pages → **Settings** → **Environment variables**, adicione `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` e `SESSION_SECRET` (texto aleatório longo, usado para assinar a sessão). Faça um novo deploy para as variáveis valerem.
6. Atualize **URL_CLOUDFLARE** no topo deste arquivo e rode, na raiz do repositório:
   `node validar-local.mjs E26-2C-0C26-6D29-2D21-4D68`

## Desenvolvimento local

Copie `.dev.vars.example` para `.dev.vars` e preencha os três valores (o arquivo não vai para o Git). Depois: `npm install`, `npm run db:local` e `npm run dev`. Adicione `http://localhost:8788/api/auth/discord/callback` aos Redirects do Discord.

## Testes e agentes

`npm test` roda os testes do interpretador Markdown, das validações e da sessão assinada. O resultado está em [QA-REPORT.md](./QA-REPORT.md). Agentes, harness e skills estão em [AGENTS.md](./AGENTS.md) e na pasta `skills/`.
