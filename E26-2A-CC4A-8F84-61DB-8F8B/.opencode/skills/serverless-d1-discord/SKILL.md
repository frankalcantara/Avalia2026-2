---
name: serverless-d1-discord
description: Arquitetura e implementação do backend do Batalha Naval Tático em Cloudflare Pages Functions, Cloudflare D1 e Discord OAuth2, com validação server-side e ocultação da matriz do oponente.
---

# Skill: Serverless Cloudflare Functions + D1 + Discord OAuth2

## Quando usar

Use esta skill ao modelar o banco D1, criar/alterar endpoints em `functions/`,
implementar o OAuth2 do Discord ou revisar as regras de negócio do jogo.

## Princípios

1. **O servidor é a única fonte de verdade.** Posicionamento, turnos, tiros,
   resultado e placar são calculados e validados em `functions/`.
2. **Nunca enviar a matriz do oponente ao cliente.** O cliente recebe apenas o
   próprio tabuleiro, o histórico permitido e o resultado de cada disparo
   (`agua`, `acerto`, `afundado`).
3. **Identidade só da sessão.** O `user_id` vem exclusivamente do cookie de
   sessão, nunca de `body.userId` ou de query string.
4. **Queries parametrizadas.** Sempre `env.DB.prepare("... ?").bind(...)`;
   nunca interpolar entrada do usuário em SQL.
5. **Respostas mínimas.** Não retornar IDs internos de navio, posições não
   reveladas, segredos ou stack traces.
6. **Envelope único.** Sucesso `{ "ok": true, ... }`; erro
   `{ "ok": false, "error": { "code", "message" } }`. Toda resposta JSON leva
   `Cache-Control: no-store`.

## Sessão opaca (não é HMAC)

A sessão **não é assinada com HMAC** e **não existe `SESSION_SECRET`**. O
mecanismo é:

1. `randomToken(32)` gera 32 bytes aleatórios -> token base64url de 43 chars.
2. O token bruto vai **somente** no cookie `bn_session` (`HttpOnly; Secure;
   SameSite=Lax; Max-Age=...`).
3. O D1 guarda **apenas** `sha256(token)` em `sessions.token_hash` (hex).
4. Cada requisição recalcula o hash, busca a linha, exige
   `revoked_at IS NULL AND expires_at > agora`.
5. Revogar = `DELETE FROM sessions WHERE token_hash = ?` (logout real).

Consequências: um vazamento do D1 não expõe tokens utilizáveis; não há segredo
de assinatura para vazar; a entropia de 256 bits é a garantia.

O `state` do OAuth segue o mesmo padrão: `oauth_states.state_hash` guarda só o
`sha256(state)`, o state bruto vai no cookie `bn_oauth`, e o consumo é atômico e
de uso único (`UPDATE ... SET consumed_at = ? WHERE state_hash = ? AND
consumed_at IS NULL AND expires_at > ?`).

## Tabelas reais (migrations/0001_init.sql + 0002_game.sql)

- `discord_users(user_id PK, username, avatar, updated_at)` — perfil importado do
  `/users/@me` (`id`, `username`/`global_name`, `avatar`).
- `project_records(id PK, user_id, username, chave_projeto, conteudo, created_at)`
  — registro do projeto (não é identidade de jogo).
- `sessions(token_hash PK, user_id FK, created_at, expires_at, last_seen_at,
  revoked_at, user_agent)`.
- `oauth_states(state_hash PK, created_at, expires_at, consumed_at, redirect_to)`.
- `games(id PK, code UNIQUE, status CHECK(waiting|placing|playing|finished|
  abandoned), host_id FK, current_turn FK, turn_no CHECK(>=0), winner_id FK,
  finish_reason CHECK(fleet_destroyed|resign|abandoned|NULL), created_at,
  updated_at, started_at, finished_at)`.
- `game_players(game_id FK, user_id FK, slot CHECK(0|1), ready CHECK(0|1),
  fleet_hash, joined_at, ready_at, PK(game_id,user_id), UNIQUE(game_id,slot))`.
- `ships(id TEXT PK "<game_id>:<slot>:<kind>", game_id FK, owner_id FK,
  slot CHECK(0|1), kind CHECK(...), size CHECK(2..5), row/col CHECK(0..9),
  orientation CHECK(H|V), sunk CHECK(0|1), sunk_at,
  UNIQUE(game_id,owner_id,kind))`.
- `ship_cells(game_id FK, owner_id FK, ship_id FK, row/col CHECK(0..9),
  PK(ship_id,row,col), UNIQUE(game_id,owner_id,row,col))` — a UNIQUE é a garantia
  física de ausência de sobreposição.
- `shots(id PK, game_id FK, shooter_id FK, target_id FK, row/col CHECK(0..9),
  result CHECK(agua|acerto|afundado), ship_id FK, turn_no CHECK(>=0), created_at,
  UNIQUE(game_id,target_id,row,col))` — a UNIQUE impede tiro repetido mesmo sob
  concorrência.
- `rate_limits(bucket PK, window_start, count)` — janela fixa por bucket textual
  (ex.: `games:create:<user_id>`, `shots:<user_id>`, `join:<user_id>`,
  `oauth:<ip>`).

Índices relevantes: `idx_sessions_user`, `idx_sessions_expires`,
`idx_oauth_states_expires`, `idx_games_status_updated`,
`idx_games_status_finished`, `idx_game_players_user`, `idx_ships_game_owner`,
`idx_ship_cells_lookup`, `idx_shots_game_shooter`, `idx_shots_game_target`.

## Máquina de estados da partida

```
waiting -> placing -> playing -> finished
      \        \          \
       `--------`----------`-> abandoned
```

- `waiting`: host criou; aguarda 2º jogador. `resign` aqui -> `abandoned`
  (`winner_id = NULL`, `finish_reason = 'abandoned'`, **não** conta no placar).
- `placing`: os dois entraram; cada um envia a frota. Escrita de frota permitida
  apenas em `waiting`/`placing` (cada statement é condicionado ao estado).
- `playing`: as duas frotas estão prontas; `current_turn` alterna por tiro válido.
- `finished`: frota destruída (`fleet_destroyed`) ou desistência (`resign`).
- `abandoned`: partida sem oponente encerrada pelo host. Não entra no placar.

## Contratos de API

| Rota | Método | Função |
| --- | --- | --- |
| `/api/status` | GET | Healthcheck (`d1Connected`); nunca expõe segredo. `POST`/outros -> `405`. |
| `/api/auth/discord` | GET | Gera state, grava `oauth_states`, redireciona com `scope=identify`. |
| `/api/auth/discord/callback` | GET | Valida state (cookie + D1), troca `code`, importa `user_id/username/avatar`, cria sessão. Sempre limpa `bn_oauth`. |
| `/api/auth/logout` | POST | `DELETE` da sessão (revogação real) e limpa o cookie. |
| `/api/me` | GET | `{ user: { user_id, username, avatar }, stats }`. |
| `/api/games` | GET | Lista partidas do jogador; cada item tem `opponentUsername` (string\|null). |
| `/api/games` | POST | Cria partida (`waiting`), rate limit `games:create:<id>`. |
| `/api/games/open` | GET | Lobby: até 20 partidas `waiting` que **não** hospedo; só `id`, `code`, `hostUsername`, `createdAt`. |
| `/api/games/join` | POST | Entra pelo `code`; rate limit `join:<id>`; corrida de slot -> `409 GAME_FULL`. |
| `/api/games/:id` | GET | Detalhe permitido; `opponent` é objeto `{username, ready, shipsRemaining}` (nunca a matriz). |
| `/api/games/:id/fleet` | POST | Envia frota; valida limites/tamanhos/sobreposição/orientação; batch condicionado a `waiting`/`placing`. |
| `/api/games/:id/shots` | POST | Dispara em `(row,col)`; valida turno/repetição/fim; rate limit `shots:<id>`. |
| `/api/games/:id/resign` | POST | Desiste; `finished` com vencedor ou `abandoned` sem oponente. |
| `/api/scoreboard` | GET | Placar derivado **somente** de partidas `finished`. |

## Validações obrigatórias da frota

- 5 navios com tamanhos `5,4,3,3,2`, sem sobreposição (17 células).
- `row`/`col` inteiros em `0..9`; `row + size <= 10` (H) ou `col + size <= 10` (V).
- Orientação apenas `H` ou `V`; sem tipos duplicados; sem células repetidas.
- `size` nunca vem do cliente: é derivado de `SHIP_SIZES` no servidor.
- Rejeitar com `400`/`409` e mensagem genérica, sem revelar a frota.
- Reenvio idempotente permitido apenas em `waiting`/`placing` (mesmo `fleet_hash`).

## Validações obrigatórias do disparo

- Jogador pertence à partida e é o `current_turn` (`403`/`404`/`409`).
- Coordenada inteira em `0..9`; tiro não repetido (constraint + checagem).
- Partida em `playing`; recusar após `finished`/`abandoned`.
- Resultado calculado no servidor; `sunk`, `winner_id` e `status` atualizados
  quando aplicável.
- Alternar turno apenas após tiro válido.

### Corrida do tiro (crítico)

O batch do disparo amarra **todas** as statements ao tiro exato:

```sql
EXISTS (SELECT 1 FROM shots
         WHERE game_id = ? AND shooter_id = ? AND turn_no = ? AND row = ? AND col = ?)
```

Sem `row`/`col`, o request que perde a corrida (mesmo jogador, mesmo `turn_no`)
satisfaria a condição pelo tiro do vencedor e ainda marcaria navio como afundado
/ encerraria a partida. Por isso a guarda inclui a coordenada.

## Segurança

- Cookie `HttpOnly; Secure; SameSite=Lax` com sessão opaca (token aleatório,
  apenas `sha256` no D1, revogação por `DELETE`).
- Validar `Origin`/`Referer` em métodos mutantes (`403 ORIGIN_MISMATCH`).
- Rate limit por jogador/IP em `rate_limits` (D1): `429 RATE_LIMITED` quando
  excedido; falha fechada se o banco não responder.
- Cabeçalhos: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`,
  `Strict-Transport-Security`, `Permissions-Policy`, CSP restritiva.
- Sanitizar `username`/`avatar`; o frontend usa `textContent`, nunca `innerHTML`
  com dado não confiável.
- Nunca logar tokens, cookies ou segredos.

## Entrega

- Migrações em `migrations/` (`0001_init.sql`, `0002_game.sql`) aplicáveis com
  `wrangler d1 migrations apply DB`.
- `wrangler.jsonc` com binding `DB` (o `database_id` real é preenchido só no
  deploy).
- Testes em `tests/` com `node --test` e `node:sqlite` (sem Wrangler/rede).
