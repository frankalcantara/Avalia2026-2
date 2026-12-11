# Trajetória — Construtor de Portfólio e Currículo Acadêmico

Projeto 39 · Exame / Recuperação 2026 · Turma 2A.

- Estudante: Dimy Borges Paim Chiminacio.
- Chave Única: `E26-2A-C14A-9724-DF4F-F43A`.
- URL_CLOUDFLARE: https://e26-2a-c14a-9724-df4f-f43a.pages.dev
- Fork público: https://github.com/dimybc/Avalia2026-2
- Pull Request oficial: https://github.com/frankalcantara/Avalia2026-2/pull/132 — pronto para avaliação.
- Currículo público de validação: https://e26-2a-c14a-9724-df4f-f43a.pages.dev/?user=763415884395708436
- Entrega no AVA: **PENDENTE**.
- Licença: [MIT](LICENSE).

## Funcionalidades

Formulários de dados profissionais, experiência, formação, projetos, habilidades e repositórios. Prévia em tempo real e temas Clássico, Moderno em duas colunas e Minimalista. PDF nativo pelo comando de impressão do navegador. Perfil público em `/?user=ID_DISCORD` somente quando publicado pelo proprietário. Autenticação exclusiva pelo Discord para salvar no D1; o modo de demonstração é somente para experimentar o editor.

Frontend HTML5, CSS3 e JavaScript puro, sem frameworks de interface. Backend Cloudflare Pages Functions, banco relacional Cloudflare D1, validação no servidor e consultas parametrizadas. A identidade do dono vem da sessão, nunca do corpo enviado pelo navegador.

## Executar e validar

Pré-requisitos: Node.js 22.13+ (Node 24 recomendado para testes SQLite) e npm. Dentro desta subpasta:

```powershell
npm.cmd install
npm.cmd test
npx.cmd wrangler d1 migrations apply DB --local
npx.cmd wrangler pages dev public
```

Consulte os nomes dos scripts em `package.json`. Para o login local, configure os segredos em `.dev.vars` (arquivo ignorado pelo Git), o callback exato do servidor local no Discord e use o protocolo exigido pelos cookies do backend. Os testes automatizados não precisam de credenciais Discord.

Na raiz do repositório oficial:

```powershell
node validar-local.mjs E26-2A-C14A-9724-DF4F-F43A
```

Esse validador também inspeciona a URL pública; sem publicação o requisito online permanece pendente. Veja [evidências dos testes](docs/VALIDACAO.md) e [agentes, harness e skills](AGENTS.md).

## Publicar na Cloudflare

1. Crie um fork **público** de `frankalcantara/Avalia2026-2`. Mantenha todos os arquivos desta aplicação nesta subpasta, sem alterar os arquivos oficiais da raiz.
2. Execute `npx.cmd wrangler login`. O banco desta entrega já foi criado e seu ID real está em `wrangler.jsonc`. Para uma instalação em outra conta, crie um banco com `npx.cmd wrangler d1 create db-e26-2a-c14a-9724-df4f-f43a` e configure o ID retornado nessa outra instalação.
3. Execute `npx.cmd wrangler d1 migrations apply DB --remote`.
4. Crie um projeto Pages com branch de produção `main`. Para integração Git, configure Root directory como `E26-2A-C14A-9724-DF4F-F43A`, Build command em branco e Build output directory como `public`. Para o projeto Pages já criado nesta entrega, execute `npm.cmd run deploy` dentro desta pasta; o Wrangler compila as Functions. O script usa `--force` para manter o deploy na versão de Pages compatível com Pages Functions, sem delegar à nova criação automática de Workers.
5. Configure o binding D1 com nome `DB` e os segredos `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `SESSION_SECRET` (aleatório, mínimo 32 caracteres). Nunca publique segredos no Git. Cadastre as variáveis exigidas pelo backend em produção e preview conforme necessário.
6. No Discord Developer Portal, em OAuth2, cadastre o callback exato `https://e26-2a-c14a-9724-df4f-f43a.pages.dev/api/auth/discord/callback`. A aplicação usa apenas o escopo `identify`, sem bot e sem acesso a servidores.
7. Republique após alterar bindings ou segredos. Verifique login, salvar, recarregar, publicar, abrir link em janela anônima, despublicar e sair. Teste os três temas e a impressão A4 em celular e desktop.
8. Substitua os campos pendentes deste README pelos endereços realmente verificados. Execute o validador oficial novamente, faça commit/push da pasta e abra PR para o repositório oficial. Poste as URLs reais do projeto e do fork no AVA até **10/12/2026 às 23:59 de Brasília**.

Referências: [bindings D1 no Pages](https://developers.cloudflare.com/pages/functions/bindings/), [configuração Wrangler](https://developers.cloudflare.com/pages/functions/wrangler-configuration/) e [OAuth2 Discord](https://discord.com/developers/docs/topics/oauth2).

## Estado real da entrega em 10/12/2026

Deploy realizado na Cloudflare Pages (versão `9cb68224`) com Pages Functions e migração D1 remota aplicada. A API de saúde respondeu HTTP 200 e confirmou D1 conectado e Discord OAuth configurado. Os três segredos de produção estão criptografados na Cloudflare. Nenhum segredo foi incluído no Git.

A revisão executou 24 testes automatizados com sucesso e o validador oficial aprovou os nove itens estruturais. O fork público foi criado na conta dimybc e o código foi enviado para sua branch main. O PR 132 contém exclusivamente esta pasta e foi marcado como pronto para avaliação.

O coordenador verificou no Chrome o login real Discord, importação do perfil, salvamento privado, recarga com dados persistidos, compartilhamento, despublicação com HTTP 404 sem sessão, restauração da publicação e logout. Também exportou o currículo por impressão nativa do Chrome; o PDF A4 de uma página foi renderizado e inspecionado visualmente. O perfil de validação contém apenas dados confirmados do estudante e o projeto deste exame, sem formação ou experiência inventadas. A entrega das URLs no AVA permanece pendente até confirmação no portal institucional.

## Dados e privacidade

Ao publicar, todos os campos do currículo se tornam acessíveis no link público, incluindo contatos preenchidos. Deixe vazios os contatos que não deseja divulgar. Rascunhos ficam restritos à sessão do proprietário. O PDF é gerado no navegador, sem serviço externo de conversão. Sessões e estados OAuth possuem expiração; segredos e tokens de acesso não fazem parte da resposta pública.
