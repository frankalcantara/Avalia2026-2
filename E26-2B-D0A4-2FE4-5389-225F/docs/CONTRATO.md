# Contrato do sistema: Vitrine de Achados e Perdidos do Campus

Este documento é a fonte única da verdade para os agentes. O banco, as Functions, a interface e os testes
seguem o que está aqui; se algo precisar mudar, muda primeiro aqui.

## 1. Visão geral

- Hospedagem: **Cloudflare Pages** (estáticos em `public/`) com **Pages Functions** (`functions/`).
- Banco: **Cloudflare D1** (binding `DB`), esquema em `migrations/`.
- Login: **exclusivamente Discord OAuth2** (escopo `identify`). Não existe cadastro por e-mail ou senha.
- Interface: HTML5, CSS3 e JavaScript puro (módulos ES), sem frameworks, sem dependências npm.
- Código compartilhado do servidor fica em `src/` (fora de `functions/`, para não virar rota).

Estrutura:

```
functions/api/...        rotas (uma por arquivo, roteamento por arquivo do Pages)
src/lib/http.js          respostas JSON, erros, leitura de corpo, checagem de origem
src/lib/sessao.js        cookies, token de sessão, hash SHA-256, usuário atual
src/lib/discord.js       URLs e chamadas do OAuth2 do Discord
src/lib/validacao.js     validação e normalização dos campos
src/lib/itens.js         consultas e regras de itens
src/lib/reivindicacoes.js consultas e regras de reivindicações
migrations/0001_init.sql esquema D1
public/                  index.html, styles.css, _headers, js/*.js
tests/                   testes com node:test e node:sqlite (zero dependências)
dev/servidor-local.mjs   servidor só de desenvolvimento (não é publicado): escuta só em 127.0.0.1, o login de
                         desenvolvimento exige Host localhost/127.0.0.1/[::1] e o roteador recusa com 404
                         segmentos com "/", barra invertida ou ".."
.gitignore               node_modules/, .wrangler/, .dev.vars, .env, dev/.dados/
```

## 2. Banco de dados (D1 / SQLite)

Datas e horas em texto ISO 8601 UTC (`2026-12-05T14:03:00.000Z`), geradas pelo servidor.

### users
| coluna | tipo | regra |
| --- | --- | --- |
| id | TEXT PK | `id` do Discord (snowflake, só dígitos) |
| username | TEXT NOT NULL | `username` do Discord (é o contato usado para a devolução) |
| global_name | TEXT | nome de exibição do Discord, pode ser nulo |
| avatar | TEXT | hash do avatar, pode ser nulo |
| created_at, updated_at | TEXT NOT NULL | |

### sessions
| coluna | tipo | regra |
| --- | --- | --- |
| token_hash | TEXT PK | SHA-256 (hex) do token aleatório; o token puro só existe no cookie |
| user_id | TEXT NOT NULL FK users(id) | |
| created_at, expires_at | TEXT NOT NULL | validade de 7 dias |

### items
| coluna | tipo | regra |
| --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | |
| tipo | TEXT NOT NULL | `perdi` ou `encontrei` (CHECK) |
| categoria | TEXT NOT NULL | `eletronicos`, `documentos`, `garrafas`, `vestuario` (CHECK) |
| titulo | TEXT NOT NULL | 3 a 80 caracteres |
| local | TEXT NOT NULL | 3 a 120 caracteres (local exato: prédio, sala, andar) |
| data_ocorrencia | TEXT NOT NULL | `AAAA-MM-DD`, data real, não futura (tolerância de 1 dia de fuso), não anterior a 2020-01-01 |
| descricao | TEXT NOT NULL | 10 a 1000 caracteres |
| autor_id | TEXT NOT NULL FK users(id) | |
| status | TEXT NOT NULL DEFAULT 'aberto' | `aberto`, `em_devolucao`, `encerrado` (CHECK) |
| created_at, updated_at | TEXT NOT NULL | |
| encerrado_em | TEXT | preenchido ao encerrar |

Índices: `(status, created_at)`, `(tipo, categoria)`, `(autor_id)`.

### claims (reivindicações)
| coluna | tipo | regra |
| --- | --- | --- |
| id | INTEGER PK AUTOINCREMENT | |
| item_id | INTEGER NOT NULL FK items(id) | |
| reivindicante_id | TEXT NOT NULL FK users(id) | quem abriu |
| autor_id | TEXT NOT NULL FK users(id) | dono do item no momento da abertura |
| mensagem | TEXT NOT NULL | 10 a 500 caracteres (detalhes que comprovam ou ajudam a devolução) |
| contato_reivindicante | TEXT NOT NULL | `username` do Discord do reivindicante, gravado na abertura |
| contato_autor | TEXT NOT NULL | `username` do Discord do autor do item, gravado na abertura |
| status | TEXT NOT NULL DEFAULT 'pendente' | `pendente`, `aceita`, `recusada`, `cancelada`, `concluida` (CHECK) |
| created_at, updated_at | TEXT NOT NULL | |

Índice único parcial: um mesmo usuário só tem **uma** reivindicação ativa (`pendente` ou `aceita`) por item:
`CREATE UNIQUE INDEX ... ON claims(item_id, reivindicante_id) WHERE status IN ('pendente','aceita')`.
Índices: `(item_id)`, `(reivindicante_id)`, `(autor_id)`.

## 3. Regras de negócio (sempre no servidor)

1. Só usuários com sessão válida criam itens, abrem, aceitam, recusam, cancelam ou concluem reivindicações.
   A listagem e o detalhe público de itens são abertos (sem dados de contato).
2. O autor do item é sempre o usuário da sessão; o cliente nunca informa `autor_id`, `user_id` ou `status`.
3. Não se pode reivindicar o próprio item (403 `PROPRIO_ITEM`).
4. Só itens `aberto` recebem reivindicações (409 `ITEM_INDISPONIVEL`).
5. Uma reivindicação ativa por usuário por item (409 `REIVINDICACAO_DUPLICADA`).
6. Ao abrir, o servidor grava no banco o contato do Discord **das duas partes** (`contato_reivindicante` e
   `contato_autor`, a partir da tabela `users`). A gravação acontece na abertura, mas a **API só entrega** os dois
   contatos quando a reivindicação estiver `aceita` ou `concluida` (regra 11).
7. Só o autor do item **aceita** ou **recusa** uma reivindicação `pendente`. Aceitar: a reivindicação vira
   `aceita`, o item vira `em_devolucao` e as demais `pendente` do item viram `recusada` (tudo em `DB.batch`,
   com condição de status no `WHERE` para não perder corrida: se o item não estiver mais `aberto`, 409).
8. O reivindicante **cancela** a própria reivindicação `pendente` ou `aceita`. Se ela estava `aceita`, o item
   volta para `aberto`.
9. Qualquer uma das duas partes de uma reivindicação `aceita` a **conclui** (devolução feita): a reivindicação
   vira `concluida`, o item vira `encerrado` e `encerrado_em` é preenchido.
10. O autor pode **encerrar** o próprio item a qualquer momento enquanto ele não estiver `encerrado`
    (ex.: resolvido fora do sistema): o item vira `encerrado` e as reivindicações `pendente`/`aceita` viram
    `recusada`.
11. Os contatos só aparecem para as duas partes da reivindicação (nunca na listagem pública) e **somente depois
    do aceite do autor**: `contato_autor` e `contato_reivindicante` vêm preenchidos apenas quando o status é
    `aceita` ou `concluida`, de forma simétrica para as duas partes. Em `pendente`, `recusada` e `cancelada` os dois
    campos vêm `null` (inclusive para o autor do item e na resposta de abertura). Terceiros nunca recebem a
    reivindicação.
12. Limites anti-abuso: no máximo 20 itens e 30 reivindicações por usuário em 24 horas (429 `LIMITE`).
13. Textos são aparados (`trim`), têm espaços internos repetidos reduzidos (exceto quebras de linha na
    descrição e na mensagem) e caracteres de controle removidos, além dos caracteres invisíveis (largura zero,
    controles de direção e "vazios" visuais: U+200B, U+200C, U+200E, U+200F, U+202A a U+202E, U+2060, U+2066 a
    U+2069, U+FEFF, U+3164, U+2800, U+115F, U+1160, U+FFA0, U+061C, U+00AD, U+180E e U+034F). Depois da limpeza,
    `titulo`, `local`, `descricao` e `mensagem` precisam ter pelo menos uma letra ou número (`/[\p{L}\p{N}]/u`);
    senão, 400 `VALIDACAO`. Campos desconhecidos no corpo são ignorados.

## 4. API (JSON)

Respostas de sucesso: `{ "ok": true, ... }`. Erros: `{ "ok": false, "erro": { "codigo": "...", "mensagem": "..." } }`
com status HTTP coerente (400 validação, 401 sem sessão, 403 proibido, 404 não encontrado, 405 método,
409 conflito de estado, 413 corpo grande, 415 tipo de conteúdo, 429 limite, 500 interno, 503 configuração).
Toda resposta da API tem `Cache-Control: no-store`, `Content-Type: application/json; charset=utf-8` e
`X-Content-Type-Options: nosniff` (os redirecionamentos 302 também levam `no-store` e `nosniff`).

Mutações (`POST`) exigem: `Content-Type: application/json` (exceto logout), corpo de até 16 KiB e cabeçalho
`Origin` igual à origem da requisição (proteção CSRF, além do cookie `SameSite=Lax`). Falha: 403 `ORIGEM_INVALIDA`.

Objeto **usuário** público: `{ "id", "nome", "avatar_url" }` onde `nome = global_name`, ou `"Estudante " + 4 últimos dígitos do id` quando o
`global_name` for nulo ou vazio (o `username` nunca aparece fora das reivindicações aceitas/concluídas e de
`/api/me`) e
`avatar_url = https://cdn.discordapp.com/avatars/<id>/<avatar>.png?size=64` ou `null`.

Objeto **item**: `{ "id", "tipo", "categoria", "titulo", "local", "data_ocorrencia", "descricao", "status",
"created_at", "encerrado_em", "autor": usuário, "total_reivindicacoes_ativas" }`.

Objeto **reivindicação**: `{ "id", "item_id", "status", "mensagem", "created_at", "updated_at",
"reivindicante": usuário, "autor": usuário, "contato_reivindicante", "contato_autor",
"item": { "id", "titulo", "tipo", "categoria", "status" } }` (só entregue às duas partes; os dois contatos são
`null` enquanto o status não for `aceita` ou `concluida`, regra 11).

| Método e rota | Sessão | Descrição |
| --- | --- | --- |
| GET `/api/auth/discord` | não | Gera `state` (32 bytes aleatórios, base64url), grava cookie `ap_oauth_state` (HttpOnly, Secure, SameSite=Lax, Path=/api/auth, 10 min) e redireciona (302) para `https://discord.com/api/oauth2/authorize` com `client_id`, `redirect_uri=<origem>/api/auth/discord/callback`, `response_type=code`, `scope=identify`, `state`. Sem `DISCORD_CLIENT_ID`: redireciona para `/?erro=config`. |
| GET `/api/auth/discord/callback` | não | Confere `state` com o cookie (comparação em tempo constante); troca `code` em `https://discord.com/api/oauth2/token`; lê `https://discord.com/api/users/@me`; faz upsert em `users`; cria sessão (token de 32 bytes, guarda só o hash); cookie `ap_session` (HttpOnly, Secure, SameSite=Lax, Path=/, 7 dias); apaga o cookie de state; 302 para `/`. Qualquer falha: 302 para `/?erro=login` (ou `/?erro=cancelado` se o Discord devolver `error`). |
| POST `/api/auth/logout` | opcional | Apaga a sessão do banco e o cookie. `{ ok: true }`. |
| GET `/api/me` | opcional | `{ ok: true, usuario: usuário + { username } }` ou `{ ok: true, usuario: null }`. Remove sessões vencidas do usuário. |
| GET `/api/items` | opcional | Lista até 500 itens, mais recentes primeiro. Filtros opcionais por query: `tipo`, `categoria`, `status`, `q` (texto em título, local e descrição), `de`, `ate` (datas de ocorrência), `meus=1` (só do usuário da sessão). Valores inválidos: 400. `{ ok, itens: [item] }`. |
| POST `/api/items` | sim | Corpo `{ tipo, categoria, titulo, local, data_ocorrencia, descricao }`. 201 `{ ok, item }`. |
| GET `/api/items/:id` | opcional | `{ ok, item, minha_reivindicacao: reivindicação \| null, reivindicacoes: [reivindicação] }` (a lista só vem preenchida para o autor; para os demais, `[]`). 404 se não existe. |
| POST `/api/items/:id/claims` | sim | Corpo `{ mensagem }`. Regras 3 a 6 e 12. 201 `{ ok, reivindicacao }`. |
| POST `/api/items/:id/encerrar` | sim (autor) | Regra 10. `{ ok, item }`. |
| GET `/api/claims` | sim | `{ ok, feitas: [reivindicação], recebidas: [reivindicação] }` (feitas: sou o reivindicante; recebidas: sou o autor do item). |
| POST `/api/claims/:id/aceitar` | sim (autor) | Regra 7. `{ ok, reivindicacao }`. |
| POST `/api/claims/:id/recusar` | sim (autor) | Só de `pendente`. `{ ok, reivindicacao }`. |
| POST `/api/claims/:id/cancelar` | sim (reivindicante) | Regra 8. `{ ok, reivindicacao }`. |
| POST `/api/claims/:id/concluir` | sim (uma das partes) | Regra 9. `{ ok, reivindicacao }`. |

Ids de rota inválidos (não inteiros positivos): 404 `NAO_ENCONTRADO`. Transição de estado impossível: 409
`ESTADO_INVALIDO`. Usuário sem papel na reivindicação: 403 `PROIBIDO`. Métodos não suportados: 405.

Variáveis de ambiente: `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` (segredo, só no painel da Cloudflare).

## 5. Interface (public/)

- `index.html` semântico: `<header>` com marca e área de login (botão "Entrar com Discord" ou avatar, nome,
  `user_id` e "Sair"); `<main>` com barra de filtros, contadores, grade de cartões; `<dialog>` para cadastrar
  item; `<dialog>` para o detalhe do item (reivindicar, aceitar, recusar, cancelar, concluir, encerrar);
  seção "Minhas reivindicações" (feitas e recebidas; os contatos do Discord das duas partes só são mostrados quando
  vêm preenchidos, ou seja, depois que o autor aceitar, e o texto da tela diz isso);
  `<footer>` com a chave `E26-2B-D0A4-2FE4-5389-225F` escrita no HTML estático.
- **Filtros cruzados rápidos** no cliente: a lista é carregada uma vez (`GET /api/items`) e filtrada em memória a
  cada interação, combinando tipo (Perdi/Encontrei/Todos), categoria (pílulas), status, texto livre (com
  `debounce` curto e sem diferenciar acentos e maiúsculas), local e intervalo de datas; contadores por faceta
  mostram quantos itens cada opção teria com os outros filtros aplicados; os filtros ficam na URL
  (`?tipo=perdi&categoria=garrafas...`) para poder compartilhar.
- Manipulação direta do DOM com `createElement`, `textContent` e `replaceChildren`; **nunca** `innerHTML` com
  dados vindos da API ou do usuário.
- Responsiva (de 320 px a desktop), acessível (rótulos, foco visível, `aria-live` para avisos), sem
  `text-shadow`, sem bibliotecas externas.
- Mensagens de erro da API exibidas ao usuário; `?erro=login|cancelado|config` vira aviso na tela (a consulta ao
  mapa de mensagens usa `Object.hasOwn`, então `?erro=constructor` e afins não mostram nada).
- A validação do cliente espelha a do servidor (invisíveis removidos e pelo menos uma letra ou número).
- `public/_headers` define CSP (`default-src 'self'; img-src 'self' https://cdn.discordapp.com data:;
  style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self';
  form-action 'self'`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` e
  `Strict-Transport-Security: max-age=31536000`.

## 6. Testes

`node --test tests/` (Node 22.5+ por causa do `node:sqlite`). Um adaptador em `tests/apoio/d1.mjs` imita a API
do D1 (`prepare().bind().first()/all()/run()` e `batch`) sobre SQLite em memória, aplicando as migrações
reais. As Functions são chamadas diretamente (`onRequestGet`, `onRequestPost`...) com `{ request, env, params }`;
o `fetch` do Discord é substituído por um falso nos testes de login. Cobrir todas as regras da seção 3,
os erros da seção 4, o fluxo OAuth (state errado, código inválido, sucesso) e a ausência de dados de
contato na listagem pública, contatos `null` até o aceite, nome público sem `username` (`global_name` nulo),
texto só de invisíveis ou símbolos, cabeçalhos `nosniff`/HSTS e o servidor local (`tests/revisao-seguranca.test.mjs`).
