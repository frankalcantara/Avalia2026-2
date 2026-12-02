# Projeto #6: Campo Minado com Tabela de Recordes

- **Modalidade:** Projeto de Exame / Recuperação (Valendo 100 pontos · Prazo: 10/12/2026 23:59)
- **Estudante:** Eduardo Grabowski dos Santos
- **Turma:** 3A · **RA:** 2025207270
- **Chave Única:** `E26-3A-3784-CCFA-CD46-AA06`
- **URL_CLOUDFLARE:** `https://e26-3a-3784-ccfa-cd46-aa06.pages.dev` *(atualize com a URL pública real do deploy antes de abrir o Pull Request)*

---

## O que é

Campo Minado jogado no navegador, com **tabuleiros personalizáveis**, login obrigatório via **Discord OAuth2** e **tabela de recordes globais**.
O diferencial de segurança: **o cliente nunca conhece a posição das minas**. A matriz real é gerada e guardada no **Cloudflare D1**, associada à sessão Discord do jogador; cada jogada é uma chamada à API (Cloudflare Pages Functions), que devolve o número de minas vizinhas ou encerra a partida em caso de explosão. O tempo final é medido **pelo servidor** e, em caso de vitória, entra nos recordes globais.

## Funcionalidades

- Dificuldades prontas (fácil 9×9/10, médio 16×16/40, difícil 16×30/99) e **tabuleiro personalizado** (linhas 5–30, colunas 5–40, minas até linhas·colunas − 9).
- **Clique esquerdo** revela a célula; **clique direito** (ou toque longo / modo bandeira no celular) marca bandeira.
- Quando o servidor informa que não há minas no perímetro (valor `0`), o JavaScript do cliente abre as áreas vazias adjacentes por **recursão no DOM** (`abrirNoDom`).
- Primeiro clique sempre seguro (as minas só são sorteadas na primeira jogada, fora da zona 3×3 clicada).
- Cronômetro oficial no servidor, recordes globais por configuração (um melhor tempo por jogador), top 20.
- Retomada da partida ao recarregar a página.

## Stack e arquitetura

| Camada | Tecnologia |
|---|---|
| Interface | HTML5 + CSS3 + JavaScript puro (Vanilla JS), sem frameworks |
| API | Cloudflare Pages Functions (`functions/api/**`) |
| Banco | Cloudflare D1 (SQLite) — `migrations/0001_init.sql` |
| Login | Discord OAuth2 (`/api/auth/discord`, `/api/auth/discord/callback`), sessão por cookie `HttpOnly` |
| Núcleo do jogo | `src/minesweeper.js` (módulo puro, testado) |

```
E26-3A-3784-CCFA-CD46-AA06/
├── public/        # front-end (HTML5/CSS3/JS puro) — chave no <footer>
├── functions/     # Cloudflare Pages Functions (API + OAuth2 Discord)
├── src/           # núcleo do jogo e helpers compartilhados
├── migrations/    # esquema D1
├── tests/         # testes automatizados (node --test)
├── docs/          # contrato da API e relatório de validação
├── agents/        # definições dos 3 agentes
├── skills/        # SKILL.md usados pelos agentes
├── AGENTS.md      # agentes + harness
├── LICENSE        # MIT
└── wrangler.jsonc # binding D1 (DB)
```

Contrato completo das rotas: [`docs/API.md`](./docs/API.md).

### Segurança

- Matriz de minas só no D1; nenhuma resposta a revela antes do fim da partida.
- Todas as regras (limites, vitória, tempo, recorde) validadas no servidor; SQL sempre parametrizado.
- Sessão por token aleatório; no D1 fica apenas o SHA-256. Cookie `HttpOnly`, `SameSite=Lax`, `Secure` em HTTPS.
- `state` do OAuth2 conferido; checagem de `Origin` nas rotas `POST`; trava otimista contra jogadas simultâneas.
- CSP estrita (`public/_headers`) e `textContent` para qualquer nome vindo do Discord.

## Como rodar os testes

```powershell
node --test
```

(Os testes de integração das rotas usam `node:sqlite`, disponível no Node 22+; sem ele, esses testes são ignorados e os do núcleo continuam.)

## Como publicar (Cloudflare Pages + D1 + Discord)

1. **Cloudflare Pages:** *Workers & Pages → Create → Pages → Connect to Git* → seu fork de `Avalia2026-2`.
   - **Project name:** `e26-3a-3784-ccfa-cd46-aa06` (resulta em `https://e26-3a-3784-ccfa-cd46-aa06.pages.dev`)
   - **Root directory:** `E26-3A-3784-CCFA-CD46-AA06`
   - **Build command:** *(vazio)* · **Build output directory:** `public`
2. **D1** (dentro desta pasta):
   ```powershell
   npx.cmd wrangler d1 create db-e26-3a-3784-ccfa-cd46-aa06
   # copie o database_id para wrangler.jsonc, depois:
   npx.cmd wrangler d1 migrations apply DB --remote
   ```
   No painel: projeto Pages → *Settings → Functions → D1 database bindings* → `DB` = banco criado.
3. **Discord:** em <https://discord.com/developers/applications> crie uma Application → *OAuth2*:
   - Redirect: `https://e26-3a-3784-ccfa-cd46-aa06.pages.dev/api/auth/discord/callback`
   - No Pages → *Settings → Environment variables*: `DISCORD_CLIENT_ID` e `DISCORD_CLIENT_SECRET` (marque o secret como *Encrypt*).
4. Faça um novo deploy (push no fork ou *Retry deployment*) e acesse a URL.

## Rastreabilidade

Chave Única: **E26-3A-3784-CCFA-CD46-AA06** (também no `<footer>` da aplicação).

## Licença

MIT — veja [`LICENSE`](./LICENSE).
