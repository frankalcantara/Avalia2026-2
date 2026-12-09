# Casa do Corte

Sistema de agendamento online para uma barbearia local. O site usa HTML, CSS e JavaScript puro; as rotas serverless validam as reservas e gravam os dados no Cloudflare D1.

> **Chave oficial recebida:** `E26-2A-9642-5DD4-48AD-8258`. A pasta e o rodapé já usam essa chave. O código está no fork público, o banco D1 dedicado foi criado e a migração inicial foi aplicada; ainda faltam o vínculo ao Pages, o OAuth e a URL pública.

## O que o sistema oferece

- Catálogo de serviços com preço e duração.
- Consulta de horários de terça a sábado, das 9h às 19h.
- Reservas com autenticação e prevenção de conflitos no servidor.
- Agenda pessoal com histórico e cancelamento de reservas futuras.
- Login do sistema somente pelo Discord.
- Cloudflare Pages Functions e migração inicial do D1.

Os serviços e preços da migração são exemplos de demonstração. Ajuste o catálogo antes de usar o sistema em uma barbearia real.

## Autenticação e compatibilidade com o enunciado

O PDF menciona Google no login do sistema, mas a rubrica do repositório oficial pede autenticação exclusivamente via Discord. Para seguir o critério oficial, o site usa somente Discord; a conta Google continua sendo necessária no portal do exame para obter e confirmar a chave. A escolha atual prioriza a rubrica oficial; a divergência do PDF deve ser explicada ao professor antes da entrega.

## Pendência nos scripts oficiais

O README do repositório oficial descreve chaves `E26-...` para o exame, mas os scripts atuais `iniciar.mjs` e `validar-local.mjs` aceitam somente `P26-...` e `T26-...`. As regras também proíbem alterar arquivos fora da pasta da chave. Não inclua alterações na raiz do fork: peça ao professor os scripts atualizados ou instruções oficiais de validação para E26.

## Configuração para publicar

1. A chave informada é `E26-2A-9642-5DD4-48AD-8258`. Use seu fork público do repositório oficial e mantenha o projeto na pasta com o nome exato da chave. Não use uma chave inventada.
2. O banco D1 `db-e26-2a-9642-5dd4-48ad-8258` já foi criado na Cloudflare e seu ID real já está em `wrangler.jsonc`.
3. A migração `migrations/0001_initial.sql` já foi aplicada ao banco pelo Console D1. Ao configurar o Pages, confirme o binding `DB`.



4. No Cloudflare Pages, use a pasta da chave como diretório raiz, deixe o comando de build vazio e informe `public` como diretório de saída. Configure o binding D1 com o nome `DB`.
5. Configure estes valores nas variáveis de ambiente do Pages. Não coloque segredos no código ou no Git:
   - `SESSION_SECRET` — segredo aleatório com pelo menos 32 caracteres.
   - `DISCORD_CLIENT_ID` e `DISCORD_CLIENT_SECRET`.
6. No Discord Developer Portal, cadastre como redirect URI o endereço do site publicado com o caminho `/api/auth/discord/callback`.
7. Depois do deploy, atualize estes campos com os valores reais:
   - **Chave única:** `E26-2A-9642-5DD4-48AD-8258`
   - **URL_CLOUDFLARE:** pendente até o primeiro deploy.
8. Na raiz do fork, siga as instruções atualizadas do professor para validar e enviar a pasta da chave.

## Rotas principais

- `GET /api/services`
- `GET /api/me`
- `GET /api/availability?date=AAAA-MM-DD&serviceId=...`
- `GET /api/bookings`
- `POST /api/bookings`
- `DELETE /api/bookings/:id`
- `GET /api/auth/discord` e `GET /api/auth/discord/callback`
- `POST /api/auth/logout`

As reservas usam o fuso `America/Sao_Paulo`. O servidor valida serviço, data, horário, duração, sessão e conflitos antes de confirmar a reserva.




