---
name: revisao-seguranca
description: Checklist do Agente Revisor de Segurança para a Vitrine de Achados e Perdidos - sessão, OAuth2, CSRF, autorização por papel, SQL, XSS e vazamento de contatos. Use antes de cada commit que toque functions/, src/ ou public/.
---

# Skill: Revisão de Segurança

Usada pelo **Agente Revisor de Segurança**. Ele lê o código como um atacante, só aponta problemas com
evidência (arquivo, linha, requisição que explora) e não reescreve o projeto.

## Checklist

1. **Autenticação**: toda mutação chama o helper de sessão antes de qualquer outra coisa; nenhuma rota usa
   `user_id`, `autor_id`, `username` ou `status` vindos do corpo, da query ou de cookie não verificado.
2. **OAuth2**: `state` aleatório, ligado ao navegador por cookie HttpOnly e conferido; `redirect_uri` fixo na
   origem; o segredo nunca sai do servidor; falhas não revelam detalhes.
3. **Sessão**: token com 256 bits de aleatoriedade, só o hash no banco, expiração conferida no servidor,
   logout apaga no banco; cookie `HttpOnly; Secure; SameSite=Lax`.
4. **CSRF**: mutações exigem `Origin` igual à origem e `Content-Type: application/json`.
5. **Autorização por papel**: aceitar/recusar/encerrar só o autor; cancelar só o reivindicante; concluir só
   as duas partes; ninguém reivindica o próprio item.
6. **Corridas**: atualizações de estado com condição no `WHERE` e `batch`; duas aceitações simultâneas não
   deixam o item com duas reivindicações aceitas (índice único parcial + checagem de `changes`).
7. **SQL**: só `prepare().bind()`; nada de interpolação.
8. **XSS**: nenhum dado entra no DOM por `innerHTML`; CSP sem `unsafe-inline`; avatares só do CDN do Discord.
9. **Privacidade**: contatos do Discord só para as duas partes; listagem pública sem `username`.
10. **Abuso**: limites de tamanho de corpo e de campos, limites diários por usuário, respostas 429.

## Saída

Lista priorizada (`crítico`, `alto`, `médio`, `baixo`) com evidência e correção sugerida em uma frase.
Se nada for encontrado num item do checklist, diga explicitamente que foi verificado.
