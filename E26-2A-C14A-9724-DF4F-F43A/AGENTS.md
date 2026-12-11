# Engenharia de agentes — E26-2A-C14A-9724-DF4F-F43A

## Harness e coordenação

Execução no aplicativo Codex Desktop, com ferramentas de colaboração `spawn_agent`, mensagens entre agentes, terminal PowerShell e Node.js 24. Os três agentes abaixo foram realmente iniciados como sessões separadas nesta execução, além do coordenador principal. O identificador exato do modelo não foi exposto pela sessão; não é atribuído um modelo sem evidência.

O coordenador executou o inicializador oficial online, que validou a chave e identificou o projeto 39, distribuiu a implementação por diretórios e definiu o contrato JSON. Cada agente leu a skill local indicada. Os arquivos dessas skills estão versionados integralmente em `skills/`.

### Agente 1 — backend

Sessão `/root/backend`. Implementação das Pages Functions, esquema relacional D1, OAuth2 Discord, sessões, proteção CSRF e validação dos dados. Skill: [serverless-d1-discord](skills/serverless-d1-discord/SKILL.md). Arquivos sob `functions/`, `migrations/` e configuração Wrangler. Recebeu o contrato compartilhado do currículo e comunicou o requisito de SESSION_SECRET aos demais agentes.

### Agente 2 — frontend

Sessão `/root/frontend`. Editor com formulários estruturados, DOM nativo, prévia em tempo real, temas, impressão e visualização pública. Skill: [vanilla-dom-ui](skills/vanilla-dom-ui/SKILL.md). Arquivos sob `public/`. O modo de exemplo é identificado na interface e não substitui autenticação para persistência.

### Agente 3 — teste e validação

Sessão `/root/qa`, independente dos implementadores. Skill: [teste-validacao](skills/teste-validacao/SKILL.md). Testes dos handlers reais usando Node.js e SQLite local com adaptador D1, inspeção de autorização e validação oficial. Evidências, limitações e resultados em [docs/VALIDACAO.md](docs/VALIDACAO.md). Testes locais não comprovam login externo nem publicação online.

## Critério de conclusão

Somente considerar entrega final após URL HTTPS Cloudflare comprovada, D1 remoto migrado, OAuth real testado, fork público MIT e PR aberto. A publicação e entrega no AVA são registradas no README quando efetivamente concluídas. Nenhuma URL planejada deve ser apresentada como deploy realizado.

## Segunda revisão solicitada pelo estudante

Em nova execução foram criadas três sessões independentes: `/root/revisao_backend`, `/root/revisao_frontend` e `/root/qa_revisao` (dedicada a testes). Usaram respectivamente as mesmas skills serverless-d1-discord, vanilla-dom-ui e teste-validacao, preservadas em skills/. Corrigiram limites do corpo e URLs normalizadas, configuração OAuth, validação em seções recolhidas, inicialização assíncrona e impressão longa. A suíte cresceu de 14 para 24 testes. O coordenador publicou Pages com D1 remoto, criou o fork público dimybc/Avalia2026-2 e enviou o código para main. Após configurar as credenciais com autorização do usuário, verificou OAuth real, persistência, publicação/despublicação, logout e exportação PDF A4 no Chrome. O PR 132 foi marcado como pronto para avaliação. O envio no AVA depende da confirmação no portal institucional.
