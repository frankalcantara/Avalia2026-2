# Projeto #1: Jogo da Velha Assíncrono com Ranking

- **Modalidade:** Projeto de Exame / Recuperação (Valendo 100 pontos · Prazo: 10/12/2026 23:59)
- **Estudante:** Eduarda Nozykowski
- **Turma:** 3A
- **Chave Única:** `E26-3A-D002-FA8A-4833-07CD`
- **URL_CLOUDFLARE:** `https://avalia2026-2-d7q.pages.dev` *(Atualize com a URL pública real do seu deploy na Cloudflare antes de abrir o Pull Request)*

---

## Especificação do Projeto

Desenvolva uma aplicação web de Jogo da Velha na qual estudantes desafiam colegas em partidas assíncronas ou jogam contra um algoritmo local (Minimax). O acesso ao sistema deve ser autenticado exclusivamente via OAuth2 do Discord, importando o identificador único (user_id), nome de usuário e avatar para compor o perfil do jogador na interface construída com HTML, CSS e JavaScript puro.

Toda a lógica de validação de jogadas e verificação de vitória deve ocorrer nas Cloudflare Pages Functions para evitar manipulação no cliente. O estado de cada tabuleiro, o histórico de partidas e a pontuação para o cálculo de ranking (Elo ou somatório simples) devem ser persistidos no Cloudflare D1, permitindo que o usuário feche o navegador e retome suas partidas em andamento a qualquer momento.

---

## Como Publicar esta Subpasta no Cloudflare Pages + D1 + Discord OAuth2

1. No painel da Cloudflare (**Workers & Pages** → **Create** → **Pages** → **Connect to Git**), selecione o seu fork do repositório `Avalia2026-2`.
2. Configure os parâmetros de build apontando para esta subpasta:
   - **Root directory (Diretório raiz):** `E26-3A-D002-FA8A-4833-07CD`
   - **Build command:** *(deixe em branco — HTML/CSS/JS puro)*
   - **Build output directory:** `public`
3. Crie o banco de dados D1 e aplique a migração inicial (no terminal do laboratório usando Scoop):
   ```powershell
   cd E26-3A-D002-FA8A-4833-07CD
   npx.cmd wrangler d1 create db-e26-3a-d002-fa8a-4833-07cd
   # Copie o database_id gerado para o arquivo wrangler.jsonc e execute:
   npx.cmd wrangler d1 migrations apply DB --remote
   ```
4. **Vincule o Banco D1 ao seu Cloudflare Pages (Obrigatório para ativar env.DB):**
   - No painel da Cloudflare: acesse seu projeto Pages → **Settings** → **Functions** → **D1 database bindings**.
   - Clique em **Add binding**:
     - **Variable name:** `DB`
     - **D1 database:** selecione o banco que você criou (`db-e26-3a-d002-fa8a-4833-07cd`).
5. **Configuração do Discord OAuth2 (Obrigatório para autenticação real):**
   - Acesse o **Discord Developer Portal** (https://discord.com/developers/applications) e crie uma nova Application.
   - Na aba **OAuth2**:
     - Copie o **Client ID** e gere o **Client Secret**.
     - Em **Redirects**, adicione a URL exata do deploy:
       `https://avalia2026-2-d7q.pages.dev/api/auth/discord/callback`
   - No painel do seu projeto no Cloudflare Pages:
     - Acesse **Settings** → **Environment variables**.
     - Adicione as variáveis de ambiente:
       - `DISCORD_CLIENT_ID`
       - `DISCORD_CLIENT_SECRET`
6. Atualize o campo **URL_CLOUDFLARE** no topo deste `README.md` com o endereço público gerado pela Cloudflare.
7. Na raiz do repositório, execute `node validar-local.mjs E26-3A-D002-FA8A-4833-07CD` para validar todos os critérios antes de fazer o commit e abrir o Pull Request.

