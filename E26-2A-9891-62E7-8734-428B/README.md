# Marcador: gerenciador de favoritos para estudar

Projeto #42 (Agregador e Curadoria de Links Técnicos) da turma 2A, exame final.

**Chave Única de Recuperação (E26):** `E26-2A-9891-62E7-8734-428B`

| | |
|---|---|
| Aluno | Guilherme Cracco Lichtenfels |
| RA | 2026107839 |
| URL_CLOUDFLARE | https://marcador-cracco.pages.dev |
| Repositório | https://github.com/guicracco/Avalia2026-2/tree/projeto-42/E26-2A-9891-62E7-8734-428B |
| Licença | MIT (arquivo `LICENSE`) |

## O que o sistema faz

O Marcador substitui as dezenas de abas abertas durante uma pesquisa acadêmica.

- Login obrigatório pelo Discord (OAuth2). O sistema importa `user_id`, nome de usuário e avatar.
- O usuário salva links com título, resumo pessoal, coleção (pasta) e status de leitura: **Para Ler**, **Lendo** ou **Concluído**.
- A API filtra os links por coleção, por status ou pelos dois ao mesmo tempo.
- Cada coleção pode ser tornada pública. As coleções públicas aparecem em **Trilhas da turma**, numa listagem limpa que qualquer pessoa da turma pode abrir e seguir.

## Como o projeto atende a rubrica

| Critério | Onde está |
|---|---|
| 1. Deploy no Cloudflare | Cloudflare Pages + Pages Functions (veja a seção Publicar no Cloudflare) |
| 2. Serverless, D1 e Discord OAuth2 | `functions/api/auth/*` (login), `migrations/0001_init.sql` (tabelas), `functions/_lib/validate.js` e as rotas em `functions/api/*` (regras de negócio no servidor) |
| 3. Interface Vanilla | `public/index.html`, `public/style.css`, `public/app.js`, sem frameworks |
| 4. Agentes, harness e skills | `AGENTS.md`, pasta `agentes/` (3 agentes, 1 de teste e validação) e pasta `skills/` |
| 5. GitHub, MIT, chave e AVA | `LICENSE`, esta chave no README e no rodapé da interface |

## Tecnologias

- Cliente: HTML5, CSS3 e JavaScript puro, sem frameworks de interface.
- Servidor: Cloudflare Pages Functions.
- Banco: Cloudflare D1 (SQLite).
- Login: Discord OAuth2 (fluxo de código de autorização, escopo `identify`).

## Estrutura de pastas

```
public/                  site (HTML, CSS, JS, favicon, cabeçalhos de segurança)
functions/_lib/          código compartilhado (validação, sessão, helpers HTTP)
functions/api/auth/      login, callback e logout do Discord
functions/api/collections/   rotas das coleções
functions/api/links/     rotas dos links (com filtros)
functions/api/public/    trilhas públicas
tests/                   testes unitários, de interface, de API e smoke
agentes/                 definição dos 3 agentes
skills/                  skills usados pelos agentes
migrations/0001_init.sql  tabelas do D1
wrangler.toml            configuração do Cloudflare
```

## Rotas da API

| Rota | O que faz |
|---|---|
| `GET /api/auth/login` | Manda o usuário para o Discord |
| `GET /api/auth/callback` | Recebe o retorno do Discord e cria a sessão |
| `POST /api/auth/logout` | Encerra a sessão |
| `GET /api/me` | Devolve o usuário logado (ou `null`) |
| `GET /api/collections` | Lista as coleções com contagem de links e concluídos |
| `POST /api/collections` | Cria coleção (`name`, `is_public`) |
| `PATCH /api/collections/:id` | Renomeia ou muda a visibilidade |
| `DELETE /api/collections/:id` | Exclui a coleção e seus links |
| `GET /api/links?collection_id=&status=` | Lista links com filtro combinado |
| `POST /api/links` | Salva um link |
| `PATCH /api/links/:id` | Edita um link (inclusive o status) |
| `DELETE /api/links/:id` | Exclui um link |
| `GET /api/public/collections` | Lista as trilhas públicas (sem login) |
| `GET /api/public/collections/:id` | Mostra uma trilha pública (sem login) |

## Segurança

- Toda regra de negócio é validada no servidor (`functions/_lib/validate.js`), e o cliente não é a única barreira.
- Só links `http://` e `https://` são aceitos. Endereços como `javascript:` são recusados.
- Cada consulta ao banco filtra pelo `user_id` da sessão, então um aluno nunca vê nem altera os dados de outro.
- A sessão é um cookie `HttpOnly`, `Secure` e `SameSite=Lax`. O banco guarda só o hash do token.
- O parâmetro `state` do OAuth2 é conferido no retorno do Discord.
- Requisições que alteram dados vindas de outra origem são bloqueadas.
- A interface monta a tela com `textContent`, nunca com `innerHTML`, para não executar HTML colocado em títulos ou resumos.

## Rodar no seu computador

```bash
npm install
cp .dev.vars.example .dev.vars
npm run db:local
npm run dev
```

Preencha o `.dev.vars` com o Client ID e o Client Secret do Discord. No Discord, cadastre também o redirect `http://localhost:8788/api/auth/callback`. Depois abra http://localhost:8788.

## Publicar no Cloudflare

1. No portal do Discord (https://discord.com/developers/applications), crie a aplicação e cadastre o redirect `https://marcador-cracco.pages.dev/api/auth/callback`.
2. Crie o banco, cole o `database_id` no `wrangler.toml` e crie as tabelas:

```bash
npx wrangler login
npx wrangler d1 create bookmark-manager-db
npm run db:remote
```

3. Crie o projeto, guarde as chaves do Discord como segredos e publique:

```bash
npx wrangler pages project create marcador-cracco --production-branch=main
npx wrangler pages secret put DISCORD_CLIENT_ID --project-name=marcador-cracco
npx wrangler pages secret put DISCORD_CLIENT_SECRET --project-name=marcador-cracco
npm run deploy
```

## Testes

```bash
npm test
npm run test:smoke -- https://marcador-cracco.pages.dev
```

`npm test` roda os testes unitários da validação e os testes de interface (com jsdom). O `test:smoke` confere o site publicado.

O teste de API (`tests/api.local.mjs`) precisa do servidor local ligado e de duas sessões de teste. O passo a passo está no `AGENTS.md`, na seção "Como repetir os testes".

## Agentes de IA

Veja `AGENTS.md`.

## Licença

MIT. Veja `LICENSE`.
