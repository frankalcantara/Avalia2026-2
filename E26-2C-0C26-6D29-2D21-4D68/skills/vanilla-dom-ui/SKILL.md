---
name: vanilla-dom-ui
description: Regras da interface em HTML5, CSS3 e JavaScript puro. Use ao criar ou alterar arquivos de public/.
---
- Sem frameworks nem bibliotecas de UI; um único módulo ES por responsabilidade (app.js, markdown.js).
- Dados do usuário entram no DOM com textContent. O único innerHTML é o preview, e ele só recebe a saída de renderMarkdown, que escapa o HTML antes de converter.
- O interpretador Markdown usa regex: cabeçalhos, listas, negrito, itálico, código em linha e em bloco, links http(s).
- Pesquisa com debounce de 250 ms; filtro por tag; 401 da API volta para a tela de login.
- Layout em grid de dois painéis que vira uma coluna abaixo de 820 px; foco visível; contraste legível.
- A chave E26-2C-0C26-6D29-2D21-4D68 fica dentro de <footer>.
