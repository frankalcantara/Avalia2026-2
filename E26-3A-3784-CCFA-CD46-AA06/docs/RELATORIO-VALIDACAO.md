# Relatório de Validação — Campo Minado (E26-3A-3784-CCFA-CD46-AA06)

Agente 3 (testador independente). Escopo de escrita: `tests/**` e este relatório. Código de produção não foi alterado.
Ambiente: Node v22.23.5 (`node:sqlite` disponível).

## O que foi testado

- `tests/minesweeper.test.mjs` (19 testes): validação de config (presets, tipos, limites 5–30 / 5–40 / 1..L·C−9), 1000 sorteios com 1º clique (e vizinhos) nunca mina e nº exato de minas, cascata, bandeira bloqueando abertura, vitória.
- `tests/helpers/d1-fake.mjs`: D1 simulado (`prepare/bind/first/all/run/batch`) sobre `node:sqlite`, aplicando `migrations/0001_init.sql`.
- `tests/api.test.mjs`: integração de todas as rotas com `Request` reais passando por `_middleware.js` (Origin), `fetch` do Discord mockado. Cobre contrato de `docs/API.md` (códigos 200/201/302/400/401/403/404/409/500), anti-trapaça (nenhuma resposta ativa contém `minas_mapa`/`minasReveladas`/`explodiu`; jogo de outro usuário 404; jogada após fim 409; coordenadas negativas/fracionárias/string/fora 400; corpo não-JSON 400; Origin diferente/ausente 403; sem cookie 401), trava otimista (409 CONFLITO), tempo calculado no servidor, recorde só melhora, leaderboard ordenado/um por jogador/top 20/desempate, OAuth (state inválido, falhas do Discord, só SHA-256 da sessão no D1, cookies HttpOnly), análise estática de SQL (sempre `bind`).
- `tests/frontend-static.test.mjs` (11 testes): `<footer>` com a chave, sem `innerHTML`/eval, sem framework, sem script/estilo inline, CSP, avatar só do CDN do Discord, ids/rotas consistentes.

## Resultado de `node --test` (saída real)

Resumo: 77 testes, 74 passaram, 3 falharam (todas as 3 falhas são o mesmo defeito de produção, BUG-1).

```
    not ok 5 - dificuldade '__proto__'/'toString' deve ser 400 e não 500 (BUG-1)
not ok 3 - POST /api/game/new
    not ok 2 - leaderboard?dificuldade=__proto__ deve ser 400 (BUG-1)
not ok 7 - leaderboard e recordes
not ok 22 - preset com nome herdado de Object.prototype é rejeitado (BUG-1)
# tests 77
# suites 8
# pass 74
# fail 3
# cancelled 0
# skipped 0
```

Detalhe das falhas:
```
not ok - preset com nome herdado de Object.prototype é rejeitado (BUG-1)   -> validarConfig({dificuldade:"__proto__"}) = {"ok":true,"config":{}}
not ok - POST /api/game/new: dificuldade '__proto__'/'toString'/'constructor' deve ser 400 (BUG-1)   -> esperado 400, obtido 500
not ok - leaderboard?dificuldade=__proto__ deve ser 400 (BUG-1)   -> esperado 400, obtido 200 {"config":{"chave":"undefinedxundefinedxundefined"},"recordes":[]}
```

## Rubrica: `validar-local.mjs`

Comando: `cd /tmp/validacao && node /tmp/ref/repo/validar-local.mjs E26-3A-3784-CCFA-CD46-AA06` (cópia da pasta do projeto)

```
  RELATÓRIO DE PRÉ-VALIDAÇÃO LOCAL (E26-3A-3784-CCFA-CD46-AA06)
==================================================================
  ✅ [OK]     1. Arquivo LICENSE (MIT)
  ✅ [OK]     2. Chave Única no README.md
  ✅ [OK]     3. Chave Única no rodapé do HTML
  ✅ [OK]     4. Documento AGENTS.md (Mín. 3 agentes)
  ✅ [OK]     5. Agente de Teste e Validação documentado
  ✅ [OK]     6. Arquivos de Skills na pasta skills/
  ✅ [OK]     7. Frontend HTML/CSS/JS Puro (Sem frameworks proibidos)
  ✅ [OK]     8. Backend Cloudflare Functions + D1 + Discord OAuth2
  ⚠️ [PENDENTE] 9. Deploy Online na Cloudflare (https://e26-3a-3784-ccfa-cd46-aa06.pages.dev)
==================================================================

⚠️ Atenção: 1 item(ns) precisam de revisão antes da entrega final.
```
Item 9 (URL online) pendente: esperado, deploy não verificado aqui (README ainda diz para atualizar a URL real).

## Bugs de produção encontrados (não corrigidos)

### BUG-1 (médio) — `dificuldade` herdada de `Object.prototype` é aceita como preset válido
- Arquivo: `src/minesweeper.js`, linha 29 (`const p = PRESETS[entrada.dificuldade]; if (!p) ...`). Afeta `POST /api/game/new` (`functions/api/game/new.js`) e `GET /api/leaderboard` (`functions/api/leaderboard.js`, via `configDaQuery`).
- Evidência: `validarConfig({dificuldade:"__proto__"})` (também `toString`, `constructor`, `hasOwnProperty`, `valueOf`) devolve `{"ok":true,"config":{}}`. Em `/api/game/new` o `INSERT` recebe `undefined` no `bind` e a rota responde 500 `ERRO_INTERNO` (esperado: 400 `CONFIG_INVALIDA`). Em `/api/leaderboard?dificuldade=__proto__` responde 200 com `chave: "undefinedxundefinedxundefined"`. Não há vazamento de dados nem escrita indevida, mas viola o contrato (400 CONFIG_INVALIDA) e gera 500 por entrada do cliente.
- Correção sugerida: `if (!Object.hasOwn(PRESETS, entrada.dificuldade)) return { ok:false, erro:"Dificuldade desconhecida." };` antes de ler `PRESETS[...]`.

### Observação (baixa) — `node --test tests/` falha em Node 22
- `package.json` (script `test`) e o comando pedido usam `node --test tests/`. No Node 22.23.5 o diretório é tratado como módulo: `Error: Cannot find module '.../tests'` (0 testes executados). Funciona com `node --test` (descoberta automática de `*.test.mjs`) ou com glob `node --test tests/*.test.mjs`.
- Correção sugerida: alterar o script `test` em `package.json` para `node --test` (ou `node --test tests/*.test.mjs`) e a documentação correspondente. Os testes de `tests/` foram executados com `node --test`.

## Não encontrado (verificado e OK)
Sem vazamento de minas em respostas ativas; autorização por dono do jogo; Origin/CSRF; token de sessão só como hash; `state` OAuth validado em tempo constante; SQL somente com `bind`; relógio do servidor; recorde só melhora; front sem `innerHTML`/inline/frameworks e com a chave no `<footer>`.

Limitações: D1 simulado em `node:sqlite` (sem a atomicidade real do D1 em concorrência de borda); deploy online e navegador real não foram testados.

---

## Reteste após correções (orquestrador)

- **BUG-1 corrigido** em `src/minesweeper.js` (`Object.hasOwn(PRESETS, ...)` antes de ler o preset).
- **Script de teste corrigido** em `package.json` (`node --test`, descoberta automática).
- Saída real do reteste (`node --test`): `# tests 77 · # pass 77 · # fail 0 · # skipped 0`.
- Pendente (só possível após o deploy): item 9 do `validar-local.mjs` (URL online na Cloudflare) e o fluxo OAuth real com o Discord.
