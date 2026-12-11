# Documentação de Engenharia de Agentes e Harness (E26-2C-2137-5951-5D9F-CDAE)

> **Requisito da Rubrica (25 pontos):** Uso obrigatório de no mínimo **3 agentes diferentes**, incluindo obrigatoriamente **1 agente dedicado a teste e validação**. Documentar o harness utilizado e as skills na pasta `skills/`.

## 1. Ambiente de Orquestração (Harness Utilizado)

- **Harness Principal:** GitHub Copilot no Visual Studio Code (Copilot SDK).
- **Modelo(s) Base:**
  - **Backend Developer:** modelo base não identificado.
  - **Frontend Developer:** agente Copilot Fusion; modelo base não identificado.
  - **QA and Validation:** agente Copilot Fusion; modelo base não identificado.
  - **Ferramenta auxiliar:** ChatGPT (GPT-6.2), utilizado para orientação, planejamento e acompanhamento dos testes manuais. Não substitui os três agentes documentados nesta rubrica.
- **Estratégia de Coordenação:** O trabalho foi organizado em frentes de backend, frontend e validação. As interfaces foram desenvolvidas para consumir as rotas da aplicação e a validação revisou os requisitos, os contratos entre frontend e backend e os resultados dos testes.

## 2. Agentes Criados e Responsabilidades

### Agente 1: Backend Developer

- **Papel:** Desenvolver e revisar o backend com Cloudflare Pages Functions e Cloudflare D1, incluindo autenticação Discord OAuth2, sessões, validações de negócio e operações de artigos, comentários e curtidas.
- **Participação no projeto:** Trabalho na implementação e revisão das rotas e da persistência de dados. Após a auditoria, também houve correção da rota diagnóstica `functions/api/status.js`.
- **Skill utilizada:** [`skills/serverless-d1-discord/SKILL.md`](./skills/serverless-d1-discord/SKILL.md)
- **Entregas relacionadas:** Rotas de autenticação, artigos, comentários, curtidas e perfil de autores; uso de consultas parametrizadas e validações no servidor.

### Agente 2: Frontend Developer

- **Papel:** Desenvolver a interface responsiva e acessível com HTML5, CSS3 e JavaScript puro, sem frameworks de UI proibidos.
- **Participação no projeto:** Trabalho em `public/index.html`, `public/styles.css` e `public/app.js`, integrando as telas às APIs. Após a auditoria, foram tratadas condições de corrida nas curtidas, rótulo acessível do perfil e preferência por movimento reduzido.
- **Skill utilizada:** [`skills/vanilla-dom-ui/SKILL.md`](./skills/vanilla-dom-ui/SKILL.md)
- **Entregas relacionadas:** Página inicial, páginas de artigo e autor, autenticação, formulários, comentários, curtidas, estados de carregamento e mensagens de erro.

### Agente 3: QA and Validation (Agente dedicado a teste e validação)

- **Papel:** Auditar os requisitos do projeto, revisar frontend e backend, verificar segurança, acessibilidade, documentação e critérios de entrega.
- **Participação no projeto:** Auditoria do projeto e identificação de problemas, incluindo exposição de registros na rota de status e pontos de melhoria no frontend. Os achados foram encaminhados para correção.
- **Skill utilizada:** [`skills/teste-validacao/SKILL.md`](./skills/teste-validacao/SKILL.md)
- **Entregas relacionadas:** Relatório de auditoria e verificação com o validador local. Na execução final, o resultado foi **9 de 9 verificações**, incluindo a confirmação da disponibilidade online do projeto no Cloudflare Pages.

## 3. Processo de Implementação e Validação

1. Foram consultados o README, a rubrica, as instruções dos agentes e as skills do projeto.
2. O backend e a persistência foram implementados com validações nas rotas; o frontend foi integrado às APIs existentes.
3. A equipe de QA revisou os requisitos e registrou os problemas encontrados. As correções foram feitas nas áreas apontadas pela auditoria.
4. Na execução inicial de `node validar-local.mjs E26-2C-2137-5951-5D9F-CDAE`, **8 de 9 verificações passaram**. Após a publicação e configuração do ambiente de produção, uma nova execução confirmou **9 de 9 verificações**, atendendo a todos os pré-requisitos estruturais.
5. Após as correções, foram realizados testes manuais em produção, incluindo autenticação Discord, criação, edição e exclusão de artigos, comentários, curtidas, remoção de curtidas e logout, com resultados satisfatórios.

## 4. Skills Utilizadas

- [`skills/serverless-d1-discord/SKILL.md`](./skills/serverless-d1-discord/SKILL.md) — Cloudflare Pages Functions, D1, consultas parametrizadas e Discord OAuth2.
- [`skills/vanilla-dom-ui/SKILL.md`](./skills/vanilla-dom-ui/SKILL.md) — interface HTML, CSS e JavaScript puro, acessibilidade e uso do DOM.
- [`skills/teste-validacao/SKILL.md`](./skills/teste-validacao/SKILL.md) — verificação dos requisitos, segurança e validação local.