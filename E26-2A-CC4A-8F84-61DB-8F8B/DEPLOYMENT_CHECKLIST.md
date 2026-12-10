# Deployment Checklist — Batalha Naval Tático

**Projeto:** `E26-2A-CC4A-8F84-61DB-8F8B` · **Alvo:** Cloudflare Pages + D1 + Discord OAuth2
**URL esperada:** `https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev`
**Regra de ouro:** todos os comandos rodam em `V:\dev\Avalia2026-2\E26-2A-CC4A-8F84-61DB-8F8B`
(raiz do projeto, onde está `functions/`). Em `public/` você publica o site **sem** a API.

Legenda: ✅ esperado · ⚠️ atenção · ❌ como identificar falha

---

## 0. Pré-voo (2 minutos, sem alterar nada remoto)

```powershell
cd V:\dev\Avalia2026-2\E26-2A-CC4A-8F84-61DB-8F8B

# 0.1 node e wrangler respondem
node --version
npx.cmd wrangler --version

# 0.2 configuração coerente
Select-String -Path wrangler.jsonc -Pattern '"name"|"binding"|"database_name"|"database_id"|pages_build_output_dir'

# 0.3 as Functions compilam (14 rotas) — prova que a pasta é encontrada daqui
npx.cmd wrangler pages functions build --outdir "$env:TEMP\fnbuild"

# 0.4 suíte continua verde
node --test tests/
```

✅ Esperado: `name` = `e26-2a-cc4a-8f84-61db-8f8b`; `pages_build_output_dir` = `./public`;
`binding` = `DB`; `database_name` = `db-e26-2a-cc4a-8f84-61db-8f8b`; `91/91` testes;
`Compiled Worker successfully`.
❌ Se a compilação falhar, **pare**: o deploy publicaria a API quebrada.

---

## 1. Autenticar no Wrangler

```powershell
npx.cmd wrangler login
```

✅ Abre o navegador, pede autorização e imprime `Successfully logged in`.
❌ Se ficar em loop ou der timeout: feche o navegador, rode de novo e confira se há
bloqueio de firewall/proxy corporativo.

## 2. Conferir a conta conectada

```powershell
npx.cmd wrangler whoami
```

✅ Lista o e-mail e o **Account ID** da conta correta (a que será dona do projeto).
❌ Se aparecer outra conta: `npx.cmd wrangler logout` e repita o passo 1.
Anote o **Account ID** — ele aparece nos logs e no painel.

## 3. Criar o banco D1

```powershell
npx.cmd wrangler d1 create db-e26-2a-cc4a-8f84-61db-8f8b
```

✅ Imprime `database_id = "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"` e o bloco de config.
❌ `A database with that name already exists` → use
`npx.cmd wrangler d1 list` e reaproveite o id existente (não crie outro).

## 4. Atualizar o `database_id`

Edite `wrangler.jsonc` e troque **somente** o valor:

```jsonc
"database_id": "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
```

✅ `database_id` deixa de ser `00000000-0000-0000-0000-000000000000`.
❌ Se ficar o placeholder, o deploy falha ao resolver o binding `DB` (erro de database not found).

Confira:

```powershell
Select-String -Path wrangler.jsonc -Pattern 'database_id'
```

## 5. Aplicar as migrations no banco remoto

```powershell
npx.cmd wrangler d1 migrations apply DB --remote
```

✅ Pede confirmação, aplica `0001_init.sql` e `0002_game.sql`, e informa que o backup foi
capturado. `--remote` é **obrigatório** (sem ele o alvo é o banco local).
❌ `no such table` depois: a ordem foi quebrada — `0001` deve vir antes de `0002`.
❌ Se já houver migrations aplicadas, o Wrangler **não** reaplica (tabela `d1_migrations`);
para conferir, `migrations list` mostra **apenas as pendentes** (saída vazia = tudo aplicado):

```powershell
npx.cmd wrangler d1 migrations list DB --remote
npx.cmd wrangler d1 execute DB --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
```

Esperado: `discord_users`, `project_records`, `sessions`, `oauth_states`, `games`,
`game_players`, `ships`, `ship_cells`, `shots`, `rate_limits` (+ `d1_migrations`).

## 6. Configurar variáveis e secrets

> ⏳ **O projeto Pages precisa existir.** Se ainda não existe, execute primeiro o passo
> **8a** (criar o projeto) e volte aqui. Ordem recomendada: **8a → 6 → 8b**.

Painel → **Workers & Pages → seu projeto → Settings → Variables and Secrets**, ambiente
**Production** (repita em Preview se quiser testar previews):

| Nome | Tipo | Obrigatória |
| --- | --- | --- |
| `DISCORD_CLIENT_ID` | texto | ✅ |
| `DISCORD_CLIENT_SECRET` | **secret** (encrypt) | ✅ |

Ou pela CLI (o valor é digitado no prompt, nunca no histórico):

```powershell
npx.cmd wrangler pages secret put DISCORD_CLIENT_ID     --project-name e26-2a-cc4a-8f84-61db-8f8b
npx.cmd wrangler pages secret put DISCORD_CLIENT_SECRET --project-name e26-2a-cc4a-8f84-61db-8f8b
npx.cmd wrangler pages secret list --project-name e26-2a-cc4a-8f84-61db-8f8b
```

✅ `secret list` mostra **apenas os nomes** das duas variáveis.
✅ `/api/auth/discord` responde **302** → `DISCORD_CLIENT_ID` presente (503 = ausente).
ℹ️ O `DISCORD_CLIENT_SECRET` só é comprovado no login real: se faltar, o callback volta com
`?auth_error=unavailable` (o valor nunca é exposto).
❌ Nome sem valor, ou `SESSION_SECRET` criado por engano (não é lido pelo código).
> Não coloque nada disso no `wrangler.jsonc` nem em arquivos versionados.

## 7. Configurar o Discord Developer Portal

1. https://discord.com/developers/applications → **New Application** (nome livre).
2. **OAuth2** → anote o **Client ID**; **Reset Secret** → copie o **Client Secret** uma única vez.
3. **OAuth2 → Redirects → Add Redirect**, exatamente:

```
https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev/api/auth/discord/callback
```

4. Para testar local, adicione também `http://localhost:8788/api/auth/discord/callback`.
5. **Scopes:** apenas `identify`. Não é preciso bot nem permissões de servidor.

✅ A URL aparece na lista de Redirects, **sem barra final** e **sem query string**.
❌ `Invalid OAuth2 redirect_uri` no login = URL divergente (barra final, http/https, outro host).

## 8. Publicar o projeto Pages com as Functions

### 8a. Criar o projeto (uma única vez)

```powershell
npx.cmd wrangler pages project create e26-2a-cc4a-8f84-61db-8f8b --production-branch exame
```

✅ `Successfully created project e26-2a-cc4a-8f84-61db-8f8b`.
❌ `project already exists` → siga direto para 8b.

Depois de criar, configure as variáveis do passo 6.

### 8b. Publicar

```powershell
npx.cmd wrangler pages deploy --branch exame
```

> ⚠️ **Produção ≠ preview:** o Pages publica no domínio raiz apenas o deployment cujo
> *branch* é o **production branch**. Este repositório trabalha na branch `exame`
> (o `main` do fork é só a base). Se você rodar o deploy em outra branch — ou se o
> production branch for `main` e você estiver em `exame` — o resultado vai para
> `exame.e26-2a-cc4a-8f84-61db-8f8b.pages.dev` (preview) e o domínio raiz fica vazio/antigo.
> Por isso: crie o projeto com `--production-branch exame` e passe `--branch exame`.

✅ Mostra o upload dos assets, o bundle das Functions e termina com
`Deployment complete! Take a peek over at https://<hash>.e26-2a-cc4a-8f84-61db-8f8b.pages.dev`.
❌ `Could not find functions directory` (ou deploy só com assets) → você rodou fora da raiz.
❌ `Database not found` → `database_id` errado (volte ao passo 4).
❌ O domínio raiz não muda, mas aparece uma URL `exame.…` → deploy foi para *preview*
(branch diferente do production branch).

⚠️ **Não** publique por drag-and-drop no painel: o painel não compila `functions/`.
⚠️ Projeto criado por Direct Upload **não** migra depois para Git integration.

## 9. Testar os endpoints de produção

```powershell
$base = "https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev"

curl.exe -s "$base/api/status"
curl.exe -s -o NUL -w "status=%{http_code}`n" "$base/api/me"
curl.exe -s -o NUL -w "auth=%{http_code}`n" "$base/api/auth/discord"
curl.exe -s -I "$base/" | Select-String -Pattern 'content-security|x-frame|cache-control'
```

✅ `/api/status` → `{"ok":true,...,"d1Connected":true}` (se `false`, o binding D1 está errado).
✅ `/api/me` sem cookie → **401** `UNAUTHENTICATED`.
✅ `/api/auth/discord` → **302** (variável presente). **503** = falta `DISCORD_CLIENT_ID`.
✅ `/` traz CSP, `X-Frame-Options: DENY` e `Cache-Control`.

## 10. Testar o login Discord real

1. Abra `https://e26-2a-cc4a-8f84-61db-8f8b.pages.dev` no navegador.
2. Clique em **Entrar com Discord** → autorize.
3. Deve voltar para `/` já logado, com avatar e `ID` no cabeçalho.

✅ Cabeçalho mostra `@username`, `ID` e `0V · 0D · 0J`.
❌ `?auth_error=state_invalid` → cookies bloqueados ou duplo clique no login; tente novamente.
❌ `?auth_error=auth_failed` → `DISCORD_CLIENT_SECRET` errado ou redirect não cadastrado.
❌ `?auth_error=unavailable` → D1 indisponível ou variáveis ausentes.

## 11. Criar uma partida entre dois usuários

Use **duas contas Discord diferentes** (ou uma conta + uma janela anônima com outra conta):

1. Conta A → **Criar partida** → anote o código de 6 caracteres.
2. Conta B (outra janela/navegador) → **Entrar por código** → cole o código.
3. Ambas veem **Posicionamento da frota**.

✅ A partida aparece em "Minhas partidas" nos dois lados, com status `Aguardando` → `Posicionamento`.
❌ `GAME_NOT_FOUND` → código digitado errado. `GAME_FULL` → alguém entrou antes.

## 12. Testar as regras do jogo em produção

Para cada jogador:

1. Posicione os 5 navios (botão **Posicionar ao acaso** acelera) e **Confirmar frota**.
2. Quando os dois confirmarem, o status vira **Fase de combate**.
3. Quem criou a partida começa; dispare no **Radar de ataque**.
4. Confira: `Água` (`•`), `Acerto` (`✕`), `Navio afundado` (`✖`), histórico numerado,
   "Navios restantes", e a vez passando para o outro.
5. Recarregue a página no meio do combate: tiros e turno devem continuar.
6. Teste **Desistir** (confirmação em `<dialog>`) → tela de resultado.

✅ Tudo acima coerente entre os dois navegadores.
❌ `NOT_YOUR_TURN` em sequência → os dois clicaram ao mesmo tempo (esperado, é proteção).
❌ Derrota/Vitória invertida → `winnerId` errado (registre para investigar).

## 13. Verificar logs e erros

```powershell
# últimas requisições do deployment (streaming)
npx.cmd wrangler pages deployment tail --project-name e26-2a-cc4a-8f84-61db-8f8b
```

Painel → **Workers & Pages → projeto → Deployments → (deployment) → Functions → Logs**.

✅ Requisições `200/201/204/302/401/403/404/409` conforme o esperado; **nenhum `500`**.
❌ `500 INTERNAL_ERROR` recorrente → capture a hora e o endpoint; quase sempre é binding
(DB ausente) ou variável faltando.

## 14. Validação final

```powershell
cd V:\dev\Avalia2026-2
node validar-local.mjs E26-2A-CC4A-8F84-61DB-8F8B
```

✅ **9/9**, incluindo o item 9 (deploy online).
❌ Item 9 ainda ⚠️ → a URL do README não responde ou não contém a chave no rodapé.

Checklist final de entrega:

- [ ] `/api/status` responde `d1Connected: true`
- [ ] login Discord funciona no domínio público
- [ ] partida completa entre dois usuários reais
- [ ] CSP/HSTS presentes na resposta do HTML
- [ ] nenhum `500` nos logs
- [ ] `validar-local.mjs` = 9/9
- [ ] commit + push + PR (somente após autorização)

---

## Anexo — Ordem exata (resumo de uma tela)

```
login → whoami → d1 create → colar database_id → d1 migrations apply DB --remote
→ pages project create (8a) → secrets (2) → Discord redirect
→ pages deploy --branch exame (8b)
→ /api/status → /api/auth/discord (302) → login real → partida 2 jogadores
→ tail/logs → validar-local (9/9)
```

## Anexo — Falhas mais prováveis e causa

| Sintoma | Causa provável |
| --- | --- |
| Site abre, `/api/*` dá 404 | deploy feito fora da raiz do projeto (Functions não enviadas) ou drag-and-drop |
| `/api/status` com `d1Connected: false` | `database_id` inválido/placeholder ou migrations não aplicadas |
| `/api/auth/discord` 503 `CONFIG_MISSING` | `DISCORD_CLIENT_ID` ausente no ambiente Production |
| `?auth_error=auth_failed` | `DISCORD_CLIENT_SECRET` errado ou redirect não cadastrado |
| `?auth_error=state_invalid` | cookie `bn_oauth` bloqueado (modo restrito/extensões) |
| `Database not found` no deploy | `database_id` não corresponde ao banco criado |
| CSS/JS não atualizam | cache do navegador; recarregue com Ctrl+F5 |
