---
name: qa-checkout
description: Roteiro de testes de abuso e validação do checkout e da interface.
---
# QA do checkout
Casos obrigatórios: sem login → 401; `items` vazio → 400; `qty` 0, negativa, decimal ou >99 → 400; produto inexistente → 400; preço enviado pelo cliente é ignorado; qty > estoque → 409; total > saldo → 402; compra válida reduz saldo e estoque e aparece em `/api/orders`; duas compras simultâneas do último item: só uma passa.
Interface: filtros de preço, carrinho persiste ao recarregar, layout 360px, rodapé com a chave.
