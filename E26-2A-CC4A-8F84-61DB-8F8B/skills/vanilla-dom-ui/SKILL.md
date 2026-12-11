---
name: vanilla-dom-ui
description: Padrões de interface do Batalha Naval Tático em HTML5, CSS3 e JavaScript puro, com malha 10x10, posicionamento de frota, combate por coordenadas, acessibilidade e responsividade.
---

# Skill: Interface Web em HTML5, CSS3 e JavaScript Puro

## Quando usar

Use esta skill ao criar ou alterar `public/index.html`, `public/styles.css` e `public/app.js`, ou ao revisar UX, acessibilidade e responsividade.

## Regras invioláveis

1. **Zero frameworks de UI**: nada de React, Vue, Angular, Svelte, jQuery, Tailwind ou bibliotecas de componentes.
2. **DOM nativo**: `createElement`, `textContent`, `classList`, `dataset`, `addEventListener`.
3. **Sem `innerHTML` com dados do usuário/servidor** (previne XSS). Para conteúdo dinâmico, monte nós.
4. **Sem sombras em texto**: não usar `text-shadow` nem `filter: drop-shadow(...)` em elementos de texto.
5. **Chave Única no rodapé**: `<footer>` deve conter `E26-2A-CC4A-8F84-61DB-8F8B`.
6. **O cliente não decide o jogo**: a UI apenas envia intenções e renderiza respostas do backend.

## Estrutura de telas (implementada)

SPA com roteamento por hash (`#/` e `#/game/:id`), sobrevivendo a F5 e ao botão Voltar.
Cada tela é um `<template id="tpl-*">` clonado por `mount()`:

```
header  → perfil Discord (avatar, @username, user_id) + vitórias/derrotas/partidas + Sair
main#mainContent (tabindex=-1, alvo do skip link)
  ├── tpl-login    → explicação + "Entrar com Discord" + ?auth_error=
  ├── tpl-lobby    → criar, entrar por código, partidas abertas, minhas partidas, placar
  ├── tpl-waiting  → código + copiar + cancelar + polling
  ├── tpl-placing  → malha própria + seleção de navio + H/V + confirmar
  ├── tpl-battle   → minha frota + radar de ataque + turno + histórico + desistir
  ├── tpl-result   → vitória/derrota/cancelada + motivo + estatísticas
  └── tpl-error    → falha de rede/404 com "tentar de novo"
footer  → Chave Única + licença MIT
```

- `<dialog id="confirmDialog">` para ações destrutivas (`form method="dialog"`).
  **Cuidado:** o reset global `* { margin: 0 }` anula o `margin: auto` que centraliza
  o `<dialog>` nativo — reponha `margin: auto` na classe do modal.
- `#liveRegion` (`aria-live="polite"`, `.sr-only`) anuncia tiro, turno e desfecho.
- Toasts usam `role="status"` (ou `alert` em erro) em cada nó.

## Malha 10x10

- `CSS Grid` com `grid-template-columns: var(--axis) repeat(10, minmax(0, 1fr))` e células `<button type="button">`.
- Cada célula tem `data-row`, `data-col`, `data-cell-state` e `aria-label` descritivo (ex.: "Linha 3, coluna 5 (C3), água").
- Roving tabindex + setas ↑↓←→, `Home`/`End`; foco visível (`outline` de 2 px).
- Estados distintos com **glifo + cor + texto acessível**: vazio, navio, prévia válida/inválida, água (`•`), acerto (`✕`), afundado (`✖`).
- Contraste mínimo 4.5:1 para o glifo em todos os estados (validado por cálculo WCAG, pior caso 4.91:1).

## Posicionamento

- Selecionar navio e orientação (H/V), com pré-visualização ao passar/focar.
- Destacar em vermelho quando ultrapassar limites ou sobrepor outro navio.
- Permitir girar com botão e tecla `R`; confirmar frota só quando todos os navios forem válidos.
- Feedback imediato, mas a validação final é do servidor.

## Combate

- Clique/toque na malha adversária envia `POST /api/games/:id/shots` com `{row, col}`.
- **Single-flight**: enquanto o `fetch` está em andamento, `shotInFlight` desabilita todos os cliques (`.is-locked`).
- Só enviar quando `game.yourTurn`; fora da vez, o radar fica travado (cursor `not-allowed`) mas o glifo continua legível (≥ 4.5:1).
- Renderizar `agua`, `acerto`, `afundado` com `textContent` e classes.
- Exibir histórico (`turnNo`, "Você atirou em D4 → Água") e faixa de turno; tratar `409` recarregando o estado.
- Polling de 3 s (10 s no lobby), pausado em `document.hidden` e retomado em `visibilitychange`; re-renderizar só quando a assinatura do estado muda.

## Fetch e erros

- Centralizar `fetch` em uma função com `credentials: "same-origin"`, timeout e tratamento de `401/403/409/500`.
- Estado de carregamento visível; mensagens de erro claras e sem detalhes internos.
- Após `401`, oferecer login novamente.

## Responsividade e acessibilidade

- Layout fluido até 360px; malhas com `aspect-ratio: 1` e células tocáveis (mín. ~32px).
- Navegação por teclado nas células; foco visível; `aria-live` para resultados.
- Contraste mínimo AA; tipografia com peso 700/800 em vez de sombras.

## Rodapé

```html
<footer>
  Chave Única: <code>E26-2A-CC4A-8F84-61DB-8F8B</code> · Licenciado sob MIT
</footer>
```
