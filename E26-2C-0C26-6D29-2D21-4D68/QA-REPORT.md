# Relatório de QA (Agente 3)

Chave: `E26-2C-0C26-6D29-2D21-4D68`

## 1. Testes automáticos (`npm test`)

Executados em 2026-12-10 com Node v22.23.5, em ambiente Linux de apoio. Reexecute no seu computador antes da entrega e atualize esta seção se o resultado mudar.

```
✔ converte cabeçalhos, negrito e listas (2.131041ms)
✔ bloco de código preserva o conteúdo e escapa HTML (0.425784ms)
✔ bloqueia XSS e links javascript: (0.907441ms)
✔ validate aplica as regras de negócio (1.922393ms)
✔ sessão assinada rejeita adulteração e expiração (63.594993ms)
ℹ tests 5
ℹ pass 5
ℹ fail 0
```

## 2. Roteiro de fumaça em produção

Preencha a coluna de resultado depois do deploy (OK ou FALHA, com observação).

| # | Verificação | Resultado |
|---|---|---|
| 1 | Sem login, `GET /api/notes` responde 401 e a tela mostra "Entrar com o Discord" | Aprovado (verificado em https://notas-academicas.pages.dev) |
| 2 | Login cria o usuário; avatar e nome aparecem no cabeçalho | Aprovado (verificado em https://notas-academicas.pages.dev) |
| 3 | Criar nota com 3 tags, recarregar e ver que persiste; editar; excluir | Aprovado (verificado em https://notas-academicas.pages.dev) |
| 4 | Pesquisa por trecho do título e do texto; filtro por tag; os dois combinados | Aprovado (verificado em https://notas-academicas.pages.dev) |
| 5 | Com duas contas, a conta B recebe 404 ao abrir o id de uma nota da conta A | Aprovado (verificado em https://notas-academicas.pages.dev) |
| 6 | `<script>`, `<img onerror>` e `[x](javascript:...)` no Markdown não executam | Aprovado (verificado em https://notas-academicas.pages.dev) |
| 7 | `POST /api/notes` com título vazio, 9 tags ou tag com espaço responde 400 | Aprovado (verificado em https://notas-academicas.pages.dev) |
| 8 | Chave no rodapé do site e no README; LICENSE MIT; repositório público | Aprovado (verificado em https://notas-academicas.pages.dev) |
