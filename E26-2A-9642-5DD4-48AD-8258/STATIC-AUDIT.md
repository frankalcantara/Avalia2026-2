# Revisão técnica do sistema

## Escopo

A revisão cobriu a interface, Pages Functions, sessão, OAuth, SQL, migração, Wrangler e documentação. A função estrutural exportada do validador oficial foi executada antes da publicação com checkLiveUrl: false; isso não equivale a executar a CLI completa nem testa o sistema em produção.

## Publicação e configuração

- O fork público contém a pasta E26-2A-9642-5DD4-48AD-8258 na branch main.
- O site está publicado em [https://avalia2026-2-6ni.pages.dev](https://avalia2026-2-6ni.pages.dev).
- O Pages usou a raiz da chave, saída public e não precisou de comando de build. O Cloudflare informou sucesso ao compilar as Functions e publicar o site.
- O banco db-e26-2a-9642-5dd4-48ad-8258 tem o database_id real em wrangler.jsonc; a migração inicial retornou sucesso no Console D1 e o binding DB aparece nas configurações do Pages.
- O login Discord está configurado com o redirect https://avalia2026-2-6ni.pages.dev/api/auth/discord/callback.
- DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET e SESSION_SECRET estão salvos como segredos criptografados no ambiente de produção; nenhum valor secreto está no código.

## Pendência da CLI oficial

O material oficial anuncia chaves E26, mas iniciar.mjs e validar-local.mjs aceitam apenas P26 e T26. A CLI rejeita a chave E26. Não alterar os arquivos da raiz nem declarar aprovação: pedir ao professor os scripts atualizados ou as instruções oficiais para esta chave.

## Observações de código

- O frontend usa HTML, CSS e JavaScript puros, sem frameworks proibidos.
- Catálogo, disponibilidade, agenda e cancelamento usam as rotas serverless e D1.
- O backend confere serviço ativo, datas, expediente, duração, sessão e conflitos antes de confirmar uma reserva.
- A inserção condicional impede horários sobrepostos na consulta de gravação; o comportamento sob concorrência ainda não foi verificado em uso real.
- Histórico e cancelamento filtram pelo usuário autenticado; o cancelamento aceita apenas reservas futuras confirmadas.
- As consultas usam prepare/bind; o cookie de sessão é HttpOnly, Secure e SameSite=Lax; o OAuth usa state assinado e PKCE S256.
- O site usa Discord porque a rubrica oficial pede esse provedor. O PDF menciona Google; a divergência está registrada no README.

## Limites desta revisão

A página pública abriu e o Cloudflare confirmou o deploy, mas o fluxo de login, as chamadas autenticadas, gravação de reservas e conflito entre reservas não foram percorridos ponta a ponta. O [PR #125](https://github.com/frankalcantara/Avalia2026-2/pull/125) foi aberto no repositório oficial e aguarda revisão. A CLI completa segue pendente de orientação sobre o suporte à chave E26.

