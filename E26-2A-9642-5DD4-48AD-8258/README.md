# Casa do Corte

Sistema de agendamento online para uma barbearia local. O site usa HTML, CSS e JavaScript puro; as rotas serverless validam as reservas e gravam os dados no Cloudflare D1.

> **Estado publicado:** chave oficial E26-2A-9642-5DD4-48AD-8258; o site já está no ar. Pages, banco D1 e login Discord foram configurados. O PR #125 foi aberto no repositório oficial. A incompatibilidade da CLI oficial com chaves E26 está documentada e aguarda orientação do professor ou atualização do validador.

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

## Publicação e configuração

- **Fork:** [gtocumantel/Avalia2026-2](https://github.com/gtocumantel/Avalia2026-2)
- **Site:** [https://avalia2026-2-6ni.pages.dev](https://avalia2026-2-6ni.pages.dev)
- **Cloudflare Pages:** projeto avalia2026-2, branch main, raiz E26-2A-9642-5DD4-48AD-8258, saída public; o deploy e o redeploy concluíram com sucesso.
- **Banco D1:** db-e26-2a-9642-5dd4-48ad-8258; migração inicial aplicada e binding DB conectado ao Pages.
- **Login Discord:** aplicação OAuth Casa do Corte - Agendamentos; redirect cadastrado como https://avalia2026-2-6ni.pages.dev/api/auth/discord/callback.
- **Segredos:** DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET e SESSION_SECRET foram salvos como valores criptografados no ambiente de produção. Os valores não ficam no repositório.
- **URL_CLOUDFLARE:** https://avalia2026-2-6ni.pages.dev

## Pendências de entrega acadêmica

- O README oficial descreve chaves E26, mas iniciar.mjs e validar-local.mjs aceitam apenas P26 e T26. A CLI oficial rejeita esta chave. Não afirmar que ela passou; solicitar ao professor a versão atualizada ou as instruções corretas.
- O login e as reservas não foram percorridos ponta a ponta depois da configuração.
- [PR #125](https://github.com/frankalcantara/Avalia2026-2/pull/125) aberto no repositório oficial; aguarda revisão. A CLI completa continua pendente por rejeitar o prefixo E26.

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





