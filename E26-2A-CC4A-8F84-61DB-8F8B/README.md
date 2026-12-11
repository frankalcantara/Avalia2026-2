# Projeto #3: Batalha Naval Tático

- **Modalidade:** Projeto de Exame / Recuperação (Valendo 100 pontos · Prazo: 10/12/2026 23:59)
- **Estudante:** João Fidalgo Marinho
- **Turma:** 2A
- **Chave Única:** `E26-2A-CC4A-8F84-61DB-8F8B`
- **URL_CLOUDFLARE:** `https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev` *(Atualize com a URL pública real do seu deploy na Cloudflare antes de abrir o Pull Request)*

---

## 1. Especificação do Projeto

Implemente o clássico jogo de Batalha Naval em duas fases: posicionamento da frota em uma malha 10x10 e combate por coordenadas. O cliente em JavaScript vanilla deve gerenciar a interação de posicionamento horizontal e vertical das embarcações e disparar requisições fetch para o backend na Cloudflare a cada bombardeio realizado.

A autenticação via Discord OAuth2 vincula cada jogador às suas partidas ativas no Cloudflare D1. As funções serverless devem validar se as embarcações foram posicionadas dentro dos limites da matriz e processar os disparos ocultando a matriz do oponente, retornando ao cliente apenas se o tiro resultou em "água", "acerto" ou "navio afundado", atualizando o placar geral ao término do confronto.

---

## 2. Estado atual da implementação

| Camada | Situação |
| --- | --- |
| Migrações D1 (`0001_init.sql`, `0002_game.sql`) | ✅ completas |
| Sessão opaca + OAuth2 com `state` de uso único | ✅ implementado |
| Endpoints `/api/*` (partidas, frota, tiro, desistência, placar) | ✅ implementados |
| Anti-cheat (resultado calculado só no servidor) | ✅ implementado |
| Testes automatizados (`node --test`, sem Wrangler) | ✅ 91 testes verdes |
| Interface de jogo (SPA vanilla: lobby, posicionamento, combate, resultado) | ✅ implementada em `public/` |
| Deploy Cloudflare Pages + D1 real + Discord App | ⏳ pendente (manual, ver §8) |

---

## 3. Arquitetura de segurança

### 3.1 Sessão opaca (não é HMAC, e isso é intencional)

A sessão **não** é um cookie assinado com payload. O desenho é:

1. No login, o servidor gera **32 bytes aleatórios** (`crypto.getRandomValues`) e os codifica em **base64url sem padding → 43 caracteres**.
2. Esse token bruto vai **somente** para o cookie `bn_session`.
3. No D1 grava-se **apenas `sha256(token)` em hexadecimal** (tabela `sessions.token_hash`, chave primária).
4. A cada requisição, o servidor re-hasheia o token do cookie e busca a linha com
   `revoked_at IS NULL AND expires_at > now`.

Consequências:

- **Revogação real:** o logout faz `DELETE FROM sessions WHERE token_hash = ?`. Não existe janela de validade residual.
- **Vazamento do banco não permite sequestrar sessões:** o banco só tem hashes.
- **Nenhum segredo de assinatura para rotacionar:** não há chave simétrica compartilhada.

> ⚠️ **`SESSION_SECRET` não é usado.** Essa variável **não existe** neste projeto e **não deve ser configurada**. A segurança da sessão vem da entropia do token (256 bits) e do armazenamento apenas do hash — não de uma chave HMAC.

### 3.2 OAuth2 com `state` de uso único

- `GET /api/auth/discord` gera um `state` de 32 bytes e grava **`sha256(state)`** em `oauth_states` (validade 10 min).
- O `state` bruto vai no cookie `bn_oauth` (`HttpOnly`, `SameSite=Lax`, `Max-Age=600`, `Secure` em HTTPS).
- No callback, o servidor exige que `state` da query seja **idêntico** ao do cookie **e** consome a linha atomicamente:

  ```sql
  UPDATE oauth_states SET consumed_at = ?
   WHERE state_hash = ? AND consumed_at IS NULL AND expires_at > ?
  ```

  Exige `meta.changes === 1`. Replay do mesmo `state` falha na segunda vez.
- O cookie `bn_oauth` é **sempre** limpo, inclusive em erro.

### 3.3 Identidade nunca vem do cliente

Nenhuma rota lê `userId`, `user_id`, `owner`, `targetId`, `result`, `size`, `ready` ou `host_id`
do corpo, da query ou de headers. `body.userId` é simplesmente ignorado — e há teste automatizado provando isso.

### 3.4 Anti-cheat

- A matriz do oponente **nunca** sai do servidor. `GET /api/games/:id` devolve, do oponente,
  apenas `{ username, ready, shipsRemaining }`.
- O resultado do tiro (`agua | acerto | afundado`) é calculado no servidor consultando `ship_cells` do alvo.
- A resposta do disparo contém apenas `{ row, col, result, display }` — nenhuma coordenada de navio.

### 3.5 CSRF e cabeçalhos

- `functions/_middleware.js` valida `Origin` (ou `Referer`) contra a origem da requisição em
  **todo** método mutante de `/api/*` → `403 ORIGIN_MISMATCH` se ausente ou divergente.
- Toda resposta recebe `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` e CSP.
- Toda resposta JSON recebe `Cache-Control: no-store`.
- `OPTIONS` em `/api/*` responde `204` apenas para a própria origem.

---

## 4. Regras do jogo

### 4.1 Frota

| Tipo | Tamanho |
| --- | --- |
| `porta_avioes` | 5 |
| `encouracado` | 4 |
| `cruzador` | 3 |
| `submarino` | 3 |
| `destroyer` | 2 |

Total: **5 navios / 17 células**.

- Tabuleiro **10x10**, `row`/`col` inteiros de **0 a 9**.
- `H` cresce em `col`; `V` cresce em `row`.
- O cliente envia **apenas** `kind`, `row`, `col` e `orientation`. O `size` é derivado no servidor;
  qualquer `size` enviado é ignorado.
- Sobreposição é impossível: validada em JS **e** barrada pelo banco
  (`UNIQUE(game_id, owner_id, row, col)` em `ship_cells`).
- Reenvio da mesma frota é idempotente (`fleet_hash`). Depois de `playing`, a frota está travada.

### 4.2 Turnos

- **O turno alterna sempre.** Acerto **não** concede tiro extra.
- Um tiro válido incrementa `games.turn_no` e passa `current_turn` para o oponente.
- O turno é reivindicado atomicamente: o `INSERT` do tiro só ocorre se
  `status='playing' AND current_turn = <eu> AND turn_no = <lido>`.
  Se outro request já consumiu o turno, `meta.changes === 0` → `409`.
- As statements seguintes (avanço de turno, `ships.sunk`, fim de jogo) exigem o
  **tiro exato** (`game_id + shooter_id + turn_no + row + col`). Sem isso, o
  request que perde a corrida do mesmo `turn_no` ainda afundaria navio e poderia
  encerrar a partida com base em um tiro que não gravou.

### 4.3 Máquina de estados da partida

```
waiting ──(2º jogador entra)──> placing ──(2 frotas prontas)──> playing ──> finished
   │                               │                              │
   └───────────────────────────────┴──────────────────────────────┴──> abandoned
```

| Estado | Frota aceita? | Tiro aceito? |
| --- | --- | --- |
| `waiting` | sim | não (`409 INVALID_STATE`) |
| `placing` | sim | não (`409 INVALID_STATE`) |
| `playing` | não (`409 FLEET_LOCKED`) | sim |
| `finished` / `abandoned` | não | não (`409 GAME_FINISHED`) |

Desistência: em `placing`/`playing` a partida vira `finished` com
`finish_reason='resign'` e o oponente como `winner_id`. Em `waiting` (sem
oponente) vira `abandoned`, `winner_id=NULL`, `finish_reason='abandoned'` — e
**não** entra no placar, pois o placar deriva apenas de `status='finished'`.

Motivos de término (`games.finish_reason`): `fleet_destroyed`, `resign`, `abandoned`.

### 4.4 Placar

Derivado **de partidas finalizadas** (`status='finished'`), sem tabela de contadores:

```sql
SELECT user_id, SUM(wins) AS wins, SUM(losses) AS losses, COUNT(*) AS games
  FROM ( <vencedores> UNION ALL <perdedores> )
 GROUP BY user_id
```

Não há como dessincronizar.

**Duas contagens diferentes, de propósito:**

| Onde | Campo | Significado |
| --- | --- | --- |
| `GET /api/me` | `stats.games` | **Total** de partidas do jogador (qualquer status, inclusive aberta/abandonada). |
| `GET /api/scoreboard` | `games` | Apenas partidas **finalizadas**. |
| Cabeçalho da UI | `NV · ND · NJ` | `J = wins + losses` (finalizadas), igual ao placar. O total do `/api/me` aparece só em `title`/`aria-label`. |

---

## 5. Endpoints

Envelope de sucesso: `{ "ok": true, ... }`.
Envelope de erro: `{ "ok": false, "error": { "code": "...", "message": "..." } }`.

| Método | Rota | Autenticado | Descrição |
| --- | --- | --- | --- |
| `GET` | `/api/status` | não | Healthcheck honesto (`chave`, `projectId`, `d1Connected`, `version`). |
| `GET` | `/api/auth/discord` | não | Inicia OAuth2 (`scope=identify`), grava `state`, redireciona. |
| `GET` | `/api/auth/discord/callback` | não | Valida/consome `state`, troca `code`, cria sessão opaca. |
| `POST` | `/api/auth/logout` | sim | `DELETE` da sessão + limpa cookie. `204`. |
| `GET` | `/api/me` | sim | `user{user_id,username,avatar}` + `stats{wins,losses,games}`. |
| `GET` | `/api/games` | sim | Lista as partidas do jogador (sem dados de frota). |
| `GET` | `/api/games/open` | sim | Lobby: até 20 partidas `waiting` com vaga que eu não hospedo. |
| `POST` | `/api/games` | sim | Cria partida `waiting` (slot 0). Rate limit 10/min. `201`. |
| `POST` | `/api/games/join` | sim | Entra em partida `waiting` por `code` → `placing`. |
| `GET` | `/api/games/:id` | sim (participante) | Estado **pessoal** da partida. |
| `POST` | `/api/games/:id/fleet` | sim (participante) | Envia/reposiciona a frota. |
| `POST` | `/api/games/:id/shots` | sim (participante + vez) | Dispara em `{row,col}`. |
| `POST` | `/api/games/:id/resign` | sim (participante) | Desistência. |
| `GET` | `/api/scoreboard` | não | Placar derivado (`?limit=1..50`, padrão 10). |

> **Lobby (`GET /api/games/open`):** rota **autenticada** que lista até 20 partidas
> `waiting` com vaga, **excluindo as que o próprio usuário hospeda**, expondo apenas
> `id`, `code`, `hostUsername` e `createdAt` (nunca `host_id`, `user_id` ou avatar).
> Trade-off consciente: qualquer usuário autenticado pode entrar numa partida aberta —
> é exatamente o comportamento desejado de um lobby. A entrada continua sendo feita
> pelo `POST /api/games/join` (atômico); esta rota é somente leitura e não tem rate limit.

### 5.1 Contratos

**`POST /api/games`**
```jsonc
// request (corpo é ignorado além da forma)
{}
// 201
{ "ok": true, "game": { "id": 1, "code": "ABC234", "status": "waiting", "youSlot": 0, "createdAt": "..." } }
```

**`GET /api/games`** — lista as partidas do jogador (sem nenhum dado de frota):
```jsonc
{ "ok": true,
  "games": [
    { "id": 1, "code": "ABC234", "status": "playing", "youSlot": 0,
      "opponentUsername": "oponente",   // string ou null (partida ainda sem 2º jogador)
      "yourTurn": true, "turnNo": 3, "updatedAt": "..." }
  ] }
```
> `opponentUsername` é **string ou `null`**. A chave `opponent` (objeto) existe **somente** em
> `GET /api/games/:id` — são contratos diferentes, com nomes diferentes, de propósito.

**`POST /api/games/join`**
```jsonc
// request
{ "code": "ABC234" }
// 200
{ "ok": true, "game": { "id": 1, "code": "ABC234", "status": "placing", "youSlot": 1 } }
```

**`POST /api/games/:id/fleet`**
```jsonc
// request — size NÃO é enviado
{ "ships": [
  { "kind": "porta_avioes", "row": 0, "col": 0, "orientation": "H" },
  { "kind": "encouracado",  "row": 1, "col": 0, "orientation": "H" },
  { "kind": "cruzador",     "row": 2, "col": 0, "orientation": "H" },
  { "kind": "submarino",    "row": 3, "col": 0, "orientation": "H" },
  { "kind": "destroyer",    "row": 4, "col": 0, "orientation": "H" }
] }
// 200
{ "ok": true, "ready": true, "idempotent": false,
  "game": { "id": 1, "status": "playing", "yourTurn": true, "turnNo": 0 },
  "ships": [ { "kind": "porta_avioes", "size": 5, "row": 0, "col": 0, "orientation": "H" } ],
  "cells": 17 }
```

**`POST /api/games/:id/shots`**
```jsonc
// request
{ "row": 4, "col": 4 }
// 200 — nenhuma coordenada de navio, só o resultado
{ "ok": true,
  "shot": { "row": 4, "col": 4, "result": "afundado", "display": "Navio afundado" },
  "game": { "id": 1, "status": "finished", "yourTurn": false, "turnNo": 7,
            "shipsRemaining": 0, "winnerId": "123", "finishedAt": "..." } }
```

**`GET /api/games/:id`** — projeção estritamente pessoal:
```jsonc
{ "ok": true,
  "game": { "id": 1, "code": "ABC234", "status": "playing", "youSlot": 0, "yourTurn": true,
            "turnNo": 3, "winnerId": null, "finishReason": null,
            "startedAt": "...", "finishedAt": null, "updatedAt": "..." },
  "you": { "ready": true,
           "ships": [ { "kind": "porta_avioes", "size": 5, "row": 0, "col": 1,
                        "orientation": "H", "sunk": false } ] },
  "opponent": { "username": "oponente", "ready": true, "shipsRemaining": 4 },
  "yourShots":     [ { "row": 4, "col": 4, "result": "agua",   "turnNo": 1 } ],
  "incomingShots": [ { "row": 2, "col": 9, "result": "acerto", "turnNo": 2 } ] }
```
`opponent` **só** tem `username`, `ready` e `shipsRemaining`. Sem `ships`, sem `ship_cells`, sem `ship_id`.

**`GET /api/scoreboard`** — placar derivado de partidas finalizadas:
```jsonc
{ "ok": true, "limit": 10,
  "players": [
    { "position": 1,
      "user_id": "123456789012345678",   // identidade: sempre snake_case
      "username": "jogador",
      "avatar": "https://cdn.discordapp.com/...",  // ou null
      "wins": 3, "losses": 1, "games": 4 }
  ] }
```
Ordenação: `wins DESC`, `losses ASC`, `games DESC`, `user_id ASC`.

### 5.2 Identidade na API: sempre `user_id` (snake_case)

Toda identidade de usuário no JSON da API usa **`user_id`** (snake_case), espelhando o esquema D1:

| Rota | Campo |
| --- | --- |
| `GET /api/me` | `user.user_id` |
| `GET /api/scoreboard` | `players[].user_id` |
| `GET /api/games/:id` | `game.winnerId` (referência ao vencedor) |

Não existe `userId` em nenhuma resposta. `winnerId` é a única exceção de nomenclatura e existe porque
é um **ponteiro para outro jogador**, não a identidade do requisitante.

### 5.3 Códigos de erro

| Código | HTTP | Quando |
| --- | --- | --- |
| `UNAUTHENTICATED` | 401 | Sem sessão válida. |
| `ORIGIN_MISMATCH` | 403 | `Origin`/`Referer` ausente ou divergente em rota mutante. |
| `GAME_NOT_FOUND` | 404 | Partida inexistente **ou** usuário não participante (anti-IDOR). |
| `INVALID_CODE` | 400 | `code` fora do formato `^[A-Z0-9]{6}$`. |
| `INVALID_BODY` | 400 | Corpo não é JSON / não é objeto / `Content-Type` errado. |
| `PAYLOAD_TOO_LARGE` | 413 | Corpo acima de 8 KB. |
| `INVALID_COORDINATES` | 400 | `row`/`col` não inteiros de 0 a 9. |
| `FLEET_INVALID_BODY` | 400 | Frota não é objeto com `ships[]`. |
| `FLEET_INCOMPLETE` | 400 | Não são exatamente 5 navios. |
| `FLEET_DUPLICATE_KIND` | 400 | Tipo repetido. |
| `FLEET_BAD_KIND` | 400 | Tipo desconhecido. |
| `FLEET_BAD_ORIENTATION` | 400 | Orientação diferente de `H`/`V`. |
| `FLEET_OUT_OF_BOUNDS` | 400 | Navio ultrapassa a borda do tabuleiro. |
| `FLEET_OVERLAP` | 409 | Navios se sobrepõem. |
| `FLEET_LOCKED` | 409 | Partida já em `playing`/`finished`. |
| `GAME_FULL` | 409 | Já há 2 jogadores. |
| `GAME_NOT_JOINABLE` | 409 | Partida não está em `waiting`. |
| `SELF_JOIN` | 409 | Host tentando entrar na própria partida. |
| `INVALID_STATE` | 409 | Partida não está em fase de combate. |
| `NOT_YOUR_TURN` | 409 | Não é a vez do jogador. |
| `DUPLICATE_SHOT` | 409 | Coordenada já atingida. |
| `GAME_FINISHED` | 409 | Partida já encerrada. |
| `RATE_LIMITED` | 429 | Limite excedido: criar partida 10/min, entrar 20/min, tiros 120/min, início do OAuth 30/min por IP. |
| `CONFIG_MISSING` | 503 | `DISCORD_CLIENT_ID` ausente. |
| `DB_UNAVAILABLE` | 503 | Binding `DB` ausente ou inacessível (fail closed). |
| `CODE_COLLISION` | 503 | Não foi possível gerar código único (5 tentativas). |
| `METHOD_NOT_ALLOWED` | 405 | Método não suportado pela rota. |
| `INTERNAL_ERROR` | 500 | Falha inesperada — sem stack trace na resposta. |

---

## 6. Estrutura de arquivos

```
E26-2A-CC4A-8F84-61DB-8F8B/
├── migrations/
│   ├── 0001_init.sql          # imutável: discord_users, project_records
│   └── 0002_game.sql          # sessions, oauth_states, games, game_players,
│                              # ships, ship_cells, shots, rate_limits
├── lib/
│   ├── http.js                # envelope, readJson, Origin, rate limit (+expurgo), handle()
│   ├── session.js             # token opaco, sha256, cookies, requireSession (+expurgo)
│   ├── game-rules.js          # frota/tabuleiro/hash/código (puro, testável)
│   ├── shot-batch.js          # batch atômico do tiro (guarda por row/col)
│   └── fleet-batch.js         # batch atômico da frota
├── functions/
│   ├── _middleware.js         # headers de segurança + CSRF
│   └── api/
│       ├── status.js  me.js  games.js  scoreboard.js
│       ├── auth/{discord.js, logout.js, discord/callback.js}
│       └── games/{join.js, open.js, [id].js, [id]/{fleet.js, shots.js, resign.js}}
├── public/                    # SPA em HTML5 + CSS3 + JS vanilla (sem frameworks)
│   ├── index.html             # shell, <template> das 7 telas, <dialog> de confirmação
│   ├── styles.css             # design naval, responsivo (360–1440), AA, reduced motion
│   └── app.js                 # rotas por hash, malhas 10×10, polling, função api()
├── tests/                     # node:test + node:sqlite (zero dependências)
├── wrangler.jsonc             # Pages + binding DB (database_id a preencher no deploy)
├── .dev.vars.example          # nomes das variáveis (sem valores) para uso local
├── DEPLOYMENT_CHECKLIST.md    # sequência de publicação, com resultado esperado por passo
└── RELATORIO_CONTINUIDADE.md  # estado, auditorias e pendências
```

### 6.1 Telas e rotas da interface

A SPA usa roteamento por hash — `#/` (lobby) e `#/game/:id` — para sobreviver a F5 e ao botão Voltar.

| Tela | Quando aparece | Conteúdo principal |
| --- | --- | --- |
| Login | `/api/me` responde `401` | Explica o jogo, botão "Entrar com Discord" (`/api/auth/discord`) e mensagens de `?auth_error=` |
| Lobby | sessão válida | Partidas abertas (`/api/games/open`), criar partida, entrar por código, minhas partidas e classificação |
| Sala de espera | `status = waiting` | Código em destaque, copiar código, cancelar partida, polling de 3 s |
| Posicionamento | `status = placing` | Malha 10×10, 5 navios, rotação H/V (botão ou `R`), prévia válida/inválida, confirmar frota |
| Combate | `status = playing` | "Sua frota" (tiros recebidos) + "Radar de ataque", faixa de turno, histórico, desistir |
| Resultado | `finished` / `abandoned` | Vitória/derrota/cancelada, motivo, estatísticas finais e atalhos |

- **Fonte de verdade:** a UI só desenha o que a API devolve; nunca envia identidade (`userId`/`owner`) nem calcula resultado.
- **Anti-vazamento:** do oponente só aparecem `username`, `ready` e `shipsRemaining`; nenhuma posição de navio alheio chega ao cliente antes do tiro.
- **Concorrência de UI:** segundo plano bloqueia cliques durante o `fetch` (single-flight) e re-renderiza só quando a assinatura do estado muda.
- **Polling:** 3 s durante a partida e 10 s no lobby, pausado em `document.hidden`.
- **Acessibilidade:** cada célula é `<button type="button">` com `aria-label` por coordenada, roving tabindex com setas/`Home`/`End`, `aria-live` para tiro/turno, foco movido para o `<h1>` ao trocar de tela, estados nunca só por cor.
- **Erros:** `api()` central trata `401` (volta ao login), timeout de 10 s, `RATE_LIMITED`, `GAME_NOT_FOUND`, `NOT_YOUR_TURN`, `DUPLICATE_SHOT`, `FLEET_LOCKED`/`FLEET_OVERLAP` etc. com a `message` do servidor.

---

## 7. Testes

```powershell
cd E26-2A-CC4A-8F84-61DB-8F8B
npm test          # equivalente a: node --test tests/
```

Os testes **não** usam Wrangler, rede ou dependências externas. `tests/helpers/sqlite-d1.mjs`
implementa um adapter D1 sobre `node:sqlite` (`DatabaseSync`) com `prepare/bind/first/all/run/batch/exec`
e aplica as **duas migrações reais** — ou seja, o schema testado é o schema que vai para produção.

| Arquivo | Cobertura |
| --- | --- |
| `tests/game-rules.test.mjs` | frota válida, limites H/V, sobreposição, orientação, kind duplicado/ausente, coordenadas inválidas, `isSunk`, `fleetHash`, `generateGameCode`, `parseGameId` |
| `tests/schema.test.mjs` | migrações idempotentes, FKs, `UNIQUE` de sobreposição e de tiro repetido, `CHECK`s (`row=10`, `orientation='X'`, `result='x'`), `slot`, `code` único |
| `tests/session.test.mjs` | 43 chars base64url, `sha256Hex` determinístico, só hash no banco, expirada, revogada, cookie forjado, `readSession` nunca lança, flags de cookie |
| `tests/api.test.mjs` | os 9 cenários obrigatórios + CSRF, logout, desistência, frota inválida/idempotente, partida completa até o placar |
| `tests/hardening.test.mjs` | auto-entrada, partida já iniciada, código inválido/inexistente, SQLi em `code` e `:id`, IDOR de leitura, `resign` repetido, frota travada, tiro fora de `playing`, 413, Content-Type inválido, faixa do `limit` do placar, PII e isolamento da listagem |
| `tests/retention.test.mjs` | expurgo de janelas antigas em `rate_limits`, expurgo de sessões mortas no login, tolerância a falha do `DELETE` e `503 CONFIG_MISSING` sem gravar state |

### 7.1 Rodar a interface localmente

```powershell
cd E26-2A-CC4A-8F84-61DB-8F8B
npx.cmd wrangler d1 migrations apply DB --local
npx.cmd wrangler pages dev --port 8788 --ip 127.0.0.1
```

Abra `http://127.0.0.1:8788`. O login real exige um app Discord: crie um `.dev.vars`
(não versionado) com

```
DISCORD_CLIENT_ID=...
DISCORD_CLIENT_SECRET=...
```

e cadastre `http://localhost:8788/api/auth/discord/callback` nos Redirects do app.

> **Somente para teste automatizado:** sem app Discord, é possível semear um jogador
> direto no D1 **local** (`discord_users` + `sessions` com o `sha256` de um token de 43
> caracteres e `expires_at` futuro) e enviar o cookie `bn_session`. Esse caminho não
> existe em produção e nenhum usuário fictício é criado pela aplicação.

---

## 8. Como publicar (Cloudflare Pages + D1 + Discord OAuth2)

> Sequência passo a passo com resultado esperado e diagnóstico de falha:
> [`DEPLOYMENT_CHECKLIST.md`](./DEPLOYMENT_CHECKLIST.md).

> **Nome do projeto:** use exatamente `e26-2a-cc4a-8f84-61db-8f8b` (é o `name` do
> `wrangler.jsonc`). Só assim o deploy gera
> `https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev`, que é a URL documentada no topo
> deste README e verificada pelo `validar-local.mjs`.

### 8.1 Dois caminhos suportados — e um que NÃO funciona

| Caminho | Publica `functions/`? | Quando usar |
|---|---|---|
| **A. Wrangler (`wrangler pages deploy`)** — Direct Upload | ✅ sim, desde que o comando rode na **raiz do projeto** (onde está `functions/`) | recomendado para este exame: mesmo `wrangler.jsonc` do ambiente local e deploy determinístico |
| **B. Git integration** (painel → Connect to Git) | ✅ sim, o build system compila a pasta `functions/` | se quiser deploy automático a cada push |
| ❌ **Drag and drop** no painel | **não** — o painel não compila `functions/` | **não usar**: a aplicação subiria sem API |

> Fonte: documentação oficial de *Direct Upload* — "Drag and drop deployments made from
> the Cloudflare dashboard do not currently support compiling a `functions` folder […].
> When deploying a project using Wrangler, if a `functions` folder exists where the command
> is run, that `functions` folder will be uploaded with the project."

> **Atenção a uma decisão irreversível:** um projeto criado por **Direct Upload** (Wrangler)
> **não pode** ser convertido depois para Git integration — seria preciso criar outro projeto.
> Escolha o caminho antes de criar o projeto.

### 8.2 Binding do D1 (vem do `wrangler.jsonc`)

O `wrangler.jsonc` é a **fonte de verdade** da configuração do projeto Pages: o binding
`DB` e o `database_id` são lidos dele no deploy. Por isso **não** é necessário (nem
recomendado) criar o binding manualmente no painel — os campos ficam somente leitura.

```jsonc
"d1_databases": [
  { "binding": "DB", "database_name": "db-e26-2a-cc4a-8f84-61db-8f8b",
    "database_id": "<SUBSTITUIR-PELO-ID-REAL>" }
]
```

- `binding` (`DB`) é o nome usado no código: `env.DB`.
- `database_name` é só o rótulo usado nos comandos do Wrangler.
- `database_id` é o UUID que `wrangler d1 create` imprime — **precisa** ser o real antes do deploy.

### 8.3 Variáveis de ambiente e secrets

Só existem **duas** variáveis lidas pelo código (confirmado por grep em `functions/` e `lib/`):

| Variável | Tipo | Obrigatória | Origem |
| --- | --- | --- | --- |
| `DISCORD_CLIENT_ID` | texto (público) | ✅ | Discord Developer Portal → OAuth2 |
| `DISCORD_CLIENT_SECRET` | **secret** | ✅ | Discord Developer Portal → OAuth2 |

Não existe `SESSION_SECRET`: a sessão é opaca (só o `sha256` do token vai para o D1).

**Onde cadastrar:** painel → projeto Pages → **Settings → Variables and Secrets**
(ambiente *Production*, e opcionalmente *Preview*), ou pela CLI:

```powershell
npx.cmd wrangler pages secret put DISCORD_CLIENT_ID     --project-name e26-2a-cc4a-8f84-61db-8f8b
npx.cmd wrangler pages secret put DISCORD_CLIENT_SECRET --project-name e26-2a-cc4a-8f84-61db-8f8b
```

> Elas **não** ficam no `wrangler.jsonc` (nada de segredo versionado). Como o arquivo não
> declara `vars`, os campos do painel continuam editáveis e não são sobrescritos pelo deploy.
> O projeto Pages precisa existir antes do `pages secret put` — crie-o no passo 8.5
> (`pages project create`) e volte aqui.

**Como conferir sem revelar valores:**

```powershell
npx.cmd wrangler pages secret list --project-name e26-2a-cc4a-8f84-61db-8f8b   # só os nomes
curl.exe -s -o NUL -w "%{http_code}`n" https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev/api/auth/discord
# 302 => CLIENT_ID presente | 503 => CONFIG_MISSING (falta a variável)
```

> O `CLIENT_ID` é comprovável pelo `302`. O `CLIENT_SECRET` **só** é comprovado no login
> real: se faltar, o callback volta com `?auth_error=unavailable` (nunca vaza o valor).

### 8.4 Discord OAuth2

1. https://discord.com/developers/applications → **New Application**.
2. **OAuth2** → copie o **Client ID** e gere o **Client Secret** (nunca versione).
3. **OAuth2 → Redirects** → adicione **exatamente** (sem barra final, sem query):
   ```
   https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev/api/auth/discord/callback
   ```
   Para desenvolvimento local com `wrangler pages dev`, adicione também:
   ```
   http://localhost:8788/api/auth/discord/callback
   ```
4. **Scopes:** apenas `identify` (o código não pede `email` nem `guilds`).
5. Não é necessário bot, token de bot nem permissões de servidor.

**Comportamento do fluxo** (verificado no código, `functions/api/auth/discord/callback.js`):

| Situação | Resultado |
| --- | --- |
| `state` ausente, diferente do cookie `bn_oauth` ou já consumido | redireciona para `/?auth_error=state_invalid` |
| usuário **cancela** a autorização no Discord (`?error=access_denied`) | redireciona para `/?auth_error=auth_failed` |
| Discord indisponível / troca de `code` falha | `/?auth_error=auth_failed` |
| credenciais ausentes no servidor | `/?auth_error=unavailable` |
| D1 indisponível | `/?auth_error=unavailable` |
| sucesso | cria sessão opaca e redireciona para `/` |

Em todos os caminhos o cookie `bn_oauth` é **sempre** limpo (inclusive no erro) e nenhum
detalhe interno (corpo do Discord, segredo, stack) chega ao navegador.

### 8.5 Caminho A — Wrangler (Direct Upload), recomendado

```powershell
cd E26-2A-CC4A-8F84-61DB-8F8B        # IMPORTANTE: a raiz do projeto (onde está functions/)

npx.cmd wrangler login
npx.cmd wrangler whoami

# 1) criar o banco e copiar o database_id para wrangler.jsonc
npx.cmd wrangler d1 create db-e26-2a-cc4a-8f84-61db-8f8b

# 2) aplicar as migrations NO BANCO REMOTO (--remote é obrigatório;
#    sem ele o Wrangler usa o banco LOCAL)
npx.cmd wrangler d1 migrations apply DB --remote

# 3) criar o projeto Pages (uma vez) e publicar
npx.cmd wrangler pages project create e26-2a-cc4a-8f84-61db-8f8b --production-branch exame
npx.cmd wrangler pages deploy --branch exame
```

- `wrangler pages deploy` **sem argumento** usa `pages_build_output_dir` do `wrangler.jsonc`.
- Rodar **na raiz do projeto** é o que garante que a pasta `functions/` seja enviada.
- Para conferir antes o que vai nas Functions: `npx.cmd wrangler pages functions build --outdir "$env:TEMP\fnbuild"` (o `--outdir` fica fora do repositório).
- Se o `database_id` ainda for o placeholder, o deploy falha ao resolver o binding.
- **Produção × preview:** o domínio raiz só recebe o deployment cujo branch é o
  *production branch*. O projeto vive na branch `exame`, então use
  `--production-branch exame` na criação e `--branch exame` no deploy; caso contrário o
  deploy vai para `exame.e26-2a-cc4a-8f84-61db-8f8b.pages.dev` (preview) e o domínio raiz
  não é atualizado.

### 8.6 Caminho B — Git integration

1. Painel → **Workers & Pages → Create → Pages → Connect to Git** → selecione o fork.
2. **Project name:** `e26-2a-cc4a-8f84-61db-8f8b`.
3. **Root directory:** `E26-2A-CC4A-8F84-61DB-8F8B`
4. **Build command:** *(deixe em branco)*
5. **Build output directory:** `public`
6. Depois do primeiro build, cadastre as duas variáveis em **Settings → Variables and Secrets**.
7. O `database_id` do `wrangler.jsonc` precisa estar correto antes do primeiro build.

O build system do Pages (V2) lê o `wrangler.jsonc` e compila `functions/` automaticamente.

### 8.7 Aviso sobre a `redirect_uri`

A `redirect_uri` é **derivada da origem da requisição** (`new URL("/api/auth/discord/callback", url.origin)`),
tanto no `/authorize` quanto na troca do `code`. Isso garante que as duas sejam byte-a-byte idênticas —
mas exige que a URL cadastrada no Discord Developer Portal corresponda exatamente ao host usado.
Se você acessar o deploy por um domínio customizado, cadastre também esse domínio.

### 8.8 Verificação em produção

```powershell
# 1) a aplicação responde e o D1 está ligado
curl.exe -s https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev/api/status

# 2) login disponível (302) em vez de CONFIG_MISSING (503)
curl.exe -s -o NUL -w "%{http_code}`n" https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev/api/auth/discord

# 3) validação local da entrega (o item 9 deve ficar OK)
cd ..
node validar-local.mjs E26-2A-CC4A-8F84-61DB-8F8B
```

O teste definitivo é **entrar com o Discord** no navegador, criar uma partida e jogar um turno.

---

## 9. Notas de implementação

- **Idempotência da frota:** `fleet_hash` é o sha256 da representação canônica ordenada
  (`kind:row:col:orientation:size`). Reenviar a mesma frota devolve `200` com `idempotent: true`
  sem reescrever nada.
- **Escrita da frota em um único `batch()`:** apagar `ship_cells` → apagar `ships` → inserir 5 navios
  (id determinístico `"<game_id>:<slot>:<kind>"`) → inserir 17 células → `UPDATE game_players.ready`
  → `UPDATE games.status='playing'` condicionado a `COUNT(ready) = 2`.
- **Tiro atômico:** um único `batch()` com claim por `turn_no`; o avanço de turno, a marcação de
  `sunk` e o encerramento por `fleet_destroyed` só acontecem se o `INSERT` do tiro gravou 1 linha.
- **`sessions.last_seen_at`** é atualizado no máximo 1×/hora, em modo *best-effort* (falha ignorada).
- **Rate limit** em `rate_limits` por janela fixa de 60 s; se o banco falhar, a requisição é negada
  (fail closed).

---

## 10. Licença

MIT — ver `LICENSE`.
