# Projeto #27: Motor de Blog Minimalista Multi-Autor

- **Modalidade:** Projeto de Exame / Recuperação (valendo 100 pontos; prazo: 10/12/2026 às 23:59)
- **Estudante:** Guilherme Henrique Colis
- **Turma:** 2C
- **Chave Única:** `E26-2C-2137-5951-5D9F-CDAE`
-  **URL_CLOUDFLARE:** https://projeto-e26-2c-2137-5951-5d9f-cdae.pages.dev

---

## Especificação do Projeto

Plataforma de publicação de textos técnicos estilo blog. Usuários autenticados pelo Discord podem publicar artigos e têm uma página individual de autor. Artigos, comentários e curtidas são armazenados no Cloudflare D1.

### Funcionalidades implementadas

- Página inicial pública com artigos recentes.
- Login pelo Discord OAuth2, exibição do nome e avatar do usuário e logout.
- Criação, visualização, edição e exclusão de artigos.
- Edição e exclusão permitidas somente ao autor, com verificação no servidor.
- Página pública de cada artigo, incluindo comentários e curtidas.
- Publicação e exibição de comentários em ordem cronológica, com nome e avatar do comentarista.
- Curtidas com contagem pública, estado de curtida do usuário autenticado e prevenção de duplicatas.
- Página pública de autor com nome, avatar, quantidade de artigos e lista dos artigos mais recentes.
- Estados de carregamento, mensagens de erro e confirmações na interface.
- Interface responsiva em HTML5, CSS3 e JavaScript puro, sem frameworks de UI.
- Conteúdo remoto inserido no DOM como texto, sem interpretar artigos e comentários como HTML.

### Rotas da API

| Método | Rota | Acesso e finalidade |
| --- | --- | --- |
| `GET` | `/api/auth/discord` | Inicia o login Discord OAuth2. |
| `GET` | `/api/auth/discord/callback` | Conclui o login e cria a sessão. |
| `GET` | `/api/auth/me` | Consulta a sessão atual. |
| `POST` | `/api/auth/logout` | Encerra a sessão; exige mesma origem. |
| `GET` | `/api/articles` | Lista artigos recentes publicamente. |
| `POST` | `/api/articles` | Cria artigo; exige sessão e mesma origem. |
| `GET` | `/api/articles/:id` | Consulta um artigo publicamente. |
| `PUT` | `/api/articles/:id` | Edita artigo; exige sessão, mesma origem e autoria. |
| `DELETE` | `/api/articles/:id` | Exclui artigo; exige sessão, mesma origem e autoria. |
| `GET` | `/api/articles/:id/comments` | Lista comentários em ordem cronológica. |
| `POST` | `/api/articles/:id/comments` | Publica comentário; exige sessão e mesma origem. |
| `GET` | `/api/articles/:id/likes` | Consulta quantidade de curtidas e, quando autenticado, se o usuário curtiu. |
| `POST` | `/api/articles/:id/likes` | Registra curtida; exige sessão e mesma origem. |
| `DELETE` | `/api/articles/:id/likes` | Remove curtida; exige sessão e mesma origem. |
| `GET` | `/api/authors/:id` | Consulta perfil público e artigos do autor. |
| `GET` | `/api/status` | Consulta informações diagnósticas; não aceita operações de escrita. |

As consultas ao D1 são parametrizadas. As operações de escrita verificam a sessão e a origem da requisição; a identidade do usuário é obtida da sessão assinada, não de dados enviados pelo cliente.

---

## Persistência e Migrations do Cloudflare D1

O binding esperado pelas Functions é `DB`. As migrations estão em [`migrations/`](./migrations/):

1. `0001_init.sql` — usuários Discord e estrutura inicial de registros.
2. `0002_articles.sql` — artigos e índices.
3. `0003_comments.sql` — comentários e índices para ordenação cronológica.
4. `0004_likes.sql` — curtidas, chave única por artigo e usuário e índice de usuário.

A configuração em [`wrangler.jsonc`](./wrangler.jsonc) identifica o banco pelo nome `db-e26-2c-2137-5951-5d9f-cdae`. O `database_id` corresponde ao banco real criado no Cloudflare D1, utilizado pelo projeto publicado em produção.

---

## Execução local

### Pré-requisitos

- Node.js instalado.
- Acesso à internet para autenticação Discord e, se necessário, para obter o Wrangler via `npx`.
- Uma aplicação no [Discord Developer Portal](https://discord.com/developers/applications).

Os comandos abaixo usam `npx.cmd`, compatível com o PowerShell no Windows.

### 1. Configurar o callback local do Discord

No Discord Developer Portal, em **OAuth2 → Redirects**, adicione exatamente:

```text
http://127.0.0.1:8788/api/auth/discord/callback
```

O servidor local abaixo usa a porta `8788`. O callback precisa corresponder exatamente ao endereço usado pelo navegador.

### 2. Criar os segredos locais

Na raiz desta subpasta, crie ou atualize `.dev.vars` com as credenciais da sua própria aplicação Discord:

```dotenv
DISCORD_CLIENT_ID="SUBSTITUA_PELO_CLIENT_ID"
DISCORD_CLIENT_SECRET="SUBSTITUA_PELO_CLIENT_SECRET"
SESSION_SECRET="SUBSTITUA_POR_UM_SEGREDO_ALEATORIO"
```

Gere um segredo aleatório para `SESSION_SECRET` com pelo menos 32 bytes:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Use o resultado no arquivo `.dev.vars`. Não publique nem compartilhe os valores. O `.dev.vars` é ignorado pelo `.gitignore` da raiz do repositório; confirme que não está sendo incluído em commits.

### 3. Aplicar as migrations no D1 local

A partir da pasta do projeto:

```powershell
npx.cmd wrangler d1 migrations apply db-e26-2c-2137-5951-5d9f-cdae --local
```

### 4. Iniciar o servidor local

```powershell
npx.cmd wrangler pages dev public --port 8788
```

Acesse:

```text
http://127.0.0.1:8788
```

Para testar o fluxo OAuth local, confirme que as credenciais estão corretas e que o callback local foi cadastrado no Discord.

---

## Configuração do Discord OAuth2 e da sessão em produção

No Discord Developer Portal:

1. Crie ou selecione a aplicação Discord.
2. Em **OAuth2 → Redirects**, cadastre o callback exato do domínio real após o deploy:

   ```text
   https://projeto-e26-2c-2137-5951-5d9f-cdae.pages.dev/api/auth/discord/callback
   ```

3. Use o escopo `identify`, utilizado pela aplicação.

No painel do Cloudflare Pages, configure as seguintes variáveis para o ambiente de produção:

- `DISCORD_CLIENT_ID`
- `DISCORD_CLIENT_SECRET`
- `SESSION_SECRET`

Trate `DISCORD_CLIENT_SECRET` e `SESSION_SECRET` como segredos, não como valores públicos. `SESSION_SECRET` deve ser aleatório e ter pelo menos 32 bytes. Não reutilize o segredo local nem o inclua no repositório.

A sessão é assinada e enviada em cookie `HttpOnly`, `Secure` e `SameSite=Lax`, com duração limitada.

---

## Deploy no Cloudflare Pages + D1

O projeto foi publicado diretamente pelo Wrangler, utilizando o terminal do Visual Studio Code.

### 1. Criar o banco D1

```powershell
npx.cmd wrangler d1 create db-e26-2c-2137-5951-5d9f-cdae
```

O ID real do banco foi configurado no arquivo `wrangler.jsonc`, utilizando o binding `DB`.

### 2. Aplicar as migrations remotas

```powershell
npx.cmd wrangler d1 migrations apply db-e26-2c-2137-5951-5d9f-cdae --remote
```

### 3. Criar o projeto no Cloudflare Pages

```powershell
npx.cmd wrangler pages project create projeto-e26-2c-2137-5951-5d9f-cdae --production-branch main
```

### 4. Publicar a aplicação

```powershell
npx.cmd wrangler pages deploy public --project-name projeto-e26-2c-2137-5951-5d9f-cdae --branch main
```

### 5. Configurar os segredos de produção

No painel Cloudflare Pages, em Settings → Variables and secrets, foram configuradas as seguintes variáveis:

- `DISCORD_CLIENT_ID`
- `DISCORD_CLIENT_SECRET`
- `SESSION_SECRET`

Os valores das credenciais não devem ser publicados no repositório.

### 6. Configurar o callback do Discord

O endereço de redirecionamento de produção cadastrado no Discord Developer Portal é:

```text
https://projeto-e26-2c-2137-5951-5d9f-cdae.pages.dev/api/auth/discord/callback
```

Após a configuração dos segredos, foi realizado um novo deploy.

### 7. Endereço público da aplicação

https://projeto-e26-2c-2137-5951-5d9f-cdae.pages.dev

O projeto foi publicado com sucesso. A conexão com o banco D1, a autenticação pelo Discord, a criação, edição e exclusão de artigos, os comentários, as curtidas e o logout foram testados em produção.

### 8. Validação antes da entrega

A partir da raiz do repositório, execute:

```powershell
node validar-local.mjs E26-2C-2137-5951-5D9F-CDAE
```


---

## Testes e validação

- **Testes manuais locais:** o estudante informou que testou login pelo Discord, sessão, operações de artigos, comentários, curtidas e remoção de curtidas, além de visualização pública sem autenticação. Após as correções, informou que os testes manuais realizados funcionaram corretamente.
- **Validação local da faculdade:** resultado final de **9 de 9 verificações**, com todos os pré-requisitos estruturais atendidos, incluindo a disponibilidade online do projeto no Cloudflare Pages.
- **Testes em produção:** login pelo Discord, criação, edição e exclusão de artigos, comentários, curtidas, remoção de curtidas e logout realizados com sucesso.
---

## Documentação e licença

- [`AGENTS.md`](./AGENTS.md) — harness, agentes, skills e processo de validação.
- [`skills/`](./skills/) — diretrizes de backend, interface e testes.
- [`LICENSE`](./LICENSE) — licença MIT.