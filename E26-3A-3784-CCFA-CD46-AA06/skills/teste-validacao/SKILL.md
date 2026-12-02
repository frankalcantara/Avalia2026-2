---
name: teste-validacao
description: Protocolo do agente de teste e validação do Campo Minado: testes automatizados com node --test, D1 simulado, tentativas de burlar o servidor e auditoria da rubrica de 100 pontos.
---

# Skill: Agente de Teste e Validação

O agente de teste **não escreve código de produção**. Ele escreve testes em `tests/`, executa-os, tenta quebrar o sistema e reporta falhas com evidência. Só corrige bugs de produção quando o orquestrador autoriza; caso contrário, relata arquivo/linha e o comportamento esperado.

## Como testar sem a Cloudflare

- `node --test tests/` roda tudo (Node 20+; `node:sqlite` exige Node 22+ — nos testes de integração, pular com `skip` se indisponível).
- Para as Functions, criar `tests/helpers/d1-fake.mjs`: simula `env.DB` (`prepare().bind().first()/all()/run()`, `batch()`) sobre `node:sqlite` aplicando `migrations/0001_init.sql`. Chamar `onRequestPost({ request, env })` diretamente com `Request` reais.
- Mockar `fetch` global para o Discord (token e `/users/@me`).

## Checklist obrigatório

1. **Núcleo (`src/minesweeper.js`):** validação de config (limites, preset, tipos), primeiro clique nunca é mina (inclusive 1000 sorteios), nº de minas exato, cascata abre exatamente a área vazia e suas bordas, bandeira bloqueia abertura, vitória só com todas as seguras abertas.
2. **Contrato (`docs/API.md`):** cada rota, cada código HTTP e cada campo do JSON.
3. **Anti-trapaça:** nenhuma resposta de jogo `ativo` contém `minas_mapa`, `minasReveladas` ou algo que revele minas; jogo de outro usuário → 404; jogada após fim → 409; coordenadas fora do tabuleiro, negativas, fracionárias ou string → 400; corpo não-JSON → 400; `POST` com `Origin` diferente → 403; sem cookie → 401.
4. **Tempo e recorde:** tempo calculado pelo servidor; recorde só é substituído por tempo menor; leaderboard ordenado e com um registro por jogador.
5. **Segurança:** SQL com `bind`, cookie `HttpOnly`, token de sessão nunca gravado em claro, `state` OAuth inválido rejeitado.
6. **Frontend (leitura estática):** nenhum `innerHTML` com dado externo, nenhum framework, `<footer>` com a chave, nenhum script/estilo inline.
7. **Rubrica:** rodar `node validar-local.mjs E26-3A-3784-CCFA-CD46-AA06` na raiz do repositório oficial (cópia da pasta) e registrar o resultado.

## Saída

Relatório em `docs/RELATORIO-VALIDACAO.md`: o que foi testado, comandos, resultado (passou/falhou), bugs encontrados (arquivo, linha, correção sugerida).
