---
name: campo-minado-regras
description: Regras do Campo Minado e decisões de projeto (primeiro clique seguro, cascata de áreas vazias, vitória, tempo e recordes) usadas por todos os agentes como fonte única de verdade do domínio.
---

# Skill: Regras do Campo Minado deste projeto

Fonte de verdade do domínio. Implementação em `src/minesweeper.js`; contrato em `docs/API.md`.

1. **Tabuleiro personalizável:** presets fácil 9×9/10, médio 16×16/40, difícil 16×30/99; personalizado: linhas 5–30, colunas 5–40, minas 1…(linhas·colunas−9).
2. **Minas só no servidor.** São sorteadas na **primeira jogada**, excluindo a célula clicada e seus 8 vizinhos (quando couber), e gravadas no D1 (`jogos.minas_mapa`) associadas ao usuário da sessão Discord.
3. **Clique esquerdo** revela: mina → derrota; número → mostra o valor; **0 → o servidor devolve toda a área vazia e o cliente a pinta com recursão no DOM**.
4. **Clique direito** alterna bandeira; célula com bandeira não pode ser revelada; célula aberta não aceita bandeira.
5. **Vitória:** todas as células sem mina abertas. O servidor mede `tempo = finalizado_em − iniciado_em` (relógio do servidor, a partir da 1ª jogada).
6. **Recordes globais:** em vitória, grava-se o melhor tempo por (jogador, configuração); o ranking mostra o top 20 por configuração.
7. **Derrota:** o servidor revela as posições das minas (a partida já acabou) e nada mais é aceito para aquele jogo.
8. Uma partida ativa por usuário; iniciar nova partida abandona a anterior.
