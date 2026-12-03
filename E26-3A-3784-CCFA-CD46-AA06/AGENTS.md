 Agentes e harness — E26-3A-3784-CCFA-CD46-AA06

Projeto #6, Campo Minado com Tabela de Recordes. Eduardo Grabowski dos Santos, turma 3A.

A rubrica pede o uso de IA, então aqui explico como usei: que ferramentas e agentes entraram no processo, o que cada um ajudou a fazer e o que ficou por minha conta.

 1. Meu papel

O projeto é meu. Eu fiz o fork do repositório do professor, conduzi o desenvolvimento, configurei o Discord e a Cloudflare, testei o site no ar e abri o Pull Request. A IA foi usada como **apoio**: principalmente para me ajudar a pensar como funcionariam as minas e o design do jogo, e depois como ajuda na montagem e na conferência do código.

 2. Harness e modelo

Usei **um único modelo, o Claude Sonnet 5.5** (da Anthropic), em duas ferramentas:

- **App do Claude em modo agente.** Usei para organizar o trabalho e chamar subagentes pela ferramenta `Agent`, cada um com seu próprio contexto. Esse modo é construído sobre o Claude Agent SDK, a mesma base do Claude Code.
- **Claude Code no VS Code.** Usei para me auxiliar no repositório para o ajuste visual da interface (cores, cartões, tabuleiro e responsividade), sem mudar a lógica do jogo.

As definições dos agentes estão em [`agents/`](./agents/) e as skills que eles seguiram estão em [`skills/`](./skills/).

 3. Como os agentes foram organizados

Para dois agentes não escreverem a mesma coisa, primeiro fixei o que todos precisavam respeitar: o núcleo das regras do jogo ([`src/minesweeper.js`](./src/minesweeper.js)), o esquema do banco ([`migrations/0001_init.sql`](./migrations/0001_init.sql)) e o contrato da API ([`docs/API.md`](./docs/API.md)), com cada rota, cada campo e cada código de erro.

Com o contrato pronto, os Agentes 1 e 2 trabalharam ao mesmo tempo, cada um só na sua pasta. Depois entrou o Agente 3, que não escreveu código de produção e por isso testou com olhar de fora.

 4. Os agentes

 Agente 1: Arquiteto Serverless (Cloudflare Functions, D1 e Discord OAuth2)
- **Definição:** [`agents/agente-1-arquiteto-serverless.md`](./agents/agente-1-arquiteto-serverless.md)
- **Skills:** [`serverless-d1-discord`](./skills/serverless-d1-discord/SKILL.md) e [`campo-minado-regras`](./skills/campo-minado-regras/SKILL.md)
- **Onde escreve:** `functions/**`, `src/http.js`, `src/auth.js`, `src/jogos.js`
- **Apoio em:** rotas da API e login com Discord. As minas só existem no servidor: são sorteadas na primeira jogada e guardadas no D1. O servidor decide vitória, derrota e tempo, e grava os recordes. A sessão usa cookie `HttpOnly` e o banco guarda só o hash do token.

 Agente 2: Especialista em Interface Vanilla (HTML5, CSS3 e DOM)
- **Definição:** [`agents/agente-2-especialista-vanilla-ui.md`](./agents/agente-2-especialista-vanilla-ui.md)
- **Skills:** [`vanilla-dom-ui`](./skills/vanilla-dom-ui/SKILL.md) e [`campo-minado-regras`](./skills/campo-minado-regras/SKILL.md)
- **Onde escreve:** `public/**`
- **Apoio em:** tela do jogo em HTML, CSS e JavaScript puro, sem framework. Clique esquerdo abre a célula, clique direito (ou toque longo no celular) coloca bandeira, e uma função recursiva (`abrirNoDom`) abre as áreas vazias. Também login, tabuleiro personalizado, cronômetro, tabela de recordes e rodapé com a chave.

 Agente 3: Agente de Teste e Validação
- **Definição:** [`agents/agente-3-testador-validador.md`](./agents/agente-3-testador-validador.md)
- **Skills:** [`teste-validacao`](./skills/teste-validacao/SKILL.md) e [`campo-minado-regras`](./skills/campo-minado-regras/SKILL.md)
- **Onde escreve:** só `tests/**` e `docs/RELATORIO-VALIDACAO.md`. Não mexe no código de produção.
- **Apoio em:** 77 testes (regras do jogo, rotas com banco simulado, tentativas de trapaça e checagem estática do front) e execução do validador do professor. O relatório está em [`docs/RELATORIO-VALIDACAO.md`](./docs/RELATORIO-VALIDACAO.md).

 5. Skills

| Skill | Quem usou | Para que serve |
|---|---|---|
| `serverless-d1-discord` | Agente 1 | Jeito de escrever as Functions, usar o D1 com segurança, login Discord, sessão e proteção contra CSRF |
| `vanilla-dom-ui` | Agente 2 | Regras do front em JavaScript puro, segurança no DOM, recursão, responsividade e acessibilidade |
| `teste-validacao` | Agente 3 | Como testar, como simular o banco e o que tentar quebrar |
| `campo-minado-regras` | Todos | Regras do jogo e decisões do projeto, para todos seguirem a mesma coisa |

6. O que eu fiz
- Fiz o fork público do repositório do professor, clonei e rodei o iniciar.mjs com a minha chave.
- Fui escrevendo os códigos e montando o projeto aos poucos. Quando eu não sabia como fazer algo, ou quando dava erro, pedi ajuda ao Claude Sonnet 5.5 para entender o problema e corrigir.
Um exemplo foi o funcionamento das minas. Eu não sabia como deixar o posicionamento aleatório, e o Sonnet 5.5 me ajudou a entender como sortear as minas na primeira jogada, para que a primeira célula aberta nunca seja uma mina.
- Defini e revisei como as minas e o design do jogo iriam funcionar.
- Autorizei o login do wrangler na Cloudflare, criei o banco D1 e apliquei as migrações.
- Criei o app no Discord e colei eu mesmo o Client Secret no painel da Cloudflare. Esse valor nunca passou por nenhum agente.
- Testei o site no ar: entrei com o Discord, joguei um tabuleiro personalizado de 5×5 com 1 mina, ganhei e vi o meu tempo aparecer no ranking.
- Pedi ao Claude Code no VS Code um ajuste visual da interface (cores, cartões, tabuleiro e responsividade), sem mudar a lógica do jogo, e conferi o resultado no site.
- Abri o Pull Request (#116) só depois de conferir que apenas os arquivos da minha pasta mudaram.

 7. Bug encontrado nos testes

O Agente 3 descobriu que mandar uma dificuldade com nome como `__proto__` fazia a API devolver erro 500 em vez de 400. A correção foi uma linha em `src/minesweeper.js`, e depois os 77 testes passaram. Ele também notou que o script `npm test` usava um comando que falhava no Node 22, e isso foi ajustado no `package.json`.

 8. Limites

- O fluxo de login com o Discord só dá para testar de verdade com o site publicado. Os testes automáticos usam uma resposta simulada do Discord, e a confirmação real foi o meu teste manual no site.
- O banco simulado dos testes não reproduz a concorrência real do D1.
- Para rodar os testes: `node --test` dentro da pasta do projeto.