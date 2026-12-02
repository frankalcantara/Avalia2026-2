---
name: vanilla-dom-ui
description: Padrões de interface responsiva em HTML5, CSS3 e JavaScript puro (Vanilla JS) para o Campo Minado, incluindo recursão no DOM, clique direito e toque longo.
---

# Skill: Interface Web em HTML5, CSS3 e Vanilla JS

Use esta skill ao escrever qualquer arquivo em `public/`.

## Regras obrigatórias

1. **Zero frameworks/bibliotecas de UI** (React, Vue, Angular, Svelte, jQuery…). Apenas APIs nativas do DOM, `fetch` e módulos ES.
2. **Segurança:** nomes de usuário e qualquer texto externo entram no DOM com `textContent`. Proibido `innerHTML` com dado externo. Sem `<script>` ou `style=""` inline (a CSP em `public/_headers` bloqueia): todo JS em `app.js`, todo CSS em `styles.css`. Estilos dinâmicos via `element.style.setProperty` / classes.
3. **Rodapé de rastreabilidade:** `<footer>` estático em `index.html` contendo a Chave Única `E26-3A-3784-CCFA-CD46-AA06` (não pode depender de JS para aparecer).
4. **Eventos do tabuleiro (delegação no contêiner):**
   - `click` → revelar; `contextmenu` (`preventDefault`) → bandeira;
   - toque longo (≈450 ms) → bandeira, e botão "modo bandeira" para telas de toque.
5. **Recursão no DOM:** a função recursiva `abrirNoDom(linha, coluna, mapa)` pinta a célula e, quando o servidor informou valor `0` (nenhuma mina no perímetro), chama a si mesma para os 8 vizinhos ainda ocultos presentes no mapa devolvido pelo servidor.
6. **O cliente nunca conhece as minas** antes do fim da partida; só renderiza o que `docs/API.md` entrega.
7. **Tipografia limpa:** sem `text-shadow` nem `drop-shadow` em texto; contraste AA; números 1–8 com cores distintas **e** legíveis.
8. **Responsivo e acessível:** células com tamanho em `clamp()`, rolagem horizontal do tabuleiro em telas pequenas, `aria-label` nas células, `aria-live` para status, foco visível, botões reais (`<button>`).
9. Estados de UI: deslogado (botão "Entrar com Discord"), logado (avatar + nome + "Sair"), carregando, erro de rede/servidor (mensagem em `role="alert"`), partida ganha/perdida.
10. Relógio: exibir a partir do `decorridoMs` informado pelo servidor + `setInterval` local apenas para exibição; ao terminar, mostrar o `tempoFinalMs` oficial.
