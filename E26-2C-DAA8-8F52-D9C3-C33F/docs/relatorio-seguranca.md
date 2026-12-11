# Relatorio de seguranca

## Resultado geral

Nenhuma falha critica ou vazamento confirmado da resposta foi encontrado no recorte revisado. Os controles de tentativas, sessao, OAuth e formato da palavra seguem no servidor ou usam protecoes adequadas.

## Lista de verificacao

| Item | Resultado | Observacao |
|---|---|---|
| 1. Resposta ou lista no cliente/API antes do fim | PASSOU | A lista fica em `functions/lib/words.js`; `public/app.js` e `public/index.html` nao a incluem. `/api/state` e `/api/guess` nao revelam a resposta enquanto o jogo esta em andamento. |
| 2. Limite e estado do dia no D1 | PASSOU | O dia e calculado no servidor em `functions/lib/util.js`; contagem, status e tentativas sao consultados e gravados nas tabelas D1 em `functions/api/guess.js` e `functions/api/state.js`. |
| 3. OAuth valida `state` e `redirect_uri` | PASSOU | Login gera `state` aleatorio e cookie `HttpOnly`/`Secure`/`SameSite=Lax`; callback valida o valor recebido contra o cookie. Login e callback constroem o mesmo callback a partir da origem da requisicao. |
| 4. Sessao opaca com cookies seguros e hash no D1 | PASSOU | `__Host-session` usa token aleatorio, `HttpOnly`, `Secure`, `SameSite=Lax` e valor expiravel. O D1 guarda `token_hash` SHA-256, nao o token bruto. |
| 5. `innerHTML` e segredos no repositorio | NAO PASSOU POR ALERTA | Nao existe uso de `innerHTML` em `public/app.js`. Existe o texto com aparencia de chave publica em `README.md` e no rodape de `public/index.html`, mas ele nao aparece ligado a codigo de autenticacao ou ao valor de uma variavel de ambiente. |
| 6. Origem e formato no POST `/api/guess` | PASSOU | O endpoint rejeita origem diferente da origem da propria requisicao e exige 5 caracteres ASCII apos normalizacao. O restante da valida de estado e limite ocorre no servidor. |

## Problemas encontrados

### Identificador apresentado como chave do projeto

- **Problema:** `E26-2C-DAA8-8F52-D9C3-C33F` esta publicado como "Chave unica do projeto" no [README.md](README.md) e no rodape de [public/index.html](../public/index.html).
- **Arquivo:** `README.md`; `public/index.html`
- **Gravidade:** Baixa
- **Correcao sugerida:** Confirmar que esse valor nao representa credencial ou segredo. Se representar uma chave privada, remove-la do repositorio e do historico conforme aplicavel, gira-la imediatamente e guardar apenas em uma variavel Secret do ambiente. Se for apenas um identificador publico, renomear a rotulo para indicar claramente que nao e secreto.

## Sem problema confirmado

- Nenhum uso de `innerHTML`, `outerHTML` ou `insertAdjacentHTML` foi encontrado em `public/app.js`.
- `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` e `WORD_SALT` sao referenciados como variaveis de ambiente; nao foram encontrados valores reais desses secrets no codigo revisado.
- `"segredo-de-teste"` ocorre apenas no ambiente de teste de `tests/api.test.mjs` e nao deve ser usado em producao.

## Comentario manual 

O item 5 foi marcado como alerta porque o agente viu a chave E26-2C-DAA8-8F52-D9C3-C33F no README e no rodapé. Essa chave é o identificador do trabalho exigido pelo enunciado, que manda colocá-la nesses dois lugares. Ela é pública e não é credencial nem segredo. Os segredos reais (DISCORD_CLIENT_SECRET e WORD_SALT) ficam apenas nas variáveis do Cloudflare. O alerta foi considerado falso positivo e nenhum código foi alterado.
