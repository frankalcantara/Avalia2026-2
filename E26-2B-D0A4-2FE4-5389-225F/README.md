# Projeto #34: Vitrine de Achados e Perdidos do Campus

- **Modalidade:** Exame / Recuperação · Projetos 2026 (prazo: 10/12/2026 23:59)
- **Estudante:** João Pedro Sehnem Scheuer
- **Turma:** 2B
- **Chave Única:** `E26-2B-D0A4-2FE4-5389-225F`
- **URL_CLOUDFLARE:** https://e26-2b-d0a4-2fe4-5389-225f.pages.dev
- **Licença:** MIT (arquivo `LICENSE`)

## O que é

Um catálogo central para objetos perdidos e encontrados no campus. Quem entra com o Discord pode:

- cadastrar um item do tipo **Perdi** ou **Encontrei**, com categoria (eletrônicos, documentos, garrafas,
  vestuário), local exato, data e descrição detalhada;
- filtrar a vitrine com **filtros cruzados instantâneos**: tipo, categoria, situação, texto livre, local e
  período, com contadores por opção e filtros guardados na URL;
- abrir uma **reivindicação** sobre um item ("é meu" ou "eu achei o seu"). O contato do Discord das duas partes
  fica gravado no D1. Depois que o autor aceita, cada parte vê o contato da outra para combinar a devolução;
- marcar a devolução como **concluída**, o que encerra o caso, ou encerrar o item a qualquer momento.

Regras importantes, todas validadas no servidor:

- não dá para reivindicar o próprio item;
- cada pessoa tem só uma reivindicação ativa por item;
- aceitar uma reivindicação recusa as outras;
- só o autor aceita ou recusa;
- só as partes concluem;
- há limites diários contra abuso.

## Arquitetura

| Camada | Tecnologia |
| --- | --- |
| Interface | HTML5, CSS3 e JavaScript puro (módulos ES) em `public/`, sem frameworks |
| Servidor | Cloudflare Pages Functions em `functions/api/`, com a lógica em `src/lib/` |
| Banco | Cloudflare D1 (binding `DB`), esquema em `migrations/0001_init.sql` |
| Login | Exclusivamente Discord OAuth2, escopo `identify` (guarda `id`, nome e avatar) |
| Testes | `node:test` e `node:sqlite` em `tests/`, sem nenhuma dependência |

O contrato completo (tabelas, regras, rotas e códigos de erro) está em [`docs/CONTRATO.md`](./docs/CONTRATO.md).
O trabalho com agentes de IA e o harness estão em [`AGENTS.md`](./AGENTS.md), e as skills em `skills/`.

## Rodar e testar localmente

Requer Node 22.5 ou mais novo. Não há `npm install`.

```powershell
cd E26-2B-D0A4-2FE4-5389-225F
node --test tests/
node dev/servidor-local.mjs
```

O servidor local abre em http://127.0.0.1:8788, com SQLite em `dev/.dados/`. Ele tem um login de
desenvolvimento com as contas ana, beto e carla, que só existe ali. O site publicado aceita apenas o Discord.

## Publicar no Cloudflare Pages + D1 + Discord

O `wrangler.jsonc` é a fonte da verdade da configuração do Pages: o binding `DB` e a variável
`DISCORD_CLIENT_ID` ficam nele. No painel da Cloudflare fica só o segredo `DISCORD_CLIENT_SECRET`.

1. **D1:** Workers & Pages → D1 → Create database `db-e26-2b-d0a4-2fe4-5389-225f`.
   - Na aba **Console** do banco, cole e execute o conteúdo de `migrations/0001_init.sql`.
   - Copie o **Database ID** para o `database_id` do `wrangler.jsonc`.
2. **Discord:** em https://discord.com/developers/applications crie uma Application. Em OAuth2:
   - copie o **Client ID** para `vars.DISCORD_CLIENT_ID` no `wrangler.jsonc`;
   - gere o **Client Secret** e guarde-o, sem colocá-lo em nenhum arquivo;
   - adicione o Redirect `https://e26-2b-d0a4-2fe4-5389-225f.pages.dev/api/auth/discord/callback`.
3. **Pages (Direct Upload com o Wrangler)**, dentro desta pasta:
   ```powershell
   npx wrangler@4 login
   npx wrangler@4 pages project create e26-2b-d0a4-2fe4-5389-225f --production-branch main
   npx wrangler@4 pages deploy --branch main
   ```
   O `pages deploy` publica a pasta `public/` e compila `functions/` com o binding `DB` e a variável
   `DISCORD_CLIENT_ID` do `wrangler.jsonc`. Esta entrega usa Direct Upload; a integração com o Git também
   funciona, com Root directory `E26-2B-D0A4-2FE4-5389-225F` e Build output directory `public`.
4. **Segredo:** no projeto Pages → Settings → Variables and Secrets → Add, com tipo **Secret**, nome
   `DISCORD_CLIENT_SECRET` e o valor do passo 2, para Production. Outra opção é
   `npx wrangler@4 pages secret put DISCORD_CLIENT_SECRET --project-name e26-2b-d0a4-2fe4-5389-225f`.
5. Publique de novo (`npx wrangler@4 pages deploy --branch main`) para o segredo valer.
6. Na raiz do repositório: `node validar-local.mjs E26-2B-D0A4-2FE4-5389-225F`.
