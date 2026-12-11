# Projeto #36: Sistema de Reserva de Salas de Estudo e Laboratórios

- **Modalidade:** Projeto de Exame / Recuperação (Valendo 100 pontos · Prazo: 10/12/2026 23:59)
- **Estudante:** Giovanne Antonio Brambila
- **Turma:** 2B
- **Chave Única:** `E26-2B-DFA1-3E73-7168-45BD`
- **URL_CLOUDFLARE:** `https://e26-2b-dfa1-3e73-7168-45bd.pages.dev`
- **Repositório:** https://github.com/Giovanne-Brambila/Avalia2026-2 (branch `exame-e26`, pasta `E26-2B-DFA1-3E73-7168-45BD/`)
- **Licença:** MIT (arquivo `LICENSE`)

---

## Sobre o Projeto

Aplicação para controle de ocupação de salas de reunião, cabines de estudo e bancadas de laboratório. A interface exibe uma grade horária diária para cada espaço cadastrado, com cores distintas para horário livre, reserva do próprio usuário, reserva de terceiros e horário indisponível. O login é feito com Discord OAuth2 (`user_id`, nome e avatar) e as reservas ficam no Cloudflare D1.

## Regras de Negócio (validadas no servidor)

As regras ficam em `functions/api/reservas.js`, e a interface só reflete o resultado:

1. **Sem reserva em horário passado.** Compara a data e a hora com o horário de Brasília (`America/Sao_Paulo`). Resposta `422`.
2. **Sem sobreposição na mesma sala.** A restrição `UNIQUE (sala_id, data, hora_inicio)` do D1 impede duas reservas no mesmo horário e sala. Resposta `409`.
3. **Máximo de 2 horas de reserva ativa por estudante por dia.** A contagem e a inserção acontecem no mesmo `INSERT ... SELECT ... WHERE (SELECT COUNT(*) ...) < 2`, de forma atômica. Resposta `422`.

Além disso: cada reserva dura 1 hora, entre 08:00 e 21:00; só o dono pode cancelar a própria reserva; todas as rotas de reservas exigem sessão (`401` sem login) e validam os dados de entrada (`400`).

## Endpoints

| Rota | Método | Descrição |
|---|---|---|
| `/api/auth/discord` | GET | Inicia o login com o Discord |
| `/api/auth/discord/callback` | GET | Conclui o login, grava o usuário no D1 e cria a sessão |
| `/api/me` | GET / DELETE | Dados do usuário logado / logout |
| `/api/salas` | GET | Lista as salas |
| `/api/reservas?data=AAAA-MM-DD` | GET | Reservas do dia |
| `/api/reservas` | POST | Cria uma reserva (`salaId`, `data`, `hora`) |
| `/api/reservas?id=N` | DELETE | Cancela uma reserva própria |
| `/api/status` | GET | Diagnóstico somente leitura |

A sessão é um cookie `HttpOnly`, `Secure` e `SameSite=Lax`, assinado com HMAC-SHA256 (`SESSION_SECRET`) e com validade de 24 horas.

## Estrutura da Pasta

```
E26-2B-DFA1-3E73-7168-45BD/
├── public/        index.html, styles.css, reservas.css, app.js (HTML5, CSS3 e JavaScript puro)
├── functions/     Cloudflare Pages Functions (api/, _shared/session.js)
├── migrations/    0001_init.sql, 0002_reservas.sql
├── skills/        skills usados pelos agentes
├── testes/        RESULTADOS.md e prints dos testes
├── AGENTS.md      agentes, harness e skills
├── wrangler.jsonc configuração do D1
└── LICENSE        MIT
```

## Como Publicar no Cloudflare Pages + D1 + Discord OAuth2

1. No painel da Cloudflare (**Workers & Pages** → **Create** → **Pages** → **Connect to Git**), selecione o fork `Avalia2026-2`, com o nome de projeto `e26-2b-dfa1-3e73-7168-45bd` e a branch de produção `exame-e26`.
2. Configure o build:
   - **Root directory:** `E26-2B-DFA1-3E73-7168-45BD`
   - **Build command:** em branco (HTML/CSS/JS puro)
   - **Build output directory:** `public`
3. Crie o banco D1 e as tabelas:
   ```powershell
   cd E26-2B-DFA1-3E73-7168-45BD
   npx.cmd wrangler d1 create reservas-salas-db
   # copie o database_id para o wrangler.jsonc (binding "DB") e execute:
   npx.cmd wrangler d1 execute reservas-salas-db --remote --file=migrations/0001_init.sql
   npx.cmd wrangler d1 execute reservas-salas-db --remote --file=migrations/0002_reservas.sql
   ```
4. O binding `DB` é declarado no `wrangler.jsonc`. Confirme em **Settings → Bindings** que `DB` aponta para `reservas-salas-db`.
5. No **Discord Developer Portal**, crie uma Application. Em **OAuth2**, copie o Client ID, gere o Client Secret e cadastre em **Redirects**:
   `https://e26-2b-dfa1-3e73-7168-45bd.pages.dev/api/auth/discord/callback`
6. No projeto do Cloudflare Pages, em **Settings → Variables and secrets**, cadastre `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` e `SESSION_SECRET` (uma string aleatória longa). Os valores não ficam no repositório.
7. Faça um novo deploy para as variáveis valerem.
8. Na raiz do repositório, execute `node validar-local.mjs E26-2B-DFA1-3E73-7168-45BD` antes de abrir o Pull Request.

## Agentes e Testes

- Agentes, harness e skills: [`AGENTS.md`](./AGENTS.md)
- Resultados e evidências dos testes: [`testes/RESULTADOS.md`](./testes/RESULTADOS.md)

## Licença

Distribuído sob a licença MIT. Veja o arquivo [`LICENSE`](./LICENSE).
