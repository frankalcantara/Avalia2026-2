# Projeto 29 — Mural de Reconhecimento

- Estudante: Victor Petrosky · turma 2A · RA 2026108079
- Chave: `E26-2A-C24C-F9C1-4EFC-D5F9`
- URL_CLOUDFLARE: **pendente de publicação**. Substitua este texto pela URL real antes da entrega.

Mural público de agradecimentos entre colegas. Depois do login via Discord, é possível escolher alguém que já entrou no mural, selecionar um selo e enviar uma mensagem. Os cartões podem ser filtrados por perfil e por recebidos ou enviados. A regra que impede o envio para si próprio é aplicada no servidor e também no banco.

## Tecnologias e estrutura

HTML5, CSS3 e JavaScript sem framework de interface; Cloudflare Pages Functions; D1 (SQLite); OAuth2 do Discord. `public/` contém a interface, `functions/` as rotas, `migrations/` o esquema e `AGENTS.md` a documentação dos agentes e skills.

## Publicar

1. Faça um fork público de `frankalcantara/Avalia2026-2`, clone-o, execute o inicializador oficial com a chave e coloque o conteúdo deste projeto apenas dentro da pasta `E26-2A-C24C-F9C1-4EFC-D5F9`. Não altere arquivos fora dela.
2. Autentique o Wrangler na conta Cloudflare. Dentro da pasta do projeto, execute:

   ```powershell
   npx.cmd wrangler d1 create mural-reconhecimento-victor
   ```

   Copie o `database_id` retornado para `wrangler.jsonc` e aplique a migração:

   ```powershell
   npx.cmd wrangler d1 migrations apply DB --remote
   ```

3. Crie um projeto Cloudflare Pages conectado ao fork. Configure o diretório raiz como `E26-2A-C24C-F9C1-4EFC-D5F9`, o comando de build vazio e o diretório de saída como `public`. O binding D1 `DB` é definido no arquivo `wrangler.jsonc`: confirme que `database_id` corresponde ao banco criado. Com esse arquivo, a configuração nele é a fonte de referência do Pages.
4. No Discord Developer Portal, crie uma aplicação e, em OAuth2, cadastre a URL pública do Pages seguida de `/api/auth/discord/callback` como redirect. Configure no Pages as variáveis `DISCORD_CLIENT_ID` e `DISCORD_REDIRECT_URI` (essa URL exata). Configure `DISCORD_CLIENT_SECRET` e `SESSION_SECRET` como segredos; `SESSION_SECRET` deve ser aleatória e ter pelo menos 32 caracteres. Não publique segredos no repositório. Após configurar os bindings e variáveis, faça novo deploy.
5. Abra a URL publicada, teste o login e o envio entre duas contas Discord diferentes e verifique os filtros e a rejeição de autoelogio. Cole a URL real no campo `URL_CLOUDFLARE` acima.
6. Na raiz do fork execute `node validar-local.mjs E26-2A-C24C-F9C1-4EFC-D5F9`. Faça commit somente da pasta da chave, envie ao fork e abra um pull request para `frankalcantara/Avalia2026-2`. Entregue no AVA as URLs do projeto publicado e do repositório. O prazo informado é 10/12/2026 às 23h59, horário de Brasília.

## Testes

Com Node.js 24, execute `node --test` dentro da pasta do projeto. Os testes locais não substituem a verificação do fluxo OAuth real e da implantação em produção.

