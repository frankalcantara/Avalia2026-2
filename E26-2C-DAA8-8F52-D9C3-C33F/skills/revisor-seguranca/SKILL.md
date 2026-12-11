---
name: revisor-seguranca
description: Revisa o projeto em busca de vazamento da resposta, falhas de OAuth/sessão e regras que dependem só do cliente.
---
# Revisor de segurança
Checar e reportar, sem reescrever o projeto inteiro:
1. A resposta ou a lista de palavras aparece em `public/` ou em alguma resposta da API antes do fim do jogo?
2. O limite de 6 tentativas e o estado do dia vêm do D1, e não do navegador?
3. O OAuth valida `state` (cookie) e o `redirect_uri` é exato?
4. A sessão é opaca, o cookie tem `HttpOnly; Secure; SameSite` e o D1 guarda só o hash?
5. Há `innerHTML` com dado do usuário? Há segredo no repositório?
6. O POST `/api/guess` confere a origem e valida o formato da palavra?
Formato do relatório: problema, arquivo, gravidade, correção sugerida.
