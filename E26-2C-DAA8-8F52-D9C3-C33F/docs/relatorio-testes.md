# Relatorio de testes

Data: 2026-12-10

## Resultado dos testes automatizados

Comando executado: `node --test`

- Resultado: **PASSOU**
- Testes: 10
- Falhas: 0
- Cancelamentos: 0
- Ignorados: 0

## Validacao contra o checklist

| Item | Resultado no codigo | Observacao |
|---|---|---|
| Sem login, o tabuleiro nao aparece | PASSOU | `/api/state` retorna 401 sem sessao. Em `public/app.js`, o tabuleiro e construido somente depois de uma resposta de estado autenticada; sem login, `public/index.html` mostra apenas o link de entrada. |
| Com login, aparecem nome e avatar do Discord | CONFIRMADO NO CODIGO; MANUAL PENDENTE | `public/app.js` monta o usuario a partir de `S.user.name` e `S.user.avatar`, retornados por `/api/state` a partir da tabela de usuarios. Validar visualmente no site apos autenticar. |
| Palavra com menos de 5 letras rejeitada e linha treme | CONFIRMADO NO CODIGO; MANUAL PENDENTE | `public/app.js` mostra erro e chama `shake(row)` quando `cur.length < 5`. O backend tambem rejeita palavras fora do formato `[A-Z]{5}`. |
| Letras correta, presente e ausente com cores e animacao; teclado acompanha | CONFIRMADO NO CODIGO; MANUAL PENDENTE | `evaluate()` calcula as classes `correct`, `present` e `absent`. `paintRow()` aplica flip com atraso por coluna e atualiza as teclas com a prioridade de cor. Validar aparencia no navegador. |
| Recarregar mantem tentativas; apos 6 tentativas ou vitoria bloqueia | PASSOU AUTOMATICAMENTE | Os testes confirmam o carregamento das tentativas sem vazamento da resposta, seis erros encerrando o jogo e bloqueio de novas tentativas apos acerto. O estado e persistido no D1 por usuario e dia. |
| Resposta nao aparece antes do fim em codigo-fonte/Rede | CONFIRMADO NO CODIGO; MANUAL PENDENTE | `public/app.js` nao contem a resposta, `/api/state` nao inclui `answer` durante o jogo e `/api/guess` somente retorna `answer` quando `status` e `lost`. Validar as abas Codigo-fonte e Rede no site. |
| Estatisticas mostram jogos, vitorias, sequencia e distribuicao | CONFIRMADO NO CODIGO; MANUAL PENDENTE | `showStats()` monta jogos, vitorias, sequencia, melhor sequencia e barras de distribuicao. Os testes cobrem streak, melhor sequencia e distribuicao. |
| Layout funciona no celular; console sem erros | MANUAL PENDENTE | O CSS usa largura responsiva, grid e controles adaptaveis. A validacao real em celular e o console do navegador precisam ser feitos apos login. |

## Verificacao realizada no site publicado

URL: https://palavra-dia.pages.dev

- HTTPS confirmado.
- Sem uma sessao Discord, a pagina mostra o titulo, a orientacao de login e o botao "Entrar com Discord".
- O tabuleiro nao aparece sem login.
- A carga da pagina registrou uma resposta HTTP 401 para a consulta de estado sem sessao, comportamento esperado.
- Itens que dependem da conta Discord, de tentativas, de animacoes e do console nao puderam ser finalizados sem login manual no navegador.

## Itens que precisam ser conferidos manualmente

1. Entrar no site com Discord e confirmar o nome e o avatar exibidos no cabecalho.
2. Tentar uma palavra com menos de 5 letras e confirmar que a linha treme e a mensagem de erro aparece.
3. Enviar tentativas e conferir as cores verde, amarelo e cinza, a animacao das linhas e a atualizacao das cores no teclado.
4. Recarregar a pagina depois de pelo menos uma tentativa e confirmar que o estado diario foi mantido.
5. Completar seis tentativas sem acerto ou acertar a palavra e confirmar que novas tentativas ficam bloqueadas.
6. Em "Ver codigo-fonte", confirmar que a palavra do dia nao aparece no HTML, JavaScript ou demais arquivos enviados ao cliente.
7. Na aba Rede, confirmar que `/api/state` e `/api/guess` nao retornam a resposta antes do fim do jogo e que ela aparece somente apos derrota.
8. Abrir Estatisticas e confirmar jogos, vitorias, sequencia, melhor sequencia e distribuicao por numero de tentativas.
9. Testar o layout em celular ou com o modo responsivo do navegador.
10. No Console do F12, confirmar que nao existe erro JavaScript ou mensagem inesperada durante login, tentativas e recarregamento.
## Confeência manual 

Ambiente: Node.js v24.15.0. Site publicado em https://palavra-dia.pages.dev.

Itens que o agente deixou como "manual pendente" e que conferi no navegador, depois de entrar com o Discord:
- Login com Discord funcionou e o tabuleiro apareceu.
- Letras com cores verde, amarela e cinza, com a animação de virada, e o teclado da tela acompanhou as cores.
- Palavra com menos de 5 letras: a linha tremeu e apareceu a mensagem de erro.
- Ao recarregar a página (F5), as tentativas do dia continuaram no tabuleiro.
- A janela de Estatísticas mostrou jogos, vitórias, sequência e distribuição de tentativas.
- Em "Ver código-fonte", não há lista de palavras nem a resposta.