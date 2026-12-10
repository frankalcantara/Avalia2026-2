# Projeto #44: Estruturador Hierárquico de Ideias (Outliner Web)

- **Modalidade:** Projeto de Exame / Recuperação (Valendo 100 pontos · Prazo: 10/12/2026 23:59)
- **Estudante:** Gustavo Scherer Vieira
- **Turma:** 2A
- **Chave Única:** `E26-2A-CDDC-B9C6-6AAA-A454`
- **URL_CLOUDFLARE:** `https://editor-listas-2027.pages.dev/` *(Atualize com a URL pública real do seu deploy na Cloudflare antes de abrir o Pull Request)*

---

## Especificação do Projeto

Construa um editor de listas hierárquicas aninhadas (estilo Workflowy) voltado para estruturação de tópicos de artigos e arquitetura de sistemas. Utilizando apenas JavaScript vanilla e manipulação de árvores DOM, o usuário deve conseguir criar nós, indentar ou recuar níveis hierárquicos (usando botões ou atalhos de teclado como Tab e Shift+Tab) e colapsar/expandir ramos inteiros da árvore.

A árvore de elementos de cada usuário autenticado pelo Discord é serializada ou mapeada com ponteiros de parent_id no banco de dados Cloudflare D1. O sistema deve sincronizar as alterações com o backend serverless e permitir focar a visualização (zoom in) em qualquer nó específico da hierarquia para trabalhar em subproblemas isoladamente.

---

## Como Publicar esta Subpasta no Cloudflare Pages + D1 + Discord OAuth2

1. No painel da Cloudflare (**Workers & Pages** → **Create** → **Pages** → **Connect to Git**), selecione o seu fork do repositório `Avalia2026-2`.
2. Configure os parâmetros de build apontando para esta subpasta:
   - **Root directory (Diretório raiz):** `E26-2A-CDDC-B9C6-6AAA-A454`
   - **Build command:** *(deixe em branco — HTML/CSS/JS puro)*
   - **Build output directory:** `public`
3. Crie o banco de dados D1 e aplique a migração inicial (no terminal do laboratório usando Scoop):
   ```powershell
   cd E26-2A-CDDC-B9C6-6AAA-A454
   npx.cmd wrangler d1 create db-e26-2a-cddc-b9c6-6aaa-a454
   # Copie o database_id gerado para o arquivo wrangler.jsonc e execute:
   npx.cmd wrangler d1 migrations apply DB --remote
   ```
4. **Vincule o Banco D1 ao seu Cloudflare Pages (Obrigatório para ativar env.DB):**
   - No painel da Cloudflare: acesse seu projeto Pages → **Settings** → **Functions** → **D1 database bindings**.
   - Clique em **Add binding**:
     - **Variable name:** `DB`
     - **D1 database:** selecione o banco que você criou (`db-e26-2a-cddc-b9c6-6aaa-a454`).
5. **Configuração do Discord OAuth2 (Obrigatório para autenticação real):**
   - Acesse o **Discord Developer Portal** (https://discord.com/developers/applications) e crie uma nova Application.
   - Na aba **OAuth2**:
     - Copie o **Client ID** e gere o **Client Secret**.
     - Em **Redirects**, adicione a URL exata do deploy:
       `https://e26-2a-cddc-b9c6-6aaa-a454.pages.dev/api/auth/discord/callback`
   - No painel do seu projeto no Cloudflare Pages:
     - Acesse **Settings** → **Environment variables**.
     - Adicione as variáveis de ambiente:
       - `DISCORD_CLIENT_ID`
       - `DISCORD_CLIENT_SECRET`
6. Atualize o campo **URL_CLOUDFLARE** no topo deste `README.md` com o endereço público gerado pela Cloudflare.
7. Na raiz do repositório, execute `node validar-local.mjs E26-2A-CDDC-B9C6-6AAA-A454` para validar todos os critérios antes de fazer o commit e abrir o Pull Request.
