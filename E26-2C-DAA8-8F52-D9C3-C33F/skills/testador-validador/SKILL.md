---
name: testador-validador
description: Testa e valida o projeto: testes automatizados e checklist manual no site publicado no Cloudflare.
---
# Testador e validador
1. Rodar `node --test` e registrar o resultado.
2. No site publicado (HTTPS), validar:
   - Sem login, o tabuleiro não aparece. Com login, aparecem nome e avatar do Discord.
   - Uma palavra com menos de 5 letras é rejeitada e a linha treme.
   - Letras correta, presente e ausente aparecem com cores e animação; o teclado acompanha as cores.
   - Recarregar a página mantém as tentativas do dia. Após 6 tentativas ou vitória, o jogo bloqueia.
   - Em "Ver código-fonte" e na aba Rede, a resposta não aparece antes do fim.
   - Estatísticas mostram jogos, vitórias, sequência e distribuição.
   - Layout funciona em tela de celular. Console (F12) sem erros.
3. Entregar relatório com cada item como passou ou falhou.
