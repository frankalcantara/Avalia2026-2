# Relatório independente de QA — Projeto 30

- **Data:** 10/12/2026
- **Chave:** `E26-2A-5AC5-425F-D241-A521`
- **Harness:** GitHub Copilot no VS Code
- **Agente:** QA — `skills/teste-validacao/SKILL.md`
- **Escopo:** somente arquivos dentro da pasta da recuperação; sem downloads remotos, deploy, commit ou push.

## Resultado executivo

Não foram encontrados defeitos de implementação local que exigissem correção de código. Foram identificados bloqueios de ambiente externos ao repositório: o `database_id` do D1 continua sendo placeholder e não há credenciais/configuração real de Discord ou Cloudflare disponíveis nesta sessão.

Correções documentais realizadas:

- o `README.md` passou a declarar explicitamente a licença MIT e o modo de reproduzir a auditoria local;
- o `AGENTS.md` passou a registrar esta auditoria independente e o relatório produzido pelo agente QA;
- foi criado `tests/auditoria-local.mjs` para repetir os testes determinísticos em SQLite.

## Testes executados

### Passou — sintaxe JavaScript

- Verificação executada localmente com `node --check` para todos os arquivos `*.js`/`*.mjs` encontrados no projeto.
- Resultado: **todos os arquivos verificados passaram**.
- `public/app.js` também foi verificado separadamente e passou.

### Passou — migrações e integridade SQLite

A execução local anterior, em banco SQLite em memória com `PRAGMA foreign_keys = ON`, aplicou:

- `migrations/0001_init.sql`;
- `migrations/0002_jukebox.sql`.

Resultados observados:

- tabelas esperadas presentes: `discord_users`, `project_records`, `rooms`, `tracks` e `votes`;
- inserção de votos repetidos com `ON CONFLICT` manteve uma única linha e mudou `1` para `-1`;
- foram rejeitadas referências externas inexistentes, provider inválido, voto `0` e título vazio;
- a configuração de binding foi encontrada como `DB` com nome de banco definido;
- o `database_id` foi confirmado como placeholder `00000000-0000-0000-0000-000000000000` e não como banco real configurado.

### Passou — auditorias estáticas documentadas

- chave `E26-2A-5AC5-425F-D241-A521` presente no rodapé em `public/index.html`;
- chave também definida em `public/app.js`;
- chave presente no topo do `README.md`;
- licença iniciada por `MIT License` no arquivo `LICENSE`;
- responsividade possui regras em `@media (max-width: 720px)` e `@media (max-width: 430px)`;
- não há `text-shadow` nem `filter: drop-shadow(...)` nos estilos;
- interface usa HTML, CSS e JavaScript vanilla, sem framework de UI;
- todas as consultas SQL dos endpoints usam valores vinculados com `.bind(...)` e não concatenação.

## Revisão por requisito

| Área | Resultado | Evidência / limitação |
|---|---|---|
| Integração Frontend/Backend | Revisão estática aprovada | Endpoints, métodos, JSON e navegação correspondem aos contratos existentes. Não houve servidor Pages/D1 real nesta sessão. |
| Autenticação e acesso | Implementação aprovada em revisão estática | Discord OAuth usa `state`, cookie HMAC assinado, `HttpOnly`, `SameSite=Lax` e `Secure` em HTTPS. Operações autenticadas exigem sessão e origem. Fluxo real não pôde ser chamado sem credenciais Discord. |
| Criação/listagem de salas | Validação aprovada | Nome 1–80, descrição até 500, autoria da sessão, limite 1–100 e ordenação de listagem verificadas no código. |
| Links musicais | Validação aprovada | HTTPS obrigatório, credenciais/porta explícita rejeitadas, hosts YouTube/Spotify/SoundCloud permitidos e título/gênero limitados. |
| Votos positivo/negativo/duplicado | Aprovação local | Só aceita `1`/`-1`; chave primária composta e UPSERT impedem duplicação e permitem atualização do voto. |
| Ranking | Aprovação local | `score = soma dos valores`, ordenação decrescente por saldo e desempate pelo código existente por data crescente e ID crescente. |
| Segurança e integridade D1 | Aprovação local parcial | Constraints, FK, índices e SQL parametrizado passaram na revisão. Ambiente real não substitui testes do Cloudflare. |
| Responsividade | Aprovação estática | Breakpoints desktop, tablet e mobile presentes. Não houve captura visual em navegador/dispositivo nesta sessão. |
| Chave de auditoria | Aprovado | Presente no `README.md`, rodapé e código estático. |
| Licença MIT | Aprovado | `LICENSE` completo contém texto MIT. README passou a indicar explicitamente a licença. |
| Três agentes documentados | Aprovado | `AGENTS.md` documenta Backend, Frontend e QA, harness e skills. |

## Não executados

- `node validar-local.mjs E26-2A-5AC5-425F-D241-A521`: o arquivo não existe na subpasta nem foi encontrado na raiz permitida.
- Integração real com Discord: não havia credenciais nem autorização para acessar serviços externos.
- Integração real com Cloudflare Pages/D1: o `database_id` é placeholder e não foi feito deploy.
- Navegação visual automatizada em navegador real.
- Commit, push e deploy, conforme os limites definidos.

## Conclusão

**A auditoria determinística local foi concluída com aprovação nos itens executados.** OAuth, D1 remoto e publicação não podem ser declarados aprovados sem credenciais, binding real e testes no ambiente Cloudflare.