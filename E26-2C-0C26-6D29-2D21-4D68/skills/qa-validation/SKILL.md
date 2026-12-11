---
name: qa-validation
description: Roteiro de teste e validação do projeto. Use para testar, revisar segurança ou conferir a rubrica.
---
Automático: npm test (markdown, validate, sessão).
Roteiro de fumaça na URL do Cloudflare:
1. Sem login, GET /api/notes responde 401 e a tela mostra "Entrar com o Discord".
2. Login cria o usuário; avatar e nome aparecem no cabeçalho.
3. Criar nota com 3 tags; recarregar e conferir persistência; editar; excluir.
4. Pesquisar por trecho do título e do texto; filtrar por tag; combinar os dois.
5. Com duas contas, a conta B recebe 404 ao abrir o id de uma nota da conta A.
6. Payloads de XSS no Markdown (<script>, <img onerror>, [x](javascript:...)) não executam.
7. POST /api/notes com título vazio, 9 tags ou tag com espaço responde 400.
8. Conferir chave no rodapé e no README, LICENSE MIT e repositório público.
