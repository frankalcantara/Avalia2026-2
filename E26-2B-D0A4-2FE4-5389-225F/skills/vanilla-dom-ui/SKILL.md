---
name: vanilla-dom-ui
description: Como construir a interface da Vitrine de Achados e Perdidos em HTML5, CSS3 e JavaScript puro, com filtros cruzados rápidos e DOM seguro. Use ao criar ou mudar arquivos em public/.
---

# Skill: Interface em HTML5, CSS3 e JavaScript puro

Usada pelo **Agente Interface Vanilla**. A fonte da verdade é `docs/CONTRATO.md` (seções 4 e 5).

## Regras fixas

1. **Sem frameworks nem bibliotecas**: nada de React, Vue, Angular, Svelte, jQuery, Tailwind ou CDN.
   Sem `package.json` com dependências de interface. JavaScript em módulos ES (`<script type="module">`).
2. **DOM seguro**: crie nós com `document.createElement`, preencha com `textContent`, troque listas com
   `replaceChildren`. Proibido `innerHTML`, `outerHTML`, `insertAdjacentHTML` e `document.write` com qualquer
   dado vindo da API, da URL ou do usuário. URLs de avatar só são usadas se começarem com
   `https://cdn.discordapp.com/`.
3. **Sem scripts nem estilos inline** (a CSP de `public/_headers` bloqueia): nada de `onclick=""` nem
   `style=""`; use `addEventListener` e classes.
4. **Tipografia limpa**: nunca `text-shadow`. Contraste por cor, peso e fundo sólido.
5. **Rodapé**: a chave `E26-2B-D0A4-2FE4-5389-225F` fica escrita no `<footer>` do HTML estático (o avaliador
   lê o HTML sem executar JavaScript).

## Filtros cruzados rápidos

- Carregue `GET /api/items` uma vez e guarde em memória; recarregue só depois de mudanças.
- A cada interação, aplique todos os filtros juntos (tipo, categoria, status, texto, local, datas) numa
  função pura `filtrar(itens, filtros)`; normalize texto com `normalize("NFD")` e remoção de acentos.
- Contadores por faceta: para cada opção de uma faceta, conte os itens que passariam com os **outros**
  filtros ativos e aquela opção.
- Texto livre com `debounce` de ~150 ms; o resto é imediato. Estado dos filtros espelhado na URL com
  `history.replaceState`.
- Renderização em lote (`DocumentFragment`) para a lista não piscar.

## Acessibilidade e responsividade

- `<label>` em todo campo, foco visível, `aria-pressed` nas pílulas, `aria-live="polite"` para avisos,
  `<dialog>` nativo com `showModal()` e fechamento por Esc.
- Layout em grid/flex que funciona de 320 px até desktop; alvos de toque de pelo menos 44 px.

## Chamadas à API

- Um único helper `api(caminho, { metodo, corpo })` que envia JSON com `credentials: "same-origin"`, lê
  `{ ok, erro }` e lança erro com a mensagem do servidor. A interface mostra essa mensagem.
- A interface nunca decide permissão: botões aparecem conforme os dados, mas quem valida é o servidor.

## Pronto quando

- Fluxo completo funciona no navegador: entrar, cadastrar, filtrar, reivindicar, aceitar, concluir, encerrar.
- Nenhum erro no console e nenhuma violação de CSP.
