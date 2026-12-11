# Quiz Competitivo Temporizado — E26-2A-F579-1D77-D061-8716

- **Aluno:** Hadrian Alves da Cunha (RA: 2026107702)
- **Turma:** 2A
- **Chave Única de Exame:** `E26-2A-F579-1D77-D061-8716`
- **URL na Cloudflare Pages:** `https://87dc5e14.projeto-e26-2a-f579-1d77-d061-8716.pages.dev`
- **Banco D1:** `quiz-e26-db` (`6d22c2dd-943c-4723-ad0f-5103a789ac1b`)

## Como o quiz funciona
A ideia do quiz é responder perguntas antes de o tempo acabar e somar pontos. O jogador entra usando a conta do Discord pelo app Quiz-E26 escolhe uma categoria e puxa a próxima questão. Do lado do servidor fica registrada a hora em que a pergunta foi mandada e até que momento vale responder. Se você responde dentro do tempo e acerta o sistema conta o acerto e um bônus pela velocidade e joga no placar, mas se passar da hora já era, bloqueia e não pontua

## O que eu fiz e testei
Eu criei o app Quiz-E26 no portal do Discord peguei as chaves de login e coloquei as variáveis de ambiente junto com o binding do banco D1 quiz-e26-db lá na Cloudflare Pages. Também rodei a migração no banco remoto publiquei o site e fui testando a tela, o login e o comportamento do tempo para ver se tudo batia
