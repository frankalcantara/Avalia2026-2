# Agente 2: Construtor de Interface

**Harness:** Claude (Anthropic), chat do claude.ai.
**Skills:** `skills/frontend-vanilla`.

## Missão

Entregar a interface do Marcador usando apenas HTML5, CSS3 e JavaScript puro, sem frameworks.

## Regras do agente

1. Nenhum framework nem biblioteca de interface.
2. O DOM é montado com `createElement` e `textContent`, nunca com `innerHTML` para dados do usuário.
3. A tela precisa funcionar em celular e em computador, com foco visível no teclado e contraste legível.
4. Os textos usam linguagem simples, com botões que dizem exatamente o que fazem.
5. Os filtros chamam a API (`/api/links?collection_id=&status=`), em vez de filtrar tudo no cliente.

## Entregas

- `public/index.html`
- `public/style.css`
- `public/app.js`
- `public/_headers`

## Critério de pronto

Dá para entrar, criar coleção, salvar, filtrar, editar, excluir e publicar uma coleção sem erros no console.
