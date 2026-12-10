---
name: frontend-vanilla
description: Constrói interfaces com HTML5, CSS3 e JavaScript puro (sem frameworks), seguras contra XSS, responsivas e acessíveis. Use quando o projeto proíbe frameworks de interface.
---

# Interface com HTML, CSS e JavaScript puro

## JavaScript

- Monte o DOM com `document.createElement` e `textContent`. Nunca use `innerHTML` com texto digitado pelo usuário.
- Use uma função auxiliar para criar elementos e uma função `render()` que redesenha a tela a partir de um objeto `state`.
- Toda chamada à API passa por uma função `api()` que trata erros e mostra a mensagem do servidor.
- Links externos usam `target="_blank"` com `rel="noopener noreferrer"`, e só se a URL começar com `http://` ou `https://`.
- Botões de ação desligam durante a requisição, para não enviar o formulário duas vezes.

## HTML

- Use elementos semânticos: `header`, `nav`, `main`, `aside`, `footer`.
- Formulários dentro de `<dialog>` abertos com `showModal()`.
- Cada campo tem um `<label>` ligado ao `for`. Botões que mudam de estado usam `aria-pressed`.

## CSS

- Variáveis em `:root` para cores e tipografia.
- Layout com grid e flexbox, com um ponto de quebra para celular.
- Foco visível com `:focus-visible`, contraste suficiente e `prefers-reduced-motion` respeitado.
- Linhas de texto com no máximo cerca de 70 caracteres.

## Cabeçalhos de segurança

Um arquivo `_headers` na pasta publicada define `Content-Security-Policy`, `X-Content-Type-Options` e `X-Frame-Options`. Com essa política, não pode haver script nem estilo escrito dentro do HTML.
