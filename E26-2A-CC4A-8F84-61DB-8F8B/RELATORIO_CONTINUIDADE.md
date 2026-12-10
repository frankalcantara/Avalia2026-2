# Relatório de Continuidade — Batalha Naval Tático

**Projeto:** `E26-2A-CC4A-8F84-61DB-8F8B` · Projeto #3 · Exame 2026
**Prazo:** 10/12/2026 23:59 (BRT)
**Última sessão de trabalho:** 09/12/2026 (BRT) — 10/12/2026 02:xx UTC
**Estado:** código pronto e auditado; **deploy e PR ainda não existem** (eliminatórios).

---

## 1. O que já estava implementado antes desta sessão

| Camada | Situação na entrada |
| --- | --- |
| Migrações D1 (`0001_init.sql`, `0002_game.sql`) | ✅ completas, com `UNIQUE`/`CHECK` de integridade |
| Sessão opaca (token 32 bytes, só `sha256` no D1) | ✅ |
| OAuth2 Discord com `state` de uso único | ✅ |
| 14 rotas em `functions/` | ✅ (incluindo `GET /api/games/open`) |
| Anti-cheat (resultado só no servidor; frota alheia nunca sai) | ✅ |
| Interface completa (SPA vanilla, 7 telas) | ✅ |
| Testes automatizados | ✅ 68 verdes |
| Contrato da API (`docs/api-contract.md`) | ✅ 37 KB, 14 operações |
| Deploy / D1 remoto / App Discord / PR | ❌ pendentes |

---

## 2. O que foi auditado nesta sessão

### 2.1 Auditoria independente com o agente `tester` (obrigatório na rubrica)

Sessão `ses_da257c28bffeE59qrsFs90s8vM`, com `edit: deny`, contra o **servidor local real** (`wrangler pages dev` + D1 local) e os testes automatizados.

- **Veredito:** **APTO COM RESSALVAS para deploy** · **NÃO APTO como entrega final** (faltam Deploy e PR).
- **Nota estimada:** **≈71/100** no snapshot, sendo **0/25** em deploy (eliminatório).
- **Volume:** 269 requisições HTTP reais auditadas; apenas 1 `503` esperado (login sem credenciais) e **nenhum 500**.
- **Achados:** 2 críticos (deploy e PR — externos), 3 altos (placeholder de `database_id`, arquivos mudando durante a auditoria, OAuth não comprovado E2E), 4 médios, 4 baixos.

### 2.2 Revisão própria do backend e da segurança

Feita pelo agente principal em paralelo (leitura de código + testes de endurecimento):

- `lib/http.js`: envelope de erro único, `readJson` com limite de 8 KB e Content-Type obrigatório, `assertSameOrigin` fail-closed, `consumeRateLimit` fail-closed.
- `lib/shot-batch.js`: **todas** as statements do tiro amarradas ao tiro exato (`game_id + shooter_id + turn_no + row + col`) — impede que o request que perde a corrida marque navio como afundado.
- `functions/api/games/[id].js`: projeção estritamente pessoal; do oponente só `username`, `ready`, `shipsRemaining`.
- `functions/api/auth/discord/callback.js`: `state` comparado no cookie **e** consumido atomicamente; `redirect_uri` derivada da origem; cookie `bn_oauth` sempre limpo; nada de segredo em resposta.
- `functions/_middleware.js`: CSP, HSTS, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` em **toda** resposta.

---

## 3. O que foi corrigido

| # | Achado | Correção | Onde |
| --- | --- | --- | --- |
| 1 | `<dialog>` de confirmação abria no canto (o reset `* { margin: 0 }` anulava o `margin: auto` nativo) | `margin: auto` + largura/altura máximas no `.modal` | `public/styles.css` |
| 2 | Aviso após logout dizia "sua sessão expirou" | Texto neutro: "sua sessão terminou" | `public/app.js` |
| 3 | Glifo "não atacada" com contraste 2.82:1 e, travado, 1.91:1 (reprovava AA) | `#6f96ac` (4.92:1); estado travado não escurece mais o texto | `public/styles.css` |
| 4 | Glifo "água" com 4.40:1 sobre o fundo real | `#6b91a8` (4.63:1) | `public/styles.css` |
| 5 | **M1** — `sessions` e `oauth_states` cresciam sem expurgo (`rate_limits` acumulava buckets inativos, 1 linha por bucket) | `sweepRateLimits()` (1× ao abrir janela), `sweepDeadSessions()` no login, expurgo de states; tudo best-effort | `lib/http.js`, `lib/session.js`, `functions/api/auth/discord.js` |
| 6 | **M2** — bucket OAuth global sem `CF-Connecting-IP` | Documentado como fallback intencional (produção na Cloudflare sempre envia o header) | `functions/api/auth/discord.js` |
| 7 | **M3** — cabeçalho somava partidas abertas no "J" (ex.: `18J`, enquanto o placar do mesmo jogador mostrava `2`) | "J" = partidas finalizadas (`wins + losses`); total vai para `title`/`aria-label` | `public/app.js` |
| 8 | **Deploy** — `name` do Pages não casava com a URL documentada | `name` = `e26-2a-cc4a-8f84-61db-8f8b` | `wrangler.jsonc` |
| 9 | **B5** — o expurgo global de `rate_limits` usava a retenção do bucket que o disparava (poderia apagar a janela corrente de um bucket com janela > 600 s) | Corte absoluto de 24 h, independente do bucket | `lib/http.js` |
| 10 | **M22** — `/api/scoreboard` devolve `user_id` mas o comentário dizia "só username/avatar" | Comentário corrigido e decisão documentada (snowflake público previsto no contrato) | `functions/api/scoreboard.js` |

### Testes acrescentados

| Arquivo | Testes | Cobre |
| --- | --- | --- |
| `tests/hardening.test.mjs` | 16 | auto-entrada, partida já iniciada, código inválido/inexistente, SQLi em `code`/`:id`, IDOR de leitura, `resign` repetido, frota travada, tiro fora de `playing`, 413, Content-Type inválido, faixa do `limit`, PII, isolamento da listagem |
| `tests/retention.test.mjs` | 7 | expurgo de janelas antigas, expurgo de sessões mortas, tolerância a falha do `DELETE`, `503 CONFIG_MISSING` sem gravar state e cross-bucket (janela de 60 s não apaga a janela corrente de 1 h) |

**Total: 68 → 91 testes.**

---

## 4. Testes executados e resultados exatos

| Comando | Resultado |
| --- | --- |
| `node --test tests/` | `tests 91 · pass 91 · fail 0 · cancelled 0 · skipped 0` |
| `node --check public/app.js` | exit 0 |
| `node validar-local.mjs E26-2A-CC4A-8F84-61DB-8F8B` | **8/9** — apenas item 9 (deploy) pendente |
| `wrangler pages functions build --outdir …` | `✨ Compiled Worker successfully` (14 rotas) |
| Greps de segurança em `public/` | `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write`/`eval(`/`new Function`/handler inline/`text-shadow`/`drop-shadow` → **0** |
| `git status --porcelain` (raiz) | somente `?? E26-2A-CC4A-8F84-61DB-8F8B/` |

### 4.1 E2E no Chrome real (MCP Browse)

Executado pelo agente principal contra `http://127.0.0.1:8788`:

- login (sessão), lobby, criar partida, entrar por botão e por código (minúsculas → maiúsculas);
- sala de espera (copiar código, cancelar), posicionamento H/V por clique **e** por teclado (`setas`, `R`), prévia válida/inválida, "posicionar ao acaso", "limpar tudo", confirmar frota (17 células);
- combate: água, acerto, afundado, histórico, turnos, "navios restantes", radar travado fora da vez;
- resultado: vitória, derrota por desistência e partida cancelada, com estatísticas;
- classificação, logout, F5 no meio do combate (estado preservado), tabs "Minha frota/Ataque" em 360 px;
- **0 erros de console** e **143 requisições sem falha**;
- larguras 360×640, 768×1024 e 1280×800 sem scroll horizontal.

### 4.2 Contraste (cálculo WCAG)

Todos os pares de texto do sistema de design ≥ 4.5:1. Pior caso real: glifos de célula **4.63:1**; texto principal 16.88:1.

---

## 5. Resultado do agente `tester`

**Revalidação:** sessão `ses_da24c186fffe9evDRcY0OMjDTz` (somente leitura, `edit: deny`).

**Veredito:** **APTO COM RESSALVAS para deploy** · **NÃO APTO como entrega final** (Deploy e PR continuam inexistentes). Nota estimada **≈72/100**, com **0/25** em deploy.

Resultados reexecutados pelo auditor sobre o código final:

| Verificação | Resultado |
| --- | --- |
| `node --check public/app.js` (+ 19 arquivos JS) | 0 erros |
| `node --test tests/` | **91 / 91**, 0 falhas |
| `node --test tests/retention.test.mjs` | 7 / 7 |
| `node validar-local.mjs E26-2A-CC4A-8F84-61DB-8F8B` | **8/9** (só deploy) |
| Rate limit ao vivo | 11 `POST /api/games` → 10×`201` + 1×`429`; contador do D1 intacto |
| Expurgo observado no D1 local | buckets > 24 h removidos; nenhuma janela corrente atingida |
| Fluxo HTTP completo | criar → entrar → frota → tiro → turno errado → tiro repetido → IDOR 404 → CSRF 403; **0 × 500** |
| Identidade forjada no corpo | gravado com o `shooter_id` da sessão (corpo ignorado) |
| `/api/auth/discord` sem config | `503 CONFIG_MISSING`, sem `Set-Cookie` e sem `Location` |
| Contraste medido no DOM | 5.50:1 (não atacada) e 5.17:1 (água) |
| Greps de segurança | 0 ocorrências |
| Skills espelhados | SHA-256 idêntico nos 3 pares |

**Achados anteriores:** M1, M3 e contraste → **CORRIGIDOS**; M2 → **PARCIAL** (documentado, não verificável sem deploy); M4, B1, B4 → **não aplicáveis/intencionais**; C1, C2, H1, H3 → **dependem do humano**.

**Achados novos da revalidação, já tratados:**

| Achado | Tratamento |
| --- | --- |
| `/api/scoreboard` devolve `user_id` mas o comentário dizia "só username/avatar" | Comentário corrigido + decisão documentada (snowflake público previsto no contrato; nenhum dado sensível) |
| Expurgo global de `rate_limits` usava a retenção do bucket que o disparava (poderia zerar a janela corrente de um bucket com janela > 600 s) | Corte absoluto de 24 h (`RATE_LIMIT_RETENTION_SECONDS = 86400`) + teste dedicado nº 5 |

**Lacunas reconhecidas e não corrigidas (registradas):** `rate_limits` já era limitada por bucket (crescimento real era de `sessions`/`oauth_states`); o teste `4b)` não amarra `state` ↔ `state_hash` (o callback é coberto em `api.test.mjs`); `sweepDeadSessions` usa `OR` sem índice em `revoked_at` (tabela pequena).

---

## 6. Problemas ainda existentes

| # | Gravidade | Item | Situação |
| --- | --- | --- | --- |
| 1 | 🔴 Crítico | Deploy público inexistente (URL não resolve) | depende do humano |
| 2 | 🔴 Crítico | Sem commit/PR no repositório oficial | depende de autorização |
| 3 | 🟠 Alto | `database_id` ainda é o placeholder | depende do D1 remoto |
| 4 | 🟠 Alto | OAuth Discord nunca executado ponta a ponta | depende do App Discord |
| 5 | 🟡 Médio | M4: desistir em `placing` dá vitória ao oponente (não há "sair sem perder") | decisão de produto |
| 6 | 🔵 Baixo | `project_records` (tabela da migração `0001`) não é usada | mantida de propósito |
| 7 | 🔵 Baixo | `/` responde com `Cache-Control: public, max-age=0, must-revalidate` | aceito (HTML sem segredo; API usa `no-store`) |
| 8 | 🔵 Baixo | Rate limit é consumido antes da validação do corpo | intencional (proteção) |
| 9 | 🔵 Baixo | `/api/scoreboard` expõe `user_id` (snowflake público) | decisão de contrato; documentada no código |
| 10 | 🔵 Baixo | `sweepDeadSessions` usa `OR` sem índice em `revoked_at` | custo desprezível hoje; revisar se a tabela crescer |
| 11 | 🔵 Baixo | `tests/retention.test.mjs` 4b não amarra `state` ↔ `state_hash` | callback é coberto em `api.test.mjs`; lacuna registrada |

---

## 7. O que depende de você (ação humana)

1. **Login no Cloudflare/Wrangler** — é interativo no navegador.
2. **Criar o banco D1** e fornecer o `database_id`.
3. **Criar o App Discord** e fornecer `DISCORD_CLIENT_ID` e `DISCORD_CLIENT_SECRET` (nunca por chat; direto no painel/`.dev.vars`).
4. **Autorizar** commit, push e PR.
5. Decidir se o deploy será por **Git integration** (painel) ou **`wrangler pages deploy`** (direto).

---

## 8. Passo a passo exato para concluir Cloudflare + D1 + Discord

> Versão completa, com resultado esperado e diagnóstico de cada falha:
> [`DEPLOYMENT_CHECKLIST.md`](./DEPLOYMENT_CHECKLIST.md).

> Todos os comandos abaixo rodam em `V:\dev\Avalia2026-2\E26-2A-CC4A-8F84-61DB-8F8B`
> (**raiz do projeto** — é onde está `functions/`; rodar em outro diretório publica o site
> **sem** a API). `wrangler` não é dependência do projeto: use `npx.cmd wrangler`.

### 8.1 Cloudflare (D1 + Pages) — caminho recomendado: Wrangler

```powershell
cd E26-2A-CC4A-8F84-61DB-8F8B        # raiz do projeto, NÃO public/

# 1) autenticar (interativo, abre o navegador) e conferir a conta
npx.cmd wrangler login
npx.cmd wrangler whoami

# 2) criar o banco (guarde o database_id impresso)
npx.cmd wrangler d1 create db-e26-2a-cc4a-8f84-61db-8f8b

# 3) colar o database_id em wrangler.jsonc e aplicar as migrations NO REMOTO
#    --remote é OBRIGATÓRIO: sem ele o Wrangler usa o banco LOCAL
npx.cmd wrangler d1 migrations apply DB --remote

# 4) criar o projeto Pages (uma única vez) e publicar
#    production branch = a branch usada no deploy (este projeto vive em `exame`)
npx.cmd wrangler pages project create e26-2a-cc4a-8f84-61db-8f8b --production-branch exame
npx.cmd wrangler pages deploy --branch exame
```

- `pages deploy` **sem argumento** usa `pages_build_output_dir` (`./public`) do `wrangler.jsonc`.
- A pasta `functions/` só é enviada se o comando rodar na raiz do projeto.
- Se o `database_id` ainda for o placeholder, o deploy falha ao resolver o binding.
- **Produção × preview:** o domínio raiz só recebe o deployment cujo branch é o
  production branch. Sem `--branch exame` (ou com production branch `main`), o deploy
  cai em `exame.e26-2a-cc4a-8f84-61db-8f8b.pages.dev` e o domínio raiz não muda.

### 8.2 Alternativa: Git integration (painel)

1. **Workers & Pages → Create → Pages → Connect to Git** → selecione o fork.
2. **Project name:** `e26-2a-cc4a-8f84-61db-8f8b`
3. **Root directory:** `E26-2A-CC4A-8F84-61DB-8F8B`
4. **Build command:** *(vazio)*
5. **Build output directory:** `public`
6. O build system (V2) compila `functions/` e lê o `wrangler.jsonc`.
7. **Não** use drag-and-drop: o painel não compila `functions/`.
8. Um projeto criado por Direct Upload/Wrangler **não** pode virar Git integration depois.

### 8.3 Discord

1. https://discord.com/developers/applications → **New Application**.
2. **OAuth2** → copie o **Client ID** e gere o **Client Secret**.
3. **OAuth2 → Redirects** → adicione **exatamente** (sem barra final):
   ```
   https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev/api/auth/discord/callback
   ```
   Para testar local, adicione também:
   ```
   http://localhost:8788/api/auth/discord/callback
   ```
4. **Scope** necessário: apenas `identify` (sem bot, sem e-mail).

Comportamento do callback (verificado no código): `state` inválido → `?auth_error=state_invalid`;
usuário cancela → `?auth_error=auth_failed`; Discord/D1 fora → `auth_failed`/`unavailable`;
sucesso → sessão criada e redireciono para `/`. O cookie `bn_oauth` é sempre limpo.

### 8.4 Variáveis e secrets

| Nome | Tipo | Obrigatória | Onde cadastrar |
| --- | --- | --- | --- |
| `DISCORD_CLIENT_ID` | texto (público) | ✅ | Pages → Settings → Variables and Secrets, ou `pages secret put` |
| `DISCORD_CLIENT_SECRET` | **secret** | ✅ | idem (marcar como secret) |

```powershell
npx.cmd wrangler pages secret put DISCORD_CLIENT_ID     --project-name e26-2a-cc4a-8f84-61db-8f8b
npx.cmd wrangler pages secret put DISCORD_CLIENT_SECRET --project-name e26-2a-cc4a-8f84-61db-8f8b
npx.cmd wrangler pages secret list --project-name e26-2a-cc4a-8f84-61db-8f8b   # só nomes
```

> Não existe `SESSION_SECRET` (sessão opaca, hash no D1).
> O binding D1 (`DB`) vem do `wrangler.jsonc`; não precisa configurar no painel.

### 8.5 Validação final

```powershell
# a partir da raiz do repositório
node validar-local.mjs E26-2A-CC4A-8F84-61DB-8F8B

# produção
curl.exe -s https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev/api/status
curl.exe -s -o NUL -w "%{http_code}`n" https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev/api/auth/discord
# 302 = CLIENT_ID configurado | 503 = falta variável
```

O item 9 do validador deve ficar ✅. Depois, no navegador: abrir a URL, clicar em
"Entrar com Discord", concluir o OAuth, criar uma partida e jogar um turno.

---

## 9. Comandos para continuar amanhã

```powershell
# ambiente local completo (migrações + 4 usuários de teste + servidor)
powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Users\joaoe\AppData\Local\Temp\opencode\wrangler-check\start-ui.ps1"

# em outro terminal
cd E26-2A-CC4A-8F84-61DB-8F8B
node --test tests/                 # 91 esperados
node --check public/app.js
cd ..
node validar-local.mjs E26-2A-CC4A-8F84-61DB-8F8B

# git (somente quando autorizado)
git status --short
git add E26-2A-CC4A-8F84-61DB-8F8B
git commit -m "feat(exame): Batalha Naval Tático completo (UI + backend + agentes)"
git push origin exame
```

> Os scripts de teste locais ficam **fora** do repositório
> (`%TEMP%\opencode\wrangler-check\`), para não poluir a entrega.

---

## 10. Estado do Git e confirmação de que nada foi publicado

| Item | Resultado |
| --- | --- |
| Branch | `exame` (base `upstream/main` em `d71b52e`) |
| `git status` (raiz do repositório) | somente `?? E26-2A-CC4A-8F84-61DB-8F8B/` |
| Arquivos fora da subpasta alterados | **nenhum** |
| Projeto `P26-*` | **intocado** |
| Commits criados | **nenhum** |
| Push executado | **nenhum** |
| PR aberto | **nenhum** |
| Deploy executado | **nenhum** |
| `wrangler login` | **nunca executado** (`~/.wrangler` inexistente) |
| D1 remoto criado | **não** |
| App Discord criado | **não** |
| Segredos em arquivos versionados | **nenhum** (só `.dev.vars.example` vazio) |

`.wrangler/`, `.dev.vars`, `node_modules/` estão cobertos pelo `.gitignore` da raiz —
`git add -n` lista **49 arquivos**, nenhum deles de estado local (só `.dev.vars.example`, que é vazio).
