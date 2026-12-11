# Engenharia de agentes

Projeto #8 — Gerenciador de Fichas e Rolagem de Dados para RPG

Chave `E26-2A-DFD0-D6A0-497A-6BF1`

## Harness e coordenação

O desenvolvimento utilizou o harness de agentes do Codex. Um agente coordenador distribuiu tarefas, definiu o contrato JSON entre interface e servidor e integrou as entregas. Três agentes especializados trabalharam na mesma subpasta, com um agente independente dedicado aos testes. Cada agente usou a skill correspondente abaixo; os arquivos dessas skills estão incluídos no repositório.

## Agente 1 — Backend e dados

Implementou Cloudflare Pages Functions, autenticação Discord OAuth2, esquema D1, autorização das fichas e rolagem no servidor. Skill: [serverless-d1-discord](skills/serverless-d1-discord/SKILL.md).

## Agente 2 — Interface

Implementou HTML5, CSS3 e JavaScript puro, formulários de fichas, modificadores, rolagens e histórico responsivo. Skill: [vanilla-dom-ui](skills/vanilla-dom-ui/SKILL.md).

## Agente 3 — Teste e validação

Verificou a migração, autenticação simulada, regras de entrada e autorização, persistência e histórico de rolagens. Skill: [teste-validacao](skills/teste-validacao/SKILL.md).

## Verificação

Os testes locais do backend usam `node --test tests/backend.test.mjs` com SQLite local e respostas simuladas do Discord. A compilação das Functions e `node validar-local.mjs E26-2A-DFD0-D6A0-497A-6BF1`, executado na raiz do repositório, complementam as verificações locais. A autenticação real e a implantação devem ser conferidas no endereço publicado, com as configurações e o banco de produção.
