# Agentes, harness e validação

## Harness utilizado

O projeto foi coordenado no Codex Desktop por três agentes em funções distintas: backend, interface e validação independente. O terceiro agente fez a revisão da rubrica e dos arquivos. Este registro descreve as atividades que realmente ocorreram.

## Agentes e contribuições

### Agente 1: Backend e autenticação

Implementou as Cloudflare Pages Functions, a migração D1 e o fluxo OAuth Discord. Também validou no código os dias de atendimento (terça a sábado, das 9h às 19h), a checagem de conflitos e as regras de sessão. Releu a skill de backend e revisou imports estaticamente. Não executou verificações remotas de D1/OAuth nem publicou o sistema.

Skill: [`skills/serverless-d1-discord/SKILL.md`](./skills/serverless-d1-discord/SKILL.md)

### Agente 2: Interface HTML, CSS e JavaScript puro

Criou a página responsiva, catálogo, formulário de reserva, consulta de horários e área de agenda. Conectou a interface às rotas e, após a escolha do estudante, manteve somente Discord como login do site. Corrigiu a saudação para usar o campo `displayName` da API e inseriu a chave fornecida no README e no rodapé. Releu a skill da interface.

Skill: [`skills/vanilla-dom-ui/SKILL.md`](./skills/vanilla-dom-ui/SKILL.md)

### Agente 3: Teste e validação

Fez revisão independente estática da rubrica, interface, Functions, sessão, SQL e configuração. Registrou achados e bloqueios em `REVIEW-CHECKLIST.md` e `STATIC-AUDIT.md`. Executou a função exportada `inspecionarSubpasta()` do validador oficial contra a pasta da chave com `checkLiveUrl: false`. Os indicadores estruturais locais para MIT, README/chave, rodapé/chave, três agentes com revisor, três skills, frontend Vanilla sem frameworks proibidos e Functions/D1/Discord retornaram como aprovados.

Essa chamada da função não significa que a CLI oficial passou. O `KEY_REGEX` da CLI ainda aceita `P26`/`T26` e rejeita `E26`. Como a checagem usou `checkLiveUrl: false`, `cloudflareUrl` ficou vazio e `cloudflareOnline` falso; não há URL de produção configurada. Depois da revisão independente, a migração foi executada no Console D1 e a Cloudflare retornou sucesso. Ainda não foram exercitados endpoints ou conferidos dados por consulta; OAuth e deploy permanecem sem verificação.

Skill: [`skills/teste-validacao/SKILL.md`](./skills/teste-validacao/SKILL.md)

## Estado e limites atuais

O projeto foi enviado à branch `main` do fork público em commits pela interface do GitHub. A pasta da chave foi conferida no repositório; não há alterações em arquivos fora dela. A inspeção estrutural local não cobre funcionamento remoto.

O banco D1 exclusivo foi criado e seu ID real foi preenchido em `wrangler.jsonc`. A migração inicial já foi aplicada no Console D1. Ainda faltam vincular o banco ao Pages, configurar os secrets do Discord e o callback de produção, e publicar a URL Cloudflare. O README oficial indica chaves `E26-...`, mas `iniciar.mjs` e `validar-local.mjs` ainda rejeitam esse formato. Não alterar scripts da raiz por causa da regra de isolamento; obter orientação ou versões oficiais atualizadas antes de usar a CLI.
