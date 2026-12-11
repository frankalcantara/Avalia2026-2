# Bazar Quark — Loja Virtual (Cloudflare Pages + D1 + Discord OAuth2)

**Chave de auditoria:** `E26-2C-E967-3B4A-F5CE-503F`

Loja fictícia de periféricos e itens digitais. O primeiro login via Discord cria a conta no D1 com **1000 créditos**. O checkout é validado no servidor: saldo, estoque, dedução, baixa de estoque e recibo histórico.

- **URL do projeto:** `https://avaliacao-complementar.pages.dev`  
- **Repositório:** `https://github.com/benjamingehlmc/avaliacao-complementar`  
- **Licença:** MIT

## Stack
| Camada | Tecnologia |
|---|---|
| Cliente | HTML5, CSS3, JavaScript puro (sem frameworks) |
| Backend | Cloudflare Pages Functions (`functions/`) |
| Banco | Cloudflare D1 (`schema.sql`, `seed.sql`) |
| Login | Discord OAuth2 (`identify`): id, nome e avatar |

## Endpoints
| Método | Rota | Função |
|---|---|---|
| GET | `/api/auth/login` | Redireciona ao Discord (com `state` anti-CSRF) |
| GET | `/api/auth/callback` | Troca o código, cria/atualiza usuário e abre sessão |
| POST | `/api/auth/logout` | Encerra a sessão |
| GET | `/api/me` | Usuário logado e saldo |
| GET | `/api/products` | Catálogo |
| POST | `/api/checkout` | Valida e conclui a compra |
| GET | `/api/orders` | Histórico de pedidos |

## Regras de negócio (no servidor)
1. Preço e estoque são lidos do D1; o cliente só envia `id` e `qty`.
2. Rejeita saldo insuficiente (402), estoque insuficiente (409) e entradas inválidas (400).
3. Dedução, baixa de estoque e recibo ocorrem em um único `DB.batch` transacional. Os `CHECK (balance >= 0)` e `CHECK (stock >= 0)` impedem compras simultâneas de gerar saldo ou estoque negativo.

## Rodar localmente
```bash
npm i -g wrangler
wrangler d1 create loja-db            # copie o database_id para wrangler.toml
wrangler d1 execute loja-db --local --file=schema.sql
wrangler d1 execute loja-db --local --file=seed.sql
cp .dev.vars.example .dev.vars        # preencha as credenciais do Discord
wrangler pages dev public --d1 DB=loja-db
```
No portal do Discord, adicione o redirect `http://localhost:8788/api/auth/callback`.

## Agentes de IA
Veja [AGENTS.md](AGENTS.md). Skills em `.claude/skills/`, agentes em `.claude/agents/`.

## Testes
`BASE_URL=https://SEU-PROJETO.pages.dev node tests/validate.mjs`

## Licença
MIT, veja [LICENSE](LICENSE).
