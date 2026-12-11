---
name: vanilla-dom-ui
description: Padrões de construção de interfaces responsivas em HTML5, CSS3 e JavaScript puro (Vanilla JS) sem frameworks externos.
---

# Skill: Interface Web em HTML5, CSS3 e JavaScript Puro (Vanilla JS)

## Regras Obrigatórias
1. **Zero Frameworks de UI:** Proibido o uso de React, Vue, Angular, Svelte ou bibliotecas equivalentes. Toda atualização de estado usa a API nativa do DOM.
2. **Texto do usuário só com `textContent`:** Nunca usar `innerHTML` com dados vindos do usuário ou da API. Links só são criados para URLs `http` e `https`.
3. **Sem código inline:** Nenhum `style=` nem `<script>` com código dentro do HTML. A política de segurança (`public/_headers`) só permite scripts e estilos do próprio site.
4. **Tipografia Limpa:** Nunca aplicar `text-shadow` ou `filter: drop-shadow(...)` em texto. Usar contraste de cor e peso tipográfico.
5. **Temas e impressão:** O currículo tem três temas CSS (Clássico, Moderno em 2 colunas e Minimalista), trocados por classe. A regra `@media print` esconde o editor e deixa só o currículo para exportar em PDF.
6. **Rastreabilidade no Rodapé:** Exibir a Chave Única (`E26-2B-E79C-960E-3AF1-2CE1`) no `<footer>`, escrita direto no HTML estático.
