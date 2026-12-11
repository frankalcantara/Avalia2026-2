---
name: teste-validacao
description: Protocolo do Agente de Teste e Validação da Vitrine de Achados e Perdidos - testes automatizados sem dependências (node:test + node:sqlite), tentativas de burlar as regras do servidor e conferência da entrega. Use depois de qualquer mudança em functions/, src/, migrations/ ou public/.
---

# Skill: Teste e Validação

Usada pelo **Agente de Teste e Validação**. Ele não escreve código de produção: escreve e roda testes,
tenta quebrar as regras e devolve um relatório com o que falhou (arquivo, linha, como reproduzir).

## Ferramentas (zero dependências)

- `node --test tests/` com `node:test` e `node:assert/strict` (Node 22.5 ou mais novo).
- `tests/apoio/d1.mjs`: adaptador que imita o D1 (`prepare`, `bind`, `first`, `all`, `run`, `batch`) sobre
  `node:sqlite` em memória, aplicando os arquivos reais de `migrations/` em ordem.
- `tests/apoio/contexto.mjs`: monta `{ request, env, params }` para chamar as Functions direto, cria usuários
  e sessões de teste e troca `globalThis.fetch` por um falso do Discord.
- `dev/servidor-local.mjs`: sobe a aplicação no navegador com SQLite local e login de desenvolvimento
  (só existe nesse servidor; as Functions publicadas aceitam apenas Discord).

## O que todo ciclo cobre

1. **Regras de negócio** (seção 3 do contrato), uma por teste: próprio item, item indisponível, duplicata,
   contatos das duas partes gravados, aceitar recusa as outras, cancelar devolve o item, concluir encerra,
   encerrar recusa as ativas, limites de 24 h.
2. **Anti-manipulação**: sem sessão (401), sessão vencida, papel errado (403), id inexistente ou inválido
   (404), transição impossível (409), corpo inválido (400), sem JSON (415), corpo grande (413), `Origin`
   ausente ou de outro site (403), campos extras como `autor_id` e `status` ignorados.
3. **OAuth**: `state` ausente ou diferente, erro do Discord, troca de código falhando, sucesso (cria usuário,
   guarda só o hash do token, cookie HttpOnly/Secure/SameSite).
4. **Privacidade**: listagem pública e detalhe para terceiros sem `contato_*` nem `username`.
5. **Interface (estático)**: nenhum `innerHTML`/`insertAdjacentHTML` em `public/`, nenhum `text-shadow`,
   chave no `<footer>` do `index.html`, nenhum script ou estilo inline.
6. **Entrega**: `node validar-local.mjs E26-2B-D0A4-2FE4-5389-225F` na raiz do repositório e
   `git diff --name-only` só com caminhos dentro de `E26-2B-D0A4-2FE4-5389-225F/`.

## Como relatar

- Liste cada falha com o teste, o resultado esperado e o obtido. Não "conserte" o teste para passar: se o
  código está errado, o relatório diz isso; se o teste está errado, diga por quê.
- Termine com o placar (`passaram / falharam`) e o que não foi possível verificar (ex.: deploy real).
