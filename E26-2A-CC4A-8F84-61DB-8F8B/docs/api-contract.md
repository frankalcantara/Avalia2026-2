# Contrato de API — Batalha Naval Tático

> **Fonte da verdade:** este documento foi derivado **linha a linha** do código em
> `functions/` e `lib/` (não de memória). Se o código mudar, este arquivo precisa
> ser atualizado junto.
>
> - Chave do projeto: `E26-2A-CC4A-8F84-61DB-8F8B`
> - Stack: Cloudflare Pages Functions + Cloudflare D1 + Discord OAuth2
> - Rotas: 13 caminhos / 14 operações (mais `OPTIONS` global em `/api/*`)
> - `Cache-Control: no-store` em toda resposta JSON
> - Nenhuma rota devolve stack trace, segredo ou a frota do oponente

---

## 0. Convenções globais

### 0.1 Envelope de resposta

Sucesso:

```json
{ "ok": true, "...": "campos específicos da rota" }
```

Erro (sempre este formato, sem exceção):

```json
{
  "ok": false,
  "error": {
    "code": "CODIGO_ESTAVEL",
    "message": "Mensagem em português, sem detalhe interno."
  }
}
```

- `code` é **estável** e deve ser usado pelo frontend para decidir a UI.
- `message` é para exibição ao usuário; pode mudar sem aviso.
- O `code` vem de `new HttpError(code, status, message)` e de `fail(code, status, message)`.

### 0.2 Cabeçalhos de resposta

Toda resposta passa por `functions/_middleware.js`, que adiciona:

```
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
X-Frame-Options: DENY
Strict-Transport-Security: max-age=31536000; includeSubDomains
Permissions-Policy: geolocation=(), microphone=(), camera=()
Content-Security-Policy: default-src 'self'; img-src 'self' https://cdn.discordapp.com data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
```

Respostas JSON (`json()`): `Content-Type: application/json; charset=utf-8` + `Cache-Control: no-store`.
Resposta 204 (`noContent()`): apenas `Cache-Control: no-store` (sem corpo).

### 0.3 Origin / CSRF / OPTIONS

- O middleware valida `Origin` (ou `Referer` como fallback) em **qualquer método mutante** (`POST`, `PUT`, `PATCH`, `DELETE`) sob `/api/*`.
- Ausente ou divergente → `403 ORIGIN_MISMATCH`, antes de chegar ao handler.
- Os handlers mutantes chamam `assertSameOrigin(request)` de novo (defesa em profundidade), então o 403 também aparece mesmo sem middleware.
- `OPTIONS /api/*`:
  - sem `Origin` declarado → `204` com `Allow: GET, POST, OPTIONS`
  - `Origin` declarado e divergente → `403 ORIGIN_MISMATCH`
- **O navegador envia `Origin` automaticamente** em `POST`/`DELETE` same-origin. **Não tente definir `Origin` manualmente** — é header proibido no `fetch`. Basta usar `fetch` same-origin.
- `Referer` funciona como fallback e é enviado pelo navegador (`strict-origin-when-cross-origin` manda a URL completa em same-origin).

### 0.4 Autenticação

- Sessão **opaca**: token aleatório de 32 bytes (43 chars base64url) no cookie `bn_session`; o D1 guarda só `sha256(token)`.
- A identidade (`user_id`) vem **exclusivamente** do cookie. Nenhuma rota lê `userId` do corpo ou da query.
- Rotas autenticadas devolvem `401 UNAUTHENTICATED` sem sessão válida.
- `GET /api/games/:id` e as rotas de partida devolvem `404 GAME_NOT_FOUND` para **não participante** (não 403), para não confirmar a existência da partida.

### 0.5 Cookies

| Cookie | Atributos | Conteúdo | Legível por JS? |
| --- | --- | --- | --- |
| `bn_session` | `Path=/; HttpOnly; SameSite=Lax; Max-Age=604800` (+`Secure` em HTTPS) | token opaco de sessão | **Não** (`HttpOnly`) |
| `bn_oauth` | `Path=/; HttpOnly; SameSite=Lax; Max-Age=600` (+`Secure` em HTTPS) | `state` do OAuth | **Não** (`HttpOnly`) |

- `Max-Age` da sessão = `7 * 24 * 60 * 60` segundos.
- `Max-Age` do `bn_oauth` = `10 * 60` segundos.
- `Secure` só é adicionado quando a URL da requisição é `https:` (permite teste local em `http://localhost`).
- **O frontend não consegue ler nenhum dos dois cookies.** Para saber se está logado, chame `GET /api/me` e trate `401`.
- O navegador envia o cookie automaticamente em same-origin se o `fetch` usar `credentials: "same-origin"` (padrão moderno) ou `"include"`.

### 0.6 Rate limits

Janela **fixa**, alinhada a múltiplos do tamanho da janela em epoch; persistida em `rate_limits`. Em falha do banco, **nega** (fail closed).

| Rota | Bucket | Limite | Janela | Resposta ao exceder |
| --- | --- | --- | --- | --- |
| `POST /api/games` | `games:create:<user_id>` | 10 | 60 s | `429 RATE_LIMITED` |
| `POST /api/games/join` | `join:<user_id>` | 20 | 60 s | `429 RATE_LIMITED` |
| `POST /api/games/:id/shots` | `shots:<user_id>` | 120 | 60 s | `429 RATE_LIMITED` |
| `GET /api/auth/discord` | `oauth:<CF-Connecting-IP>` ou `oauth:global` | 30 | 60 s | `429 RATE_LIMITED` |

- Não há header `Retry-After` (lacuna — ver §5).
- Em `join` e `shots` o limite é consumido **antes** da validação do corpo/ID; portanto requisições inválidas também contam.
- 120 tiros/min não atrapalha uma partida normal (~40–70 tiros no total).

### 0.7 Códigos de erro globais (podem aparecer em várias rotas)

| `code` | HTTP | Quando |
| --- | --- | --- |
| `ORIGIN_MISMATCH` | 403 | `Origin`/`Referer` ausente ou diferente da origem. |
| `UNAUTHENTICATED` | 401 | Sem cookie de sessão válido. |
| `DB_UNAVAILABLE` | 503 | Binding `DB` ausente/inacessível (`requireDb`). |
| `INVALID_BODY` | 400 | Corpo não é JSON, `Content-Type` não é `application/json`, ou não é objeto. |
| `PAYLOAD_TOO_LARGE` | 413 | Corpo JSON acima de **8192 bytes**. |
| `METHOD_NOT_ALLOWED` | 405 | Método não suportado (`/api/status` e `/api/games/open` implementam explicitamente). |
| `INTERNAL_ERROR` | 500 | Exceção não tratada (catch-all do `handle`). |

> **Métodos não suportados:** `GET /api/status` e `GET /api/games/open` implementam um
> fallback `onRequest` que devolve o envelope JSON com `METHOD_NOT_ALLOWED` e `Allow: GET`.
> Nas demais rotas o handler é específico por método (`onRequestGet`/`onRequestPost`),
> então um método errado é respondido pelo roteador do Cloudflare Pages (405 sem o
> envelope). O frontend não deve depender do envelope JSON nesse caso.

### 0.8 O que o `fetch` do navegador precisa mandar

- **GET:** nada além do cookie. `fetch("/api/...", { credentials: "same-origin" })`.
- **Mutações (`POST`):**
  ```js
  fetch("/api/games/join", {
    method: "POST",
    credentials: "same-origin",          // envia bn_session
    headers: { "Content-Type": "application/json" }, // obrigatório em join/fleet/shots
    body: JSON.stringify({ code: "ABC234" }),
  });
  ```
- `Content-Type: application/json` é **obrigatório** em `join`, `fleet` e `shots` (o `readJson` rejeita outro tipo com `INVALID_BODY`).
- `POST /api/games` e `POST /api/games/:id/resign` **não exigem corpo** (podem ser chamados sem `body`/`Content-Type`).
- `POST /api/auth/logout` **não exige corpo**.
- Não envie `Origin` manualmente; o navegador cuida disso.

---

## 1. Endpoints

### 1.1 `GET /api/status`

- **Auth:** não.
- **Entrada:** nenhuma.
- **Efeito colateral:** nenhum (apenas `SELECT 1` de sondagem).
- **Status possíveis:** `200`, `405`.

**200**
```json
{
  "ok": true,
  "chave": "E26-2A-CC4A-8F84-61DB-8F8B",
  "projectId": 3,
  "projectTitle": "Batalha Naval Tático",
  "d1Connected": true,
  "version": "1.0.0",
  "serverTimestamp": "2026-12-06T12:00:00.000Z"
}
```
- `d1Connected` é `false` (sem erro) quando o D1 não responde.

**405** (`Allow: GET`)
```json
{ "ok": false, "error": { "code": "METHOD_NOT_ALLOWED", "message": "Método não permitido." } }
```

---

### 1.2 `GET /api/me`

- **Auth:** sim.
- **Entrada:** nenhuma.
- **Status possíveis:** `200`, `401`, `503`, `500`.

**200**
```json
{
  "ok": true,
  "user": {
    "user_id": "123456789012345678",
    "username": "Fulano",
    "avatar": "https://cdn.discordapp.com/avatars/123456789012345678/0123456789abcdef0123456789abcdef.png"
  },
  "stats": { "wins": 3, "losses": 2, "games": 7 }
}
```
- `avatar` pode ser `null` ou a URL padrão do Discord.
- `stats.games` = total de partidas em que o usuário aparece (qualquer status).
- `stats.wins`/`losses` derivam **apenas** de partidas `status='finished'`.

**Erros**
```json
{ "ok": false, "error": { "code": "UNAUTHENTICATED", "message": "Sessão ausente, inválida ou expirada." } }
{ "ok": false, "error": { "code": "DB_UNAVAILABLE", "message": "Banco de dados indisponível." } }
```

---

### 1.3 `GET /api/scoreboard`

- **Auth:** não (público).
- **Query:** `?limit=N` — inteiro `1..50`. Fora disso (ou ausente) usa `10`.
- **Status possíveis:** `200`, `503`, `500`.

**200**
```json
{
  "ok": true,
  "limit": 10,
  "players": [
    {
      "position": 1,
      "user_id": "123456789012345678",
      "username": "Fulano",
      "avatar": null,
      "wins": 5,
      "losses": 1,
      "games": 6
    }
  ]
}
```
- `limit` ecoa o valor efetivamente usado (não o pedido inválido).
- `players` pode ser `[]`.
- Ordenação: `wins DESC, losses ASC, games DESC, user_id ASC`.
- Só entram jogadores com pelo menos uma partida `finished`.

---

### 1.4 `GET /api/games`

- **Auth:** sim.
- **Entrada:** nenhuma.
- **Status possíveis:** `200`, `401`, `503`, `500`.
- **Limite:** no máximo **50** partidas, ordenadas por `updated_at DESC`.
- Inclui partidas em **todos** os status (`waiting`, `placing`, `playing`, `finished`, `abandoned`).

**200**
```json
{
  "ok": true,
  "games": [
    {
      "id": 1,
      "code": "ABC234",
      "status": "playing",
      "youSlot": 0,
      "opponentUsername": "Fulano",
      "yourTurn": true,
      "turnNo": 3,
      "updatedAt": "2026-12-06T12:00:00.000Z"
    }
  ]
}
```
- `opponentUsername`: `string | null` (null quando a partida ainda não tem 2º jogador).
- **Não existe a chave `opponent` nesta rota** (ela só existe em `GET /api/games/:id`).
- `yourTurn` é `false` em `waiting`/`placing` (não há `current_turn`).

---

### 1.5 `GET /api/games/open`

- **Auth:** sim.
- **Entrada:** nenhuma (sem query param).
- **Status possíveis:** `200`, `401`, `405`, `503`, `500`.
- **Efeito:** nenhum (somente leitura).
- Lista no máximo **20** partidas com `status = 'waiting'` que **não** são hospedadas por mim e ainda têm vaga, ordenadas por `created_at DESC`.
- Sem rate limit (GET, resultado pequeno) e sem validação de `Origin` (não é mutação).

**200**
```json
{
  "ok": true,
  "games": [
    {
      "id": 12,
      "code": "ABC234",
      "hostUsername": "Fulano",
      "createdAt": "2026-12-06T18:00:00.000Z"
    }
  ]
}
```
- Cada item tem **exatamente** `id`, `code`, `hostUsername`, `createdAt`.
- **Nunca** inclui `host_id`, `user_id`, avatar, e-mail ou qualquer outra PII.
- `games` pode ser `[]`.
- Partidas `placing`, `playing`, `finished` e `abandoned` **não** aparecem.
- A partida que o próprio chamador hospeda **não** aparece na lista dele.
- `LIMIT` é fixo em 20 (não há `?limit=`).

**Erros**
```json
{ "ok": false, "error": { "code": "UNAUTHENTICATED", "message": "Sessão ausente, inválida ou expirada." } }
{ "ok": false, "error": { "code": "DB_UNAVAILABLE", "message": "Banco de dados indisponível." } }
{ "ok": false, "error": { "code": "METHOD_NOT_ALLOWED", "message": "Método não permitido." } }
```
- `405` traz `Allow: GET` (a rota tem dispatcher `onRequest`).
- Entrar continua sendo `POST /api/games/join` com o `code` — o `join` já é atômico.

---

### 1.6 `POST /api/games`

- **Auth:** sim.
- **CSRF:** exige `Origin` correto.
- **Corpo:** opcional e ignorado (`{}` serve). Se enviar corpo, `Content-Type: application/json`; corpo > 8192 bytes → `413`.
- **Rate limit:** `games:create:<user_id>` — 10/min.
- **Status possíveis:** `201`, `401`, `403`, `413`, `429`, `500`, `503` (`DB_UNAVAILABLE`/`CODE_COLLISION`).
- **Efeito:** cria a partida em `waiting` com o usuário da sessão no slot `0`.

**201**
```json
{
  "ok": true,
  "game": {
    "id": 1,
    "code": "ABC234",
    "status": "waiting",
    "youSlot": 0,
    "createdAt": "2026-12-06T12:00:00.000Z"
  }
}
```
- `code`: 6 caracteres do alfabeto `ABCDEFGHJKLMNPQRSTUVWXYZ23456789` (sem `I`, `O`, `0`, `1`).

**Erros**
```json
{ "ok": false, "error": { "code": "RATE_LIMITED", "message": "Muitas partidas criadas em pouco tempo. Tente novamente em instantes." } }
{ "ok": false, "error": { "code": "CODE_COLLISION", "message": "Não foi possível gerar um código de partida. Tente novamente." } }
```

---

### 1.7 `POST /api/games/join`

- **Auth:** sim.
- **CSRF:** exige `Origin`.
- **Corpo:** `{ "code": "ABC234" }` — `Content-Type: application/json` obrigatório.
  - `code` é `trim()` + `toUpperCase()`; precisa casar `^[A-Z0-9]{6}$` depois disso (então minúsculas são aceitas).
- **Rate limit:** `join:<user_id>` — 20/min.
- **Status possíveis:** `200`, `400`, `401`, `403`, `404`, `409`, `413`, `429`, `500`, `503`.
- **Efeito:** adiciona o usuário no slot `1` e move a partida de `waiting` → `placing`, atomicamente.

**200**
```json
{
  "ok": true,
  "game": { "id": 1, "code": "ABC234", "status": "placing", "youSlot": 1 }
}
```

**Erros**
```json
{ "ok": false, "error": { "code": "INVALID_CODE", "message": "Código de partida inválido." } }
{ "ok": false, "error": { "code": "GAME_NOT_FOUND", "message": "Partida não encontrada." } }
{ "ok": false, "error": { "code": "SELF_JOIN", "message": "Você já está nesta partida." } }
{ "ok": false, "error": { "code": "GAME_NOT_JOINABLE", "message": "Esta partida não está mais aceitando jogadores." } }
{ "ok": false, "error": { "code": "GAME_FULL", "message": "A partida já está cheia." } }
{ "ok": false, "error": { "code": "RATE_LIMITED", "message": "Muitas tentativas de entrada. Tente novamente em instantes." } }
```
- `GAME_FULL` cobre a corrida de dois jogadores entrando ao mesmo tempo (violação de `UNIQUE(game_id, slot)`).

---

### 1.8 `GET /api/games/:id`

- **Auth:** sim, **e** o usuário precisa ser participante.
- **Parâmetro:** `:id` inteiro positivo canônico (`/^[1-9][0-9]{0,14}$/`). Qualquer outra coisa → `404`.
- **Status possíveis:** `200`, `401`, `404`, `503`, `500`.
- **Não participante:** `404 GAME_NOT_FOUND` (não confirma existência).

**200**
```json
{
  "ok": true,
  "game": {
    "id": 1,
    "code": "ABC234",
    "status": "playing",
    "youSlot": 0,
    "yourTurn": true,
    "turnNo": 3,
    "winnerId": null,
    "finishReason": null,
    "startedAt": "2026-12-06T12:00:00.000Z",
    "finishedAt": null,
    "updatedAt": "2026-12-06T12:05:00.000Z"
  },
  "you": {
    "ready": true,
    "ships": [
      { "kind": "porta_avioes", "size": 5, "row": 0, "col": 0, "orientation": "H", "sunk": false },
      { "kind": "encouracado",  "size": 4, "row": 1, "col": 0, "orientation": "H", "sunk": false },
      { "kind": "cruzador",     "size": 3, "row": 2, "col": 0, "orientation": "H", "sunk": false },
      { "kind": "submarino",    "size": 3, "row": 3, "col": 0, "orientation": "H", "sunk": false },
      { "kind": "destroyer",    "size": 2, "row": 4, "col": 0, "orientation": "H", "sunk": false }
    ]
  },
  "opponent": {
    "username": "Fulano",
    "ready": true,
    "shipsRemaining": 5
  },
  "yourShots": [
    { "row": 9, "col": 0, "result": "agua", "turnNo": 0 },
    { "row": 5, "col": 0, "result": "acerto", "turnNo": 2 }
  ],
  "incomingShots": [
    { "row": 0, "col": 0, "result": "acerto", "turnNo": 1 }
  ]
}
```

- `game.status`: `waiting | placing | playing | finished | abandoned`.
- `game.winnerId`: `string | null` (user_id do vencedor).
- `game.finishReason`: `fleet_destroyed | resign | abandoned | null`.
- `game.startedAt`/`finishedAt`: ISO string ou `null`.
- `you.ships`: **somente a própria frota**; `sunk` é booleano.
- `opponent`: `null` quando ainda não há 2º jogador; senão objeto com `username`, `ready` e **apenas** `shipsRemaining` (contagem agregada de navios não afundados).
- `yourShots`: tiros que **eu** disparei (coordenadas no tabuleiro do oponente).
- `incomingShots`: tiros que **o oponente** disparou em mim (coordenadas no meu tabuleiro).
- Em uma partida de 2 jogadores, `yourShots` + `incomingShots` = histórico completo de tiros.

**Erro**
```json
{ "ok": false, "error": { "code": "GAME_NOT_FOUND", "message": "Partida não encontrada." } }
```

---

### 1.9 `POST /api/games/:id/fleet`

- **Auth:** sim, participante.
- **CSRF:** exige `Origin`.
- **Corpo:** `Content-Type: application/json` obrigatório.
  - Estrutura: `{ "ships": [ ...exatamente 5 itens... ] }`
  - Cada item: `{ "kind": string, "row": int 0..9, "col": int 0..9, "orientation": "H"|"V" }`
  - `size` **não** deve ser enviado; se vier, é **ignorado** (o servidor deriva de `SHIP_SIZES`).
  - Nomes de `kind` e tamanhos (fixos no servidor):
    `porta_avioes=5`, `encouracado=4`, `cruzador=3`, `submarino=3`, `destroyer=2` → **17 células**.
  - `H` cresce em `col`; `V` cresce em `row`.
- **Status possíveis:** `200`, `400`, `401`, `403`, `404`, `409`, `413`, `500`, `503`.
- **Efeito:** substitui a frota do jogador e marca `ready=1`. Quando **os dois** ficam `ready`, a partida vira `playing` com `current_turn = host` e `turn_no = 0`.

**200 (envio normal)**
```json
{
  "ok": true,
  "ready": true,
  "idempotent": false,
  "game": { "id": 1, "status": "playing", "yourTurn": true, "turnNo": 0 },
  "ships": [
    { "kind": "porta_avioes", "size": 5, "row": 0, "col": 0, "orientation": "H" },
    { "kind": "encouracado",  "size": 4, "row": 1, "col": 0, "orientation": "H" },
    { "kind": "cruzador",     "size": 3, "row": 2, "col": 0, "orientation": "H" },
    { "kind": "submarino",    "size": 3, "row": 3, "col": 0, "orientation": "H" },
    { "kind": "destroyer",    "size": 2, "row": 4, "col": 0, "orientation": "H" }
  ],
  "cells": 17
}
```

**200 (reenvio idempotente — mesma frota e já `ready`)**
```json
{
  "ok": true,
  "ready": true,
  "idempotent": true,
  "game": { "id": 1, "status": "placing" },
  "ships": [
    { "kind": "porta_avioes", "size": 5, "row": 0, "col": 0, "orientation": "H" },
    { "kind": "encouracado",  "size": 4, "row": 1, "col": 0, "orientation": "H" },
    { "kind": "cruzador",     "size": 3, "row": 2, "col": 0, "orientation": "H" },
    { "kind": "submarino",    "size": 3, "row": 3, "col": 0, "orientation": "H" },
    { "kind": "destroyer",    "size": 2, "row": 4, "col": 0, "orientation": "H" }
  ]
}
```
> Atenção: a variante idempotente **não** devolve `cells`, `yourTurn` nem `turnNo` — só `game.id` e `game.status`. Não dependa de `cells` na resposta para avançar a UI.

**Erros de validação (todos `400`, exceto overlap `409`)**

| `code` | HTTP | `message` |
| --- | --- | --- |
| `FLEET_INVALID_BODY` | 400 | `Formato de frota inválido.` / `Frota inconsistente.` |
| `FLEET_INCOMPLETE` | 400 | `A frota deve conter exatamente 5 navios.` |
| `FLEET_DUPLICATE_KIND` | 400 | `Há tipos de navio repetidos na frota.` |
| `FLEET_BAD_KIND` | 400 | `Tipo de navio desconhecido.` |
| `FLEET_BAD_ORIENTATION` | 400 | `Orientação deve ser 'H' ou 'V'.` |
| `INVALID_COORDINATES` | 400 | `Coordenadas devem ser inteiros de 0 a 9.` |
| `FLEET_OUT_OF_BOUNDS` | 400 | `Navio posicionado fora dos limites do tabuleiro.` |
| `FLEET_OVERLAP` | 409 | `Navios não podem se sobrepor.` |

**Outros erros**
```json
{ "ok": false, "error": { "code": "GAME_NOT_FOUND", "message": "Partida não encontrada." } }
{ "ok": false, "error": { "code": "FLEET_LOCKED", "message": "A frota já foi travada nesta partida." } }
```
- `FLEET_LOCKED` (409) quando `status` já é `playing`, `finished` ou `abandoned`.

---

### 1.10 `POST /api/games/:id/shots`

- **Auth:** sim, participante **e** precisa ser a vez do jogador.
- **CSRF:** exige `Origin`.
- **Corpo:** `{ "row": 4, "col": 4 }` — `Content-Type: application/json` obrigatório.
  - `row`/`col` precisam ser **inteiros** `0..9` (string, float, booleano → `400`).
- **Rate limit:** `shots:<user_id>` — 120/min.
- **Status possíveis:** `200`, `400`, `401`, `403`, `404`, `409`, `413`, `429`, `500`, `503`.
- **Efeito:** grava o tiro, calcula o resultado no servidor, alterna o turno e, se a frota do oponente foi totalmente destruída, encerra a partida.

**200**
```json
{
  "ok": true,
  "shot": { "row": 4, "col": 4, "result": "afundado", "display": "Navio afundado" },
  "game": {
    "id": 1,
    "status": "finished",
    "yourTurn": false,
    "turnNo": 7,
    "shipsRemaining": 0,
    "winnerId": "123456789012345678",
    "finishedAt": "2026-12-06T12:10:00.000Z"
  }
}
```
- `shot.result`: `"agua" | "acerto" | "afundado"`.
- `shot.display`: `"Água" | "Acerto" | "Navio afundado"`.
- `game.shipsRemaining` = navios **do oponente** ainda não afundados.
- `game.winnerId`/`finishedAt` são `null` enquanto a partida não termina.

**Erros**
```json
{ "ok": false, "error": { "code": "GAME_NOT_FOUND", "message": "Partida não encontrada." } }
{ "ok": false, "error": { "code": "GAME_FINISHED", "message": "A partida já foi encerrada." } }
{ "ok": false, "error": { "code": "INVALID_STATE", "message": "A partida ainda não está em fase de combate." } }
{ "ok": false, "error": { "code": "NOT_YOUR_TURN", "message": "Não é a sua vez." } }
{ "ok": false, "error": { "code": "INVALID_COORDINATES", "message": "Coordenadas devem ser inteiros de 0 a 9." } }
{ "ok": false, "error": { "code": "DUPLICATE_SHOT", "message": "Esta coordenada já foi atingida." } }
{ "ok": false, "error": { "code": "RATE_LIMITED", "message": "Muitos disparos em pouco tempo. Aguarde alguns segundos." } }
```
- `INVALID_STATE` também cobre `"Partida sem oponente."`, `"Estado da partida inconsistente."` e `"A partida não está em fase de combate."` (mesma família de código).

---

### 1.11 `POST /api/games/:id/resign`

- **Auth:** sim, participante.
- **CSRF:** exige `Origin`.
- **Corpo:** **nenhum** (não é lido).
- **Status possíveis:** `200`, `401`, `403`, `404`, `409`, `500`, `503`.
- **Efeito por estado:**
  - `waiting` (sem oponente) → `status='abandoned'`, `winnerId=null`, `finishReason='abandoned'`. **Não conta no placar.**
  - `placing` / `playing` (com oponente) → `status='finished'`, `winnerId` = oponente, `finishReason='resign'`. Conta no placar.

**200**
```json
{
  "ok": true,
  "game": {
    "id": 1,
    "status": "finished",
    "winnerId": "123456789012345678",
    "finishReason": "resign",
    "finishedAt": "2026-12-06T12:10:00.000Z"
  }
}
```
Em `waiting`:
```json
{
  "ok": true,
  "game": {
    "id": 1,
    "status": "abandoned",
    "winnerId": null,
    "finishReason": "abandoned",
    "finishedAt": "2026-12-06T12:10:00.000Z"
  }
}
```

**Erros**
```json
{ "ok": false, "error": { "code": "GAME_NOT_FOUND", "message": "Partida não encontrada." } }
{ "ok": false, "error": { "code": "GAME_FINISHED", "message": "A partida já foi encerrada." } }
```

---

### 1.12 `GET /api/auth/discord`

- **Auth:** não.
- **Entrada:** nenhuma.
- **Rate limit:** `oauth:<CF-Connecting-IP>` (fallback `oauth:global`) — 30/min.
- **Status possíveis:** `302`, `429`, `503`, `500`.
- **Efeito:** gera `state`, grava `sha256(state)` em `oauth_states` (10 min), define o cookie `bn_oauth` e redireciona ao consentimento do Discord.

**302**
```
Location: https://discord.com/api/oauth2/authorize?client_id=...&redirect_uri=<origin>/api/auth/discord/callback&response_type=code&scope=identify&state=<43 chars>&prompt=consent
Set-Cookie: bn_oauth=<state>; Path=/; HttpOnly; SameSite=Lax; Max-Age=600[; Secure]
Cache-Control: no-store
```
- **Não é JSON.** É um redirecionamento — use navegação de página (`window.location.href`), não `fetch`.

**Erros (JSON)**
```json
{ "ok": false, "error": { "code": "CONFIG_MISSING", "message": "Login indisponível no momento." } }
{ "ok": false, "error": { "code": "RATE_LIMITED", "message": "Muitas tentativas de login. Tente novamente em instantes." } }
{ "ok": false, "error": { "code": "DB_UNAVAILABLE", "message": "Banco de dados indisponível." } }
```

---

### 1.13 `GET /api/auth/discord/callback`

- **Auth:** não (o `state` é a prova).
- **Query esperada:** `?code=...&state=...` (ou `?error=...`).
- **Cookies:** lê `bn_oauth` e **sempre** o limpa.
- **Status possíveis:** `302` (todos os caminhos normais) e, teoricamente, `500 INTERNAL_ERROR`.
- **Efeito:** valida `state` (cookie + D1, uso único), troca o `code` no Discord, importa `user_id`/`username`/`avatar`, cria sessão.

**302 — sucesso**
```
Location: <origin>/
Set-Cookie: bn_session=<token>; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800[; Secure]
Set-Cookie: bn_oauth=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0[; Secure]
```

**302 — falha**
```
Location: <origin>/?auth_error=<reason>
Set-Cookie: bn_oauth=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0[; Secure]
```
`reason` possíveis:

| `auth_error` | Significado |
| --- | --- |
| `state_invalid` | `state` ausente, divergente do cookie, expirado, já usado ou malformado. |
| `auth_failed` | Discord recusou o `code`, `/users/@me` falhou, `id` inválido, ou o usuário negou. |
| `unavailable` | D1 indisponível, `DISCORD_CLIENT_ID`/`DISCORD_CLIENT_SECRET` ausentes, ou falha ao gravar usuário/sessão. |

- **Nunca devolve JSON de erro** nos caminhos normais; o erro vem por query string em `/`.
- O cookie `bn_oauth` é limpo **em todos** os caminhos, inclusive quando o D1 falha.

---

### 1.14 `POST /api/auth/logout`

- **Auth:** não exige sessão válida (apenas limpa o que houver).
- **CSRF:** exige `Origin`.
- **Corpo:** nenhum.
- **Status possíveis:** `204`, `403`, `500`, `503`.
- **Efeito:** apaga a linha da sessão em `sessions` (revogação real) e limpa o cookie.

**204**
```
Set-Cookie: bn_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0[; Secure]
Cache-Control: no-store
```
- **Sem corpo.**

**Erros (JSON)**
```json
{ "ok": false, "error": { "code": "ORIGIN_MISMATCH", "message": "Origem da requisição não permitida." } }
{ "ok": false, "error": { "code": "DB_UNAVAILABLE", "message": "Banco de dados indisponível." } }
```

---

## 2. Regras de negócio observáveis pelo cliente

### 2.1 Frota

- Exatamente **5 navios**, sem tipos repetidos, sem sobreposição.
- Tamanhos fixos: `porta_avioes=5`, `encouracado=4`, `cruzador=3`, `submarino=3`, `destroyer=2` → **17 células**.
- `row`/`col` inteiros `0..9`.
- `H` ocupa `col, col+1, ...`; `V` ocupa `row, row+1, ...`.
- Navio que ultrapassa a borda → `FLEET_OUT_OF_BOUNDS`.
- `size` enviado pelo cliente é ignorado.
- Reenvio idempotente: mesma frota + já `ready` → `200` com `idempotent: true` (só em `waiting`/`placing`).
- Depois de `playing`/`finished`/`abandoned`, qualquer envio → `409 FLEET_LOCKED`.

### 2.2 Início da partida

- Host cria em `waiting` (slot 0).
- Convidado entra por código → `placing` (slot 1).
- Cada jogador envia a frota (fica `ready`).
- Quando **os dois** estão `ready`, a partida vira `playing`, `current_turn = host_id` (host **sempre** começa), `turn_no = 0`, `started_at` preenchido.
- A transição acontece no batch do **segundo** jogador que ficou pronto.

### 2.3 Turnos

- **O turno alterna sempre.** Acerto **não** dá tiro extra.
- Um tiro válido incrementa `turn_no` em 1 e passa `current_turn` para o oponente.
- Só o jogador da vez pode atirar (`NOT_YOUR_TURN` caso contrário).
- Coordenada já atingida (naquele alvo) → `DUPLICATE_SHOT`.

### 2.4 Resultado do tiro

Calculado **somente** no servidor:

| Situação | `result` | `display` |
| --- | --- | --- |
| Célula sem navio | `agua` | `Água` |
| Célula com navio, mas o navio ainda tem células livres | `acerto` | `Acerto` |
| Última célula livre do navio atingida | `afundado` | `Navio afundado` |

- O cliente **nunca** recebe `ship_id` nem a lista de células do oponente.

### 2.5 Fim de partida

- Quando todos os navios do alvo estão `sunk`: `status='finished'`, `winner_id` = atirador, `finish_reason='fleet_destroyed'`, `current_turn=NULL`, `finished_at` preenchido.
- `resign`: ver §1.11.
- `abandoned` **não** conta no placar (placar e `me.stats` filtram `status='finished'`).

### 2.6 Máquina de estados

```
waiting ──(2º jogador entra)──> placing ──(2 frotas ready)──> playing ──(frota destruída)──> finished
   │                               │                              │
   └───────────────(resign)────────┴──────────(resign)────────────┴──> finished (resign)
   └──(resign sem oponente)──> abandoned
```

---

## 3. O que o cliente NUNCA recebe

- A frota do oponente: nem `ships`, nem `ship_cells`, nem coordenadas de navios alheios.
- `ship_id` em qualquer resposta (é usado só internamente).
- `fleet_hash`, `token_hash`, tokens de sessão/state, segredos.
- Posições de navios do oponente deduzidas por qualquer campo — o único dado alheio é `opponent.shipsRemaining` (contagem agregada) e `opponent.ready`/`username`.
- Em `GET /api/games` não existe objeto `opponent`; só `opponentUsername`.

O que **é** exposto e é legítimo:
- A própria frota (`you.ships`) com `sunk`.
- `yourShots` (onde eu atirei) e `incomingShots` (onde atiraram em mim) com `result`/`turnNo`.
- `winnerId` (user_id do vencedor) — ponteiro, não frota.

---

## 4. Receitas para o frontend

### 4.1 Fluxo de login

```js
// 1. Iniciar o OAuth: navegação de página (NÃO fetch — é 302 para discord.com)
window.location.href = "/api/auth/discord";

// 2. O Discord volta para /api/auth/discord/callback?code=...&state=...
//    O servidor responde 302:
//      sucesso -> Location: /
//      falha   -> Location: /?auth_error=<state_invalid|auth_failed|unavailable>

// 3. Ao carregar a página, descobrir se há sessão:
const res = await fetch("/api/me", { credentials: "same-origin" });
if (res.status === 401) {
  // mostrar tela de login
} else if (res.ok) {
  const { user, stats } = await res.json();
}

// 4. Ler ?auth_error= da URL para mostrar a mensagem de falha.

// 5. Logout:
await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
window.location.reload();
```

> `GET /api/me` é a única forma confiável de saber se está logado: os cookies são `HttpOnly`.

### 4.2 Criar partida e entrar por código

```js
// Host — corpo opcional
const created = await fetch("/api/games", {
  method: "POST",
  credentials: "same-origin",
  headers: { "Content-Type": "application/json" },
  body: "{}",
});
const { game } = await created.json();   // 201
// Mostrar game.code (ex.: "ABC234") para o outro jogador

// Convidado
const joined = await fetch("/api/games/join", {
  method: "POST",
  credentials: "same-origin",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ code: "ABC234" }),
});
const joinBody = await joined.json();     // 200 -> game.status === "placing"
```
Trate: `404 GAME_NOT_FOUND`, `409 SELF_JOIN`, `409 GAME_NOT_JOINABLE`, `409 GAME_FULL`, `429 RATE_LIMITED`.

### 4.3 Enviar frota (payload exato)

```js
const fleet = {
  ships: [
    { kind: "porta_avioes", row: 0, col: 0, orientation: "H" },
    { kind: "encouracado",  row: 1, col: 0, orientation: "H" },
    { kind: "cruzador",     row: 2, col: 0, orientation: "H" },
    { kind: "submarino",    row: 3, col: 0, orientation: "H" },
    { kind: "destroyer",    row: 4, col: 0, orientation: "H" },
  ],
};

const res = await fetch(`/api/games/${gameId}/fleet`, {
  method: "POST",
  credentials: "same-origin",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(fleet),
});
```
- `size` não vai no payload.
- A resposta normal traz `cells: 17`; a idempotente **não** traz `cells` — não dependa disso.
- Após o 2º jogador enviar, a partida vira `playing`; recarregue o estado com `GET /api/games/:id`.

### 4.4 Disparar

```js
const res = await fetch(`/api/games/${gameId}/shots`, {
  method: "POST",
  credentials: "same-origin",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ row: 4, col: 4 }),
});
const body = await res.json();
// 200 -> body.shot.result ∈ {"agua","acerto","afundado"}
//        body.game.status, body.game.yourTurn, body.game.shipsRemaining
```
- Bloqueie o clique enquanto o `fetch` está em andamento (evita `NOT_YOUR_TURN`/`DUPLICATE_SHOT` por duplo clique).
- Trate `409 NOT_YOUR_TURN`, `409 DUPLICATE_SHOT`, `409 GAME_FINISHED`, `429 RATE_LIMITED`.

### 4.5 Polling do estado

- **Rota:** `GET /api/games/:id` (é a única que traz o estado pessoal completo).
- **Frequência razoável:** a cada **3–4 s** enquanto `status ∈ {waiting, placing, playing}`. Pare ao chegar em `finished`/`abandoned`.
- **O que comparar para detectar mudança:**
  - `game.turnNo` (muda a cada tiro válido)
  - `game.status` (transições `waiting→placing→playing→finished`)
  - `game.updatedAt`
  - `opponent !== null` (detecta o convidado entrando)
  - `yourShots.length + incomingShots.length` (detecta tiros novos)
  - `game.yourTurn`
- Não use `GET /api/games` para polling de uma partida (é lista, capada em 50 e sem detalhe de frota/tiros).
- Não há SSE/WebSocket; polling é o mecanismo disponível.

### 4.6 Abandonar

```js
const res = await fetch(`/api/games/${gameId}/resign`, {
  method: "POST",
  credentials: "same-origin",
});
const { game } = await res.json();
// waiting            -> game.status === "abandoned", winnerId === null
// placing | playing  -> game.status === "finished",  winnerId === <oponente>
```
- Confirme com o usuário: em `placing`/`playing`, desistir dá a vitória ao oponente.
- Trate `409 GAME_FINISHED` se a partida já tiver terminado.

---

## 5. Lacunas do backend

> O `frontend-developer` **não pode inventar endpoints**. O que não está abaixo não existe.

### 5.1 Outras lacunas

| Lacuna | Impacto no frontend | Menor adição possível |
| --- | --- | --- |
| Não há `GET /api/games/by-code/:code` | Não é possível pré-visualizar uma partida (host, status) antes de entrar | Rota de leitura por código, retornando só `{status, hostUsername, joinable}` |
| Não há como cancelar uma partida em `placing` sem perder | Desistir em `placing` dá vitória ao oponente | `POST /api/games/:id/leave` neutro (remove o jogador e volta a `waiting`/`abandoned` sem vencedor) |
| `GET /api/games` capado em 50, sem paginação | Histórico longo fica invisível | `?cursor=`/`?offset=` ou `?status=` |
| Sem `Retry-After` no `429` | UI não sabe quanto esperar | Header `Retry-After: <segundos>` |
| Sem SSE/WebSocket | Só polling | `GET /api/games/:id/events` (SSE) |
| Sem `GET /api/meta/fleet` | O cliente precisa duplicar `SHIP_SIZES`/kinds | Rota estática com `[{kind,size}]` e `boardSize` |
| Sem validação "dry-run" de frota | Só descobre erro enviando (que grava) | `POST /api/games/:id/fleet/validate` sem escrita |
| Sem rota de revanche | Após `finished`, só criar outra partida | `POST /api/games/:id/rematch` |
| Sem espectador | Só os 2 jogadores veem a partida | Rota de espectador com projeção reduzida |
| `GET /api/games/:id` devolve a própria frota + todos os tiros a cada poll | Payload maior que o necessário para polling | Rota leve `GET /api/games/:id/state` só com `{status,turnNo,yourTurn,...}` |
| Não há ETag/`Last-Modified` | Polling sempre transfere o corpo inteiro | `ETag` + `If-None-Match` → `304` |
| Sem rota de atualização de perfil | `username`/`avatar` só mudam via novo login OAuth | `POST /api/me/refresh` |

> Observação: em partidas de 2 jogadores, `yourShots` + `incomingShots` cobrem **todo** o histórico de tiros; não falta rota de histórico.

---

## 6. Apêndice — códigos de erro por rota

| Rota | Códigos possíveis |
| --- | --- |
| `GET /api/status` | `METHOD_NOT_ALLOWED` |
| `GET /api/me` | `UNAUTHENTICATED`, `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `GET /api/scoreboard` | `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `GET /api/games` | `UNAUTHENTICATED`, `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `GET /api/games/open` | `UNAUTHENTICATED`, `METHOD_NOT_ALLOWED`, `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `POST /api/games` | `ORIGIN_MISMATCH`, `UNAUTHENTICATED`, `PAYLOAD_TOO_LARGE`, `RATE_LIMITED`, `CODE_COLLISION`, `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `POST /api/games/join` | `ORIGIN_MISMATCH`, `UNAUTHENTICATED`, `RATE_LIMITED`, `INVALID_BODY`, `PAYLOAD_TOO_LARGE`, `INVALID_CODE`, `GAME_NOT_FOUND`, `SELF_JOIN`, `GAME_NOT_JOINABLE`, `GAME_FULL`, `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `GET /api/games/:id` | `UNAUTHENTICATED`, `GAME_NOT_FOUND`, `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `POST /api/games/:id/fleet` | `ORIGIN_MISMATCH`, `UNAUTHENTICATED`, `GAME_NOT_FOUND`, `INVALID_BODY`, `PAYLOAD_TOO_LARGE`, `FLEET_INVALID_BODY`, `FLEET_INCOMPLETE`, `FLEET_DUPLICATE_KIND`, `FLEET_BAD_KIND`, `FLEET_BAD_ORIENTATION`, `INVALID_COORDINATES`, `FLEET_OUT_OF_BOUNDS`, `FLEET_OVERLAP`, `FLEET_LOCKED`, `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `POST /api/games/:id/shots` | `ORIGIN_MISMATCH`, `UNAUTHENTICATED`, `RATE_LIMITED`, `GAME_NOT_FOUND`, `GAME_FINISHED`, `INVALID_STATE`, `NOT_YOUR_TURN`, `INVALID_BODY`, `PAYLOAD_TOO_LARGE`, `INVALID_COORDINATES`, `DUPLICATE_SHOT`, `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `POST /api/games/:id/resign` | `ORIGIN_MISMATCH`, `UNAUTHENTICATED`, `GAME_NOT_FOUND`, `GAME_FINISHED`, `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `GET /api/auth/discord` | `CONFIG_MISSING`, `RATE_LIMITED`, `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `GET /api/auth/discord/callback` | (302 com `?auth_error=`); `INTERNAL_ERROR` apenas em falha inesperada |
| `POST /api/auth/logout` | `ORIGIN_MISMATCH`, `DB_UNAVAILABLE`, `INTERNAL_ERROR` |
| `OPTIONS /api/*` | `ORIGIN_MISMATCH` (somente se `Origin` declarado e divergente) |
