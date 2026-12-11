# Gerenciador de Fichas e Rolagem de Dados para RPG

Projeto #8 de Davi Cunha Mayer Vanelli, turma 2A.

**Chave única:** `E26-2A-DFD0-D6A0-497A-6BF1`  
**URL_CLOUDFLARE:** https://fichas-rpg-davi.pages.dev

Aplicação em HTML5, CSS3 e JavaScript puro para criar fichas vinculadas a um perfil Discord. As rolagens e os modificadores aplicados aos testes são calculados nas Cloudflare Pages Functions; fichas, usuários, sessões e histórico compartilhado ficam no Cloudflare D1. Os dados suportados são d4, d6, d8, d10, d12 e d20.

## Como publicar

1. Faça um fork público de `frankalcantara/Avalia2026-2` e mantenha os arquivos desta entrega na subpasta correspondente à chave.
2. No Cloudflare Pages, conecte o fork. Configure o diretório raiz `E26-2A-DFD0-D6A0-497A-6BF1`, deixe o comando de build vazio e defina o diretório de saída como `public`.
3. Crie um banco D1 e execute o conteúdo de `migrations/0001_init.sql` em seu console. No Pages, crie o vínculo D1 de nome `DB` apontando para esse banco.
4. No Discord Developer Portal, crie uma aplicação e registre como Redirect URI o endereço público do projeto seguido de `/api/auth/discord/callback`.
5. Nas configurações do Pages, defina `DISCORD_CLIENT_ID` e `DISCORD_REDIRECT_URI`, além dos segredos `DISCORD_CLIENT_SECRET` e `SESSION_SECRET` (um valor aleatório com pelo menos 32 caracteres). Não coloque segredos no repositório.
6. Faça uma nova implantação após configurar o banco e as variáveis. Teste o login e as funcionalidades com dados reais e atualize `URL_CLOUDFLARE` acima com a URL de produção.
7. Na raiz do repositório, rode `node validar-local.mjs E26-2A-DFD0-D6A0-497A-6BF1` e abra o pull request contendo a pasta da chave. Entregue a URL publicada e a do repositório no AVA.

## Documentação e licença

Veja [AGENTS.md](AGENTS.md) para a descrição dos agentes e das skills. O código é distribuído sob a [licença MIT](LICENSE).
