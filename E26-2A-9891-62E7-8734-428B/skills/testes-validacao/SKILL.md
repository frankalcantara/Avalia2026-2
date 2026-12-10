---
name: testes-validacao
description: Planeja e executa testes unitários, de interface, de API e de fumaça para projetos web serverless, e confere a entrega contra uma rubrica. Use para validar um projeto antes da entrega.
---

# Testes e validação

## Camadas de teste

1. **Unitário** (`node:test`): funções puras de validação, com entradas válidas, inválidas e nos limites.
2. **Interface** (jsdom): carrega o `index.html` e o `app.js` com um `fetch` falso. Confere o que aparece na tela, as chamadas feitas à API e que HTML digitado no título não vira elemento.
3. **API com banco local**: sobe `wrangler pages dev` com D1 local e roda um script que chama as rotas de verdade com cookies de sessão de teste.
4. **Smoke** no site publicado: página inicial, `/api/me`, rota protegida respondendo 401, redirecionamento para o Discord.

## O que sempre testar

- Caminho feliz de cada rota.
- Entradas inválidas: `javascript:`, texto solto, campo vazio, tamanho excedido, status fora da lista.
- Rota protegida sem login (401).
- Isolamento: o usuário B não lê, não edita e não apaga dados do usuário A (404).
- Origem diferente em requisição que altera dados (403).
- Filtros combinados e contagens.
- Exclusão em cascata e logout.

## Conferência da rubrica

Antes de liberar, marque cada item: site online em HTTPS, todas as funções funcionando, login Discord, dados no D1, validação no servidor, interface sem frameworks, 3 agentes (1 de teste), documento dos agentes, skills no repositório, repositório público, licença MIT, chave no README e no rodapé, URLs entregues no AVA.

## Registro

Rode os testes de verdade e copie o resultado real para o documento dos agentes. Não registre resultado que não foi executado.
