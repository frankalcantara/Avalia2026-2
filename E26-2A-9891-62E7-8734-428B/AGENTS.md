# AGENTS.md: agentes, harness e skills do projeto

**Projeto #42 (Bookmark Manager), turma 2A.** Chave Única de Recuperação: `E26-2A-9891-62E7-8734-428B`

Aluno: Guilherme Cracco Lichtenfels (RA 2026107839).

## Harness

Os três agentes foram executados no **Claude (Anthropic), pelo chat do claude.ai**. Esse chat é o harness: cada agente é um papel com instruções próprias, definido em um arquivo da pasta `agentes/`, que usa os skills da pasta `skills/`. O aluno conduziu o trabalho, aprovou cada etapa, criou a aplicação no Discord e fez o deploy na Cloudflare.

## Visão geral

| Agente | Papel | Skills que usou | Definição |
|---|---|---|---|
| Agente 1: Arquiteto de Backend | D1, rotas, validação e login Discord | `backend-cloudflare-d1`, `oauth-discord` | `agentes/arquiteto-backend.md` |
| Agente 2: Construtor de Interface | HTML, CSS e JavaScript puro | `frontend-vanilla` | `agentes/construtor-interface.md` |
| Agente 3: Testador e Validador | Testes e conferência da rubrica | `testes-validacao` | `agentes/testador-validador.md` |

## Agente 1: Arquiteto de Backend

**Missão:** entregar o servidor do Marcador.

- Modelou o banco D1 em `migrations/0001_init.sql`: tabelas `users`, `sessions`, `collections` e `links`, com `CHECK`, `UNIQUE`, chaves estrangeiras e índices para o filtro por coleção e status.
- Criou as Cloudflare Pages Functions em `functions/api/`: login e retorno do Discord OAuth2 (importando `user_id`, nome e avatar), sessão por cookie `HttpOnly`, coleções, links com filtro combinado por coleção e status, e listagem pública de trilhas.
- Colocou as regras de negócio no servidor, em `functions/_lib/validate.js`: só links `http` e `https`, limites de tamanho, status permitidos e limite de registros por usuário.
- Garantiu o isolamento entre alunos: toda consulta filtra pelo `user_id` da sessão e o servidor bloqueia requisições que alteram dados vindas de outra origem.
- **Skills:** `skills/backend-cloudflare-d1`, `skills/oauth-discord`.

## Agente 2: Construtor de Interface

**Missão:** entregar a interface com HTML5, CSS3 e JavaScript puro, sem frameworks.

- Criou `public/index.html`, `public/style.css` e `public/app.js`, com manipulação direta do DOM por `createElement` e `textContent`, sem `innerHTML` para dados do usuário.
- Implementou a tela de login, as coleções com barra de progresso, a lista de links com filtros de status e busca, os formulários em `<dialog>` e a aba Trilhas da turma.
- Deixou a interface responsiva, com foco visível no teclado, e colocou a chave única no rodapé.
- Definiu cabeçalhos de segurança em `public/_headers`, incluindo `Content-Security-Policy`.
- **Skill:** `skills/frontend-vanilla`.

## Agente 3: Testador e Validador (agente de teste e validação)

**Missão:** provar que o projeto funciona e cumpre a rubrica, tentando quebrá-lo.

- Escreveu `tests/validate.test.mjs` (unitário), `tests/interface.test.mjs` (interface com jsdom), `tests/api.local.mjs` (API completa com D1 local) e `tests/smoke.mjs` (site publicado).
- Testou entradas inválidas (`javascript:`, texto solto, campos vazios, status fora da lista), rotas sem login, isolamento entre usuários, bloqueio de outra origem, filtros combinados, coleção pública e privada, exclusão em cascata e logout.
- Conferiu a rubrica item por item antes de liberar a entrega.
- **Skill:** `skills/testes-validacao`.

## Fluxo entre os agentes

1. O Agente 1 leu o enunciado e entregou o banco e as rotas.
2. O Agente 2 construiu a interface sobre as rotas entregues.
3. O Agente 3 escreveu e rodou os testes e a conferência. O que falhou voltou para o agente responsável corrigir.

## Evidência do agente de teste

Resultados da execução local (Node 22, Wrangler com D1 local):

| Teste | Arquivo | Resultado |
|---|---|---|
| Validação (unitário) e interface (jsdom) | `tests/validate.test.mjs`, `tests/interface.test.mjs` | 18 passaram, 0 falharam |
| API completa com banco D1 local | `tests/api.local.mjs` | 45 passaram, 0 falharam |
| Site (smoke) | `tests/smoke.mjs` | 9 passaram, 0 falharam |

O fluxo real de login com a tela de autorização do Discord só pode ser testado no site publicado, com a conta do aluno. O teste de API usa sessões criadas direto no banco local.

### Como repetir os testes

```bash
npm install
npm test
```

Para o teste de API, com o banco local criado (`npm run db:local`):

1. Crie duas sessões de teste no banco local. O `id` da sessão é o SHA-256 do token:

```bash
HASH1=$(printf 'tokenteste123' | sha256sum | cut -d' ' -f1)
HASH2=$(printf 'tokenoutro456' | sha256sum | cut -d' ' -f1)
npx wrangler d1 execute bookmark-manager-db --local --command "INSERT INTO users (id, username, avatar, created_at) VALUES ('111222333444555666','Cracco Teste',NULL,1); INSERT INTO users (id, username, avatar, created_at) VALUES ('999888777666555444','Outro Aluno',NULL,1); INSERT INTO collections (user_id,name,is_public,created_at) VALUES ('111222333444555666','Geral',0,1); INSERT INTO sessions (id,user_id,expires_at) VALUES ('$HASH1','111222333444555666',9999999999999); INSERT INTO sessions (id,user_id,expires_at) VALUES ('$HASH2','999888777666555444',9999999999999);"
```

2. Ligue o servidor com `npm run dev` e, em outro terminal:

```bash
SESSION_TOKEN=tokenteste123 SESSION_TOKEN_OUTRO=tokenoutro456 node tests/api.local.mjs
```

## Skills

Os arquivos dos skills usados pelos agentes estão em `skills/`:

- `skills/backend-cloudflare-d1/SKILL.md`
- `skills/oauth-discord/SKILL.md`
- `skills/frontend-vanilla/SKILL.md`
- `skills/testes-validacao/SKILL.md`
