---
name: teste-validacao
description: Protocolo do agente Tester para auditar requisitos eliminatórios, validações de backend, segurança, integridade do D1 e aderência à rubrica de 100 pontos do Exame 2026.
---

# Skill: Teste, Auditoria e Validação

## Quando usar

Use esta skill em toda revisão do projeto, antes de qualquer commit/PR e ao investigar defeitos ou riscos de segurança.

## 1. Requisitos eliminatórios (nota zero se falhar)

| Item | Como verificar |
| --- | --- |
| Isolamento da subpasta | `git status` não pode mostrar mudanças fora de `E26-2A-CC4A-8F84-61DB-8F8B/` |
| Prazo | Entrega até 10/12/2026 23:59 (BRT) |
| PR no repositório oficial | PR aberto em `frankalcantara/Avalia2026-2` antes do prazo |
| Deploy funcional | URL pública HTTPS na Cloudflare respondendo |
| Chave válida | `E26-2A-CC4A-8F84-61DB-8F8B` no README e no rodapé |
| Tema correto | Batalha Naval Tático (não reutilizar o P26) |
| Repositório público + MIT | Fork público, `LICENSE` MIT |
| Autoria | Código original, sem plágio |

## 2. Matriz de testes do backend

| # | Cenário | Entrada | Esperado |
| --- | --- | --- | --- |
| 1 | Frota fora dos limites | navio em `row=8, size=5, H` | `400` |
| 2 | Frota sobreposta | dois navios na mesma célula | `409` |
| 3 | Orientação inválida | `orientation="X"` | `400` |
| 4 | Frota incompleta/duplicada | menos de 5 navios / segundo envio | `400/409` |
| 5 | Tiro sem sessão | `POST /shots` sem cookie | `401` |
| 6 | Tiro forjando usuário | `body.userId` de outro jogador | ignorar corpo; usar sessão |
| 7 | Tiro fora da vez | jogador errado | `409` |
| 8 | Tiro repetido | mesma `(row,col)` | `409` |
| 9 | Coordenada inválida | `row=10`, `col=-1`, string | `400` |
| 10 | Tiro após fim | partida `finished` | `409` |
| 11 | Vazamento da matriz | `GET /games/:id` | sem posições do oponente |
| 12 | IDOR | partida de terceiros | `404` (não confirma existência) |
| 13 | SQL injection | `username="' OR 1=1--"` | tratado como texto |
| 14 | XSS | `username="<img onerror=...>"` | renderizado como texto |
| 15 | CSRF | `POST` com `Origin` externo | rejeitado |

## 3. Segurança

- Cookie de sessão `HttpOnly; SameSite=Lax` (+ `Secure` em https). A sessão é **opaca**: só `sha256(token)` fica no D1, não há HMAC nem `SESSION_SECRET`.
- Nenhum segredo em código, README, logs ou respostas.
- Erros não vazam stack trace nem schema.
- Rate limit para disparos, criação, entrada em partida e OAuth.
- `user_id` sempre derivado da sessão; qualquer `userId`/`owner`/`result`/`size` no corpo é ignorado.
- IDOR sempre `404` (não confirma existência da partida), nunca `403`.

## 4. Rubrica (100 pontos)

1. Deploy online e funcional — 25
2. Serverless + D1 + Discord OAuth2 — 25
3. Interface HTML/CSS/JS vanilla — 15
4. ≥3 agentes reais + 1 de teste + harness + skills — 25
5. Repositório público + MIT + chave + AVA — 10

## 5. Comandos de verificação

```powershell
# a partir de V:\dev\Avalia2026-2
node validar-local.mjs E26-2A-CC4A-8F84-61DB-8F8B

# a partir da pasta do projeto
node --check public/app.js
node --test tests/            # 84 testes (unit + API + schema + hardening)
git status --short
git diff --stat
```

### 5.1 Interface no navegador real

Quando o MCP Browse estiver conectado, validar: login, lobby, criar/entrar por
código, sala de espera, posicionamento H/V, combate, resultado, F5 no meio da
partida, 360/768/1280 px, console sem erros e rede sem falhas.

## 6. Formato do relatório

- Veredito: **APTO** ou **APTO COM RESSALVAS** ou **NÃO APTO**.
- Achados por severidade com arquivo/linha e evidência reproduzível.
- Cobertura dos eliminatórios (✅/❌/⚠️).
- Riscos residuais e bloqueios.
