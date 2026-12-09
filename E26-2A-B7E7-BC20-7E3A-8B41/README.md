# Projeto #20: Gerenciador de Horas Complementares

- **Modalidade:** Projeto de Exame / Recuperação (Valendo 100 pontos · Prazo: 10/12/2026 23:59)
- **Estudante:** Gabriel Henrique Mendes
- **Turma:** 2A
- **Chave Única:** `E26-2A-B7E7-BC20-7E3A-8B41`
- **URL_CLOUDFLARE:** `https://projeto-e26-2a-b7e7-bc20-7e3a-8b41.pages.dev/`

---

## Especificação do Projeto

Desenvolva um sistema de controle de atividades formativas exigidas para a graduação. Após autenticar-se com o Discord, o estudante registra eventos, cursos ou projetos de extensão realizados, informando a categoria (ensino, pesquisa, extensão), a carga horária total e o link externo para o certificado digital.

A lógica de negócios, validada nas Cloudflare Pages Functions antes da gravação no D1, deve aplicar as regras de teto máximo de horas por categoria (ex: máximo de 60 horas em uma única modalidade). O painel principal em HTML/CSS deve exibir barras de progresso detalhando quantas horas já foram validadas em cada eixo e quanto falta para integralizar a exigência curricular.

---

## Como Publicar esta Subpasta no Cloudflare Pages + D1 + Discord OAuth2

1. No painel da Cloudflare (**Workers & Pages** → **Create** → **Pages** → **Connect to Git**), selecione o seu fork do repositório `Avalia2026-2`.
2. Configure os parâmetros de build apontando para esta subpasta:
   - **Root directory (Diretório raiz):** `E26-2A-B7E7-BC20-7E3A-8B41`
   - **Build command:** *(deixe em branco — HTML/CSS/JS puro)*
   - **Build output directory:** `public`
3. Crie o banco de dados D1 e aplique a migração inicial (no terminal do laboratório usando Scoop):
   ```powershell
   cd E26-2A-B7E7-BC20-7E3A-8B41
   npx.cmd wrangler d1 create db-e26-2a-b7e7-bc20-7e3a-8b41
   # Copie o database_id gerado para o arquivo wrangler.jsonc e execute:
   npx.cmd wrangler d1 migrations apply DB --remote
   ```
4. **Vincule o Banco D1 ao seu Cloudflare Pages (Obrigatório para ativar env.DB):**
   - No painel da Cloudflare: acesse seu projeto Pages → **Settings** → **Functions** → **D1 database bindings**.
   - Clique em **Add binding**:
     - **Variable name:** `DB`
     - **D1 database:** selecione o banco que você criou (`db-e26-2a-b7e7-bc20-7e3a-8b41`).
5. **Configuração do Discord OAuth2 (Obrigatório para autenticação real):**
   - Acesse o **Discord Developer Portal** (https://discord.com/developers/applications) e crie uma nova Application.
   - Na aba **OAuth2**:
     - Copie o **Client ID** e gere o **Client Secret**.
     - Em **Redirects**, adicione a URL exata do deploy:
      `https://projeto-e26-2a-b7e7-bc20-7e3a-8b41.pages.dev/api/auth/discord/callback`
   - No painel do seu projeto no Cloudflare Pages:
     - Acesse **Settings** → **Environment variables**.
     - Adicione as variáveis de ambiente:
       - `DISCORD_CLIENT_ID`
       - `DISCORD_CLIENT_SECRET`
       - `SESSION_SECRET` (string aleatória longa e secreta, usada para assinar as sessões)
       - `DB` (binding do banco D1 configurado no painel Pages)

    A variável `SESSION_SECRET` não deve ser compartilhada ou enviada ao frontend.
6. Consulte [EVIDENCIAS.md](EVIDENCIAS.md) para o resumo dos testes manuais de produção relatados pelo estudante.
7. Na raiz do repositório, execute `node validar-local.mjs E26-2A-B7E7-BC20-7E3A-8B41` para validar todos os critérios antes de fazer o commit e abrir o Pull Request.

## Teste OAuth local no Wrangler

Execute o projeto com o endereço efetivamente usado pelo navegador:

```sh
npx wrangler pages dev public --port 8788
```

Cadastre no Discord o Redirect URI exato correspondente ao endereço exibido pelo Wrangler. Em HTTP local, por exemplo:

```text
http://127.0.0.1:8788/api/auth/discord/callback
```

O backend usa `url.origin` automaticamente para montar esse URI. Portanto, ao usar `localhost` em vez de `127.0.0.1`, cadastre o mesmo endereço no Discord.

Em HTTPS de produção, o cookie recebe `Secure`; no HTTP local, ele permanece `HttpOnly` e `SameSite=Lax`, mas não recebe `Secure`, permitindo o teste do navegador local.

## Contratos da API do Backend

### `GET /api/me`
Retorna o usuário da sessão atual.

Resposta `200`:
```json
{
  "ok": true,
  "user": {
    "userId": "123456789",
    "username": "Nome",
    "avatar": "https://cdn.discordapp.com/avatars/123456789/hash.png"
  }
}
```

Sem sessão autenticada, resposta `401`:
```json
{
  "ok": false,
  "error": "Unauthorized",
  "message": "Usuário não autenticado."
}
```

### `POST /api/activities`
Corpo JSON esperado:
```json
{
  "title": "Curso de Desenvolvimento",
  "category": "ensino",
  "hours": 20,
  "certificateUrl": "https://example.com/certificado"
}
```

Categorias aceitas: `ensino`, `pesquisa` e `extensao`.

Resposta `201`:
```json
{
  "ok": true,
  "activity": {
    "title": "Curso de Desenvolvimento",
    "category": "ensino",
    "hours": 20,
    "certificateUrl": "https://example.com/certificado"
  }
}
```

Erros possíveis: `400` para JSON ou campos inválidos, `401` sem autenticação e `409` ao ultrapassar os limites.

### `GET /api/activities`
Lista apenas as atividades do usuário autenticado e devolve o progresso calculado no servidor.

Resposta `200`:
```json
{
  "ok": true,
  "chave": "E26-2A-B7E7-BC20-7E3A-8B41",
  "activities": [],
  "summary": {
    "totalLimit": 180,
    "totalUsed": 0,
    "totalRemaining": 180,
    "categories": {
      "ensino": { "used": 0, "limit": 60, "remaining": 60 },
      "pesquisa": { "used": 0, "limit": 60, "remaining": 60 },
      "extensao": { "used": 0, "limit": 60, "remaining": 60 }
    }
  }
}
```

Os limites podem ser alterados na tabela `project_config` pelas chaves `category_limit` e `total_limit`.

### Endpoints obrigatórios preservados

- `GET /api/status`
- `POST /api/status`
- `GET /api/auth/discord`
- `GET /api/auth/discord/callback`
- `POST /api/logout`

O endpoint `POST /api/logout` remove o cookie seguro da sessão e retorna `204 No Content`.

O backend não aceita `userId` enviado pelo navegador em consultas ou cadastros; ele usa somente o usuário autenticado pela sessão assinada.
