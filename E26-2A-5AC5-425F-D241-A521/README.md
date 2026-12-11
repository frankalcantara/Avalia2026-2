# Projeto #30: Jukebox e Playlists Colaborativas de Links

- **Modalidade:** Projeto de Exame / Recuperação (Valendo 100 pontos · Prazo: 10/12/2026 23:59)
- **Estudante:** Douglas Belmiro
- **Turma:** 2A
- **Chave Única:** `E26-2A-5AC5-425F-D241-A521`
- **URL_CLOUDFLARE:** `https://e26-2a-5ac5-425f-d241-a521.pages.dev` *(Atualize com a URL pública real do seu deploy na Cloudflare antes de abrir o Pull Request)*

---

## Especificação do Projeto

Desenvolva um agregador social de recomendações musicais para programar ou estudar. Usuários autenticados com o Discord podem criar salas temáticas (ex: "Synthwave para Codar", "Clássicos de Rock") e submeter links de faixas (YouTube, Spotify ou SoundCloud) acompanhados de título e gênero musical.

Cada faixa sugerida fica armazenada no Cloudflare D1 vinculada à sala e ao autor da sugestão. Os participantes podem votar positivamente ou negativamente nas músicas da fila; a interface em JavaScript vanilla reordena os itens dinamicamente de acordo com o saldo de votos, destacando no topo da sala as faixas mais aprovadas pelo grupo.

## API do backend (Cloudflare Pages Functions)

As rotas usam JSON e são same-origin. Os `POST` de criação de salas/faixas/votos e o diagnóstico legado exigem uma sessão Discord válida e o cabeçalho `Origin` igual à origem do site. Logout exige origem igual, mas não exige sessão. Envie `Content-Type: application/json` quando houver corpo. Respostas de erro das APIs usam `{ "error": { "code": "...", "message": "..." } }`; OAuth pode redirecionar à página inicial com `auth_error`, exceto quando retorna diretamente erro JSON de configuração HTTP `503`.

| Método e rota | Acesso | Corpo / resultado |
| --- | --- | --- |
| `GET /api/auth/discord` | Público | Inicia OAuth2 Discord (`identify`) e redireciona ao Discord. O callback confere `state` e grava a sessão assinada em cookie `HttpOnly`. Após login, o navegador volta à página inicial com `?login=success`; falhas de OAuth redirecionam com `?auth_error={code}`. Configuração ausente/inválida na entrada do OAuth retorna JSON `503`; falhas posteriores, inclusive indisponibilidade do D1, redirecionam com `auth_error`. O cookie da sessão expira em 24 horas, usa `SameSite=Lax` e recebe `Secure` em HTTPS. |
| `GET /api/auth/discord/callback` | Retorno do OAuth | Rota de callback cadastrada no Discord; não deve ser chamada diretamente pelo frontend. |
| `GET /api/me` | Autenticado | Retorna `{ "user": { "user_id", "username", "avatar" } }`. Sem sessão: `401`. |
| `POST /api/auth/logout` | Same-origin | Encerra a sessão limpando o cookie. Não exige sessão nem corpo JSON; retorna `{ "ok": true }`. |
| `GET /api/rooms?limit=50` | Público | Retorna `{ "rooms": [...] }`. Cada sala tem `id`, `name`, `description`, `created_by`, `created_at`, `creator_username` e `track_count`. `limit` opcional: inteiro de 1 a 100. |
| `POST /api/rooms` | Autenticado | Corpo: `{ "name": "Synthwave para codar", "description": "Opcional" }`. Cria e retorna `{ "room": { "id", "name", "description", "created_by", "created_at" } }` (`201`). Nome: 1–80 caracteres; descrição: até 500. |
| `GET /api/rooms/{roomId}/tracks` | Público | Retorna `{ "tracks": [...] }` em ranking por `score` decrescente. Cada faixa inclui `id`, `room_id`, `user_id`, `author_username`, `url`, `provider`, `title`, `genre`, `created_at`, `score`, `upvotes`, `downvotes` e `user_vote` (`null`, `1` ou `-1`). `user_vote` é `null` sem sessão. |
| `POST /api/rooms/{roomId}/tracks` | Autenticado | Corpo: `{ "url": "https://...", "title": "...", "genre": "..." }`. Aceita links HTTPS de YouTube, Spotify e SoundCloud; título 1–120 e gênero 1–60 caracteres. Retorna `{ "track": { "id", "room_id", "user_id", "url", "provider", "title", "genre", "created_at" } }` (`201`). |
| `POST /api/tracks/{trackId}/vote` | Autenticado | Corpo: `{ "value": 1 }` ou `{ "value": -1 }`. Um voto por usuário/faixa; enviar novamente atualiza o voto existente, sem duplicar. Retorna `{ "vote", "score", "upvotes", "downvotes" }`. |
| `GET /api/status` | Público | Diagnóstico de disponibilidade do D1 e status da sessão. Quando há sessão válida, inclui `sessionUser` com `userId`, `username` e `avatar`; sem sessão, `sessionUser` é `null`. Um cookie de sessão inválido/expirado retorna `401`. Também retorna os indicadores de configuração e o timestamp do servidor. |
| `POST /api/status` | Autenticado | Mantido para o diagnóstico legado; corpo `{ "conteudo": "..." }` (1–500 caracteres). A identidade vem da sessão, nunca do corpo. |

IDs de sala/faixa devem ser inteiros positivos. Códigos frequentes: `400` validação/JSON inválido, `401` sessão ausente ou inválida, `403` origem recusada, `404` recurso inexistente, `405` método incorreto, `413` corpo acima do limite, `415` tipo de conteúdo incorreto, `500` erro interno sem detalhes e `503` binding/configuração indisponível. A fila usa `score = soma dos votos`, com desempate por data de criação e ID. Uma sessão expirada/inválida na listagem de faixas também retorna `401`; faça a requisição sem cookie para consultar anonimamente.

---

## Como Publicar esta Subpasta no Cloudflare Pages + D1 + Discord OAuth2

1. No painel da Cloudflare (**Workers & Pages** → **Create** → **Pages** → **Connect to Git**), selecione o seu fork do repositório `Avalia2026-2`.
2. Configure os parâmetros de build apontando para esta subpasta:
   - **Root directory (Diretório raiz):** `E26-2A-5AC5-425F-D241-A521`
   - **Build command:** *(deixe em branco — HTML/CSS/JS puro)*
   - **Build output directory:** `public`
3. Crie o banco de dados D1 e aplique a migração inicial (no terminal do laboratório usando Scoop):
   ```powershell
   cd E26-2A-5AC5-425F-D241-A521
   npx.cmd wrangler d1 create db-e26-2a-5ac5-425f-d241-a521
   # Copie o database_id gerado para o arquivo wrangler.jsonc e execute:
   npx.cmd wrangler d1 migrations apply DB --remote
   ```
4. **Vincule o Banco D1 ao seu Cloudflare Pages (Obrigatório para ativar env.DB):**
   - No painel da Cloudflare: acesse seu projeto Pages → **Settings** → **Functions** → **D1 database bindings**.
   - Clique em **Add binding**:
     - **Variable name:** `DB`
     - **D1 database:** selecione o banco que você criou (`db-e26-2a-5ac5-425f-d241-a521`).
5. **Configuração do Discord OAuth2 (Obrigatório para autenticação real):**
   - Acesse o **Discord Developer Portal** (https://discord.com/developers/applications) e crie uma nova Application.
   - Na aba **OAuth2**:
     - Copie o **Client ID** e gere o **Client Secret**.
     - Em **Redirects**, adicione a URL exata do deploy:
       `https://e26-2a-5ac5-425f-d241-a521.pages.dev/api/auth/discord/callback`
   - No painel do seu projeto no Cloudflare Pages:
     - Acesse **Settings** → **Environment variables**.
     - Adicione as variáveis de ambiente:
         - `DISCORD_CLIENT_ID`
         - `DISCORD_CLIENT_SECRET`
         - `DISCORD_SESSION_SECRET` — segredo aleatório forte com no mínimo 32 bytes, configurado como variável secreta no ambiente do Cloudflare. Gere-o fora do código-fonte e não o inclua no repositório.
6. Atualize o campo **URL_CLOUDFLARE** no topo deste `README.md` com o endereço público gerado pela Cloudflare.
7. Na raiz do repositório, execute `node validar-local.mjs E26-2A-5AC5-425F-D241-A521` para validar todos os critérios antes de fazer o commit e abrir o Pull Request.

---

## Licença

Este projeto é distribuído sob a licença MIT. O texto integral está disponível em [`LICENSE`](./LICENSE).

## Auditoria local

A auditoria independente pode ser reproduzida dentro desta subpasta por:

```powershell
node tests/auditoria-local.mjs
```
