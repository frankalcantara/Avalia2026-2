---
name: construtor-wordle
description: Constrói e altera o jogo Palavra do Dia (HTML/CSS/JS puro + Cloudflare Pages Functions + D1) sem frameworks.
---
# Construtor
- Interface só com HTML5, CSS3 e JavaScript puro. Criar grade e teclado com `document.createElement`; usar `textContent`, nunca `innerHTML` com dados externos.
- Toda regra do jogo (palavra do dia, avaliação, limite de 6, estatísticas) fica em `functions/`. O cliente só exibe.
- Nunca colocar a lista de palavras nem a resposta em `public/`.
- Segredos só em variáveis do Cloudflare (`DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `WORD_SALT`). Nunca no repositório.
- Mudanças de banco entram como nova migration em `migrations/`.
- Depois de cada mudança, rodar `node --test`.
