# Agentes utilizados

O trabalho foi desenvolvido no harness de agentes do Codex, com tarefas independentes e revisão de integração pela sessão principal. Os seguintes agentes foram efetivamente acionados:

## Agente 1 — Interface

Responsável pela interface responsiva em HTML, CSS e JavaScript puro, formulário, visualização e filtros. Aplicou as diretrizes de `skills/vanilla-dom-ui/SKILL.md` e `skills/impeccable/SKILL.md`; verificou o layout em tamanhos de desktop e celular.

## Agente 2 — Backend

Responsável pelas Cloudflare Pages Functions, autenticação Discord, persistência no D1 e validações de negócio no servidor, incluindo a proibição de autoelogio. Aplicou `skills/serverless-d1-discord/SKILL.md`.

## Agente 3 — Teste e validação

Responsável por testar os endpoints e seus casos inválidos, revisar a integração e executar o validador local oficial. Aplicou `skills/teste-validacao/SKILL.md`. A publicação, login real e testes em produção dependem da configuração das contas correspondentes.

A coordenação foi feita pela sessão principal do Codex. Os arquivos das skills estão incluídos em `skills/` para auditoria.

