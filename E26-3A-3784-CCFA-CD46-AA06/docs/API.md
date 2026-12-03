# Contrato da API — Campo Minado com Tabela de Recordes

Contrato único entre backend (Cloudflare Pages Functions) e frontend (Vanilla JS).
Todas as respostas são JSON UTF-8 com `Cache-Control: no-store`.
Erros: `{ "erro": "mensagem legível", "codigo": "CODIGO_ESTAVEL" }`.

Sessão: cookie `sid` (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` quando HTTPS, validade 7 dias).
Toda rota que muda estado (`POST`) exige o cabeçalho `Origin` igual à origem da requisição (anti-CSRF).

## Representação do tabuleiro

`celulas` é um array de `linhas*colunas` inteiros, índice = `linha*colunas + coluna`:

| valor | significado |
|-------|-------------|
| `-1`  | oculta |
| `-2`  | bandeira |
| `0..8`| aberta; número de minas na vizinhança (0 = área vazia) |

A posição das minas **nunca** é enviada enquanto a partida está `ativo`.
Quando `status = "perdeu"` o servidor envia também `minasReveladas` (índices) e `explodiu` (índice).

### Objeto `jogo`

```json
{
  "id": "uuid",
  "linhas": 9, "colunas": 9, "minas": 10,
  "status": "ativo | venceu | perdeu",
  "iniciado": false,
  "decorridoMs": 0,
  "bandeirasRestantes": 10,
  "celulas": [-1, -1, "..."],
  "explodiu": 12,
  "minasReveladas": [3, 12, 40],
  "tempoFinalMs": 48213,
  "recorde": { "novoRecorde": true, "melhorMs": 48213, "posicao": 3 }
}
```

`explodiu`/`minasReveladas` só em `perdeu`; `tempoFinalMs`/`recorde` só em `venceu`.
`decorridoMs` = relógio do servidor desde a 1ª jogada (0 se `iniciado = false`; congelado ao terminar).
`bandeirasRestantes` = `minas - bandeiras colocadas` (pode ficar negativo).

## Rotas

### `GET /api/auth/discord`
Gera `state` aleatório (cookie `oauth_state`, HttpOnly, 10 min) e responde `302` para
`https://discord.com/oauth2/authorize` com `scope=identify`, `response_type=code`,
`redirect_uri = <origem>/api/auth/discord/callback`.
Sem `DISCORD_CLIENT_ID` configurado: `500 {codigo:"OAUTH_NAO_CONFIGURADO"}`.

### `GET /api/auth/discord/callback?code=&state=`
Valida `state` contra o cookie, troca o `code` por token em `https://discord.com/api/oauth2/token`,
lê `https://discord.com/api/users/@me`, faz upsert em `usuarios` (`id`, `nome` = `global_name || username`, `avatar`),
cria sessão (token aleatório de 32 bytes; no D1 só o SHA-256), define o cookie `sid` e responde `302 /`.
Falhas (state inválido, usuário negou, erro do Discord): `302 /?erro=login`.

### `POST /api/auth/logout`
Apaga a sessão no D1 e o cookie. `200 {"ok": true}` (idempotente).

### `GET /api/me`
`200 {"usuario": null}` ou `200 {"usuario": {"id": "...", "nome": "...", "avatarUrl": "https://cdn.discordapp.com/..."}}`.
`avatarUrl` é sempre montado no servidor (avatar do usuário ou avatar padrão do Discord).

### `POST /api/game/new`   (requer login → `401 NAO_AUTENTICADO`)
Corpo: `{"dificuldade": "facil|medio|dificil"}` **ou** `{"linhas": n, "colunas": n, "minas": n}`.

| preset | linhas | colunas | minas |
|--------|--------|---------|-------|
| facil | 9 | 9 | 10 |
| medio | 16 | 16 | 40 |
| dificil | 16 | 30 | 99 |

Limites personalizados: linhas 5–30, colunas 5–40, minas 1 – (linhas·colunas − 9).
Inválido → `400 CONFIG_INVALIDA`. Abandona a partida ativa anterior e apaga as partidas antigas do usuário.
`201 {"jogo": {...}}` (tudo oculto, `iniciado: false`; as minas ainda **não** existem).

### `GET /api/game/current`   (requer login)
`200 {"jogo": {...}}` com a partida `ativo` do usuário (ou a última finalizada) ou `200 {"jogo": null}`.
Permite retomar o jogo após recarregar a página.

### `POST /api/game/reveal`   (requer login)
Corpo: `{"jogoId": "uuid", "linha": 0, "coluna": 0}` (clique esquerdo).
- Na 1ª jogada o servidor sorteia as minas **excluindo a célula clicada e seus vizinhos** e inicia o relógio.
- Célula já aberta ou com bandeira: `200` sem mudanças.
- Retorna `{"jogo": {...}, "mudancas": [{"linha": 0, "coluna": 0, "valor": 0}, ...]}`.
  `mudancas` traz todas as células abertas por esta jogada (a área vazia inteira quando o valor é 0, calculada no servidor).
- Mina: `jogo.status = "perdeu"`, `mudancas = []`, `explodiu`, `minasReveladas`.
- Última célula segura: `jogo.status = "venceu"`, `tempoFinalMs` calculado **no servidor** e gravação do recorde (apenas se melhorar o tempo anterior do jogador na mesma configuração).
- Erros: `400 REQUISICAO_INVALIDA` (corpo/coordenada), `404 JOGO_NAO_ENCONTRADO` (inexistente ou de outro usuário), `409 JOGO_ENCERRADO`, `409 CONFLITO` (jogada concorrente; o cliente pode repetir).

### `POST /api/game/flag`   (requer login)
Corpo: `{"jogoId": "uuid", "linha": 0, "coluna": 0}` (clique direito). Alterna bandeira em célula oculta.
`200 {"bandeira": true, "bandeirasRestantes": 9, "linha": 0, "coluna": 0}`.
Célula aberta → `200` com `bandeira: false` e nada muda. Mesmos erros de `reveal`.

### `GET /api/leaderboard?dificuldade=facil` ou `?linhas=&colunas=&minas=`   (público)
Top 20 por configuração, um melhor tempo por jogador, ordenado por `tempo_ms` crescente (desempate: quem alcançou primeiro).
`200 {"config": {"linhas":9,"colunas":9,"minas":10,"chave":"9x9x10"}, "recordes": [{"posicao":1,"usuario":{"id":"..","nome":"..","avatarUrl":".."},"tempoMs":48213,"em":1764700000000}]}`.
Config inválida → `400 CONFIG_INVALIDA`.

## Regras de segurança (obrigatórias)

1. A matriz de minas (`jogos.minas_mapa`) vive só no D1; nenhuma resposta a revela antes do fim da partida.
2. Todas as queries usam `prepare(...).bind(...)`.
3. O tempo é medido pelo relógio do servidor; o cliente só exibe.
4. Toda rota de jogo confere que `jogos.usuario_id` é o usuário da sessão.
5. Jogadas usam trava otimista (`versao`) para impedir duas jogadas simultâneas sobre o mesmo estado.
6. O front usa `textContent` (nunca `innerHTML`) para nomes vindos do Discord.
