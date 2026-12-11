# Engenharia de agentes e harness: E26-2B-D0A4-2FE4-5389-225F

Este documento descreve como o projeto #34, a Vitrine de Achados e Perdidos do Campus, foi construído por
um time de agentes de IA, em qual harness eles rodaram, que skill cada um seguiu e como o trabalho de
um foi conferido pelos outros.

## 1. Harness

- **Harness:** Claude Code (app desktop do Claude, aba Code, no Windows 11), com a ferramenta **Workflow**
  para orquestrar vários subagentes por um script determinístico em JavaScript. O script real que rodou
  está em [`agentes/orquestracao.workflow.js`](./agentes/orquestracao.workflow.js).
- **Modelos:**
  - Agente orquestrador: o modelo principal da sessão, o Claude Fable 5.2 e, a partir da revisão final, o
    Claude Opus 5.5.
  - Agentes especialistas: o Claude Sonnet, escolhido por custo. Os especialistas fazem trabalho bem
    delimitado e guiado por contrato e skill, e não precisam do modelo maior.
- **Ferramentas dos agentes:** leitura e escrita de arquivos restritas à pasta do projeto, terminal (Bash e
  PowerShell) para rodar `node --test` e `node validar-local.mjs`, e um navegador embutido para conferir a
  interface.
- **Regras impostas a todos os agentes:** trabalhar só dentro de `E26-2B-D0A4-2FE4-5389-225F/`, sem `git push`,
  sem instalar pacotes e sem segredos em arquivos. A fonte única da verdade é o
  [`docs/CONTRATO.md`](./docs/CONTRATO.md). Lacunas do contrato são relatadas, não inventadas.

## 2. Estratégia de coordenação

1. **Contrato primeiro.** O orquestrador escreveu o `docs/CONTRATO.md` (banco, regras de negócio, API, interface
   e testes) e uma skill por agente em `skills/`. Os agentes especialistas recebem o mesmo contrato e um layout
   fixo de arquivos, por isso podem trabalhar **em paralelo** sem se esperar.
2. **Construção em paralelo:** Arquiteto Serverless (`functions/`, `src/`, `migrations/`), Interface Vanilla
   (`public/`) e Teste e Validação (`tests/`, `dev/`). Cada um escreve em pastas diferentes, então não há
   conflito de arquivos.
3. **Laço de teste e correção:** o Agente de Teste roda a suíte e classifica cada falha (erro no código ou no
   teste). O Arquiteto corrige o código de produção sem mexer nos testes. O laço repete até zerar as falhas,
   com no máximo 3 rodadas. Na primeira rodada foram 155 de 191 testes passando, com 2 causas: o campo
   `mensagem` ausente nos erros e o `Content-Type` não exigido nas ações. Na segunda, 191 de 191.
4. **Revisão de segurança independente:** o Revisor lê o código como atacante e devolve achados com arquivo,
   linha e exploração. Os achados aceitos voltam para o Arquiteto e são cobertos por testes novos.
5. **Conferência final do orquestrador:** o orquestrador lê os relatórios, confere no navegador (servidor
   local), roda `node validar-local.mjs` e garante que o commit só tem caminhos dentro da pasta da chave.

```
           docs/CONTRATO.md + skills/
                     │
     ┌───────────────┼────────────────┐
     ▼               ▼                ▼
 Arquiteto      Interface       Teste e Validação
 Serverless     Vanilla         (escreve a suíte)
     └───────────────┼────────────────┘
                     ▼
     Teste e Validação roda ──► falhas? ──► Arquiteto corrige ──┐
                     ▲                                          │
                     └──────────────────────────────────────────┘
                     ▼ (0 falhas)
            Revisor de Segurança ──► correções + testes novos
                     ▼
          Orquestrador: navegador, validar-local, commit
```

## 3. Agentes

### Agente 1: Orquestrador (modelo principal da sessão)
- **Papel:** traduzir o enunciado no contrato, escrever as skills e o script de workflow, decidir o que
  aceitar dos relatórios, conferir a interface no navegador, documentar e preparar a entrega e o deploy.
- **Entregas:** `docs/CONTRATO.md`, `skills/*/SKILL.md`, `agentes/orquestracao.workflow.js`, este `AGENTS.md`
  e o `README.md`.

### Agente 2: Arquiteto Serverless (Claude Sonnet)
- **Skill:** [`skills/serverless-d1-discord/SKILL.md`](./skills/serverless-d1-discord/SKILL.md)
- **Papel:** esquema D1, login exclusivo pelo Discord OAuth2 e todas as regras de negócio nas Pages Functions.
- **Entregas:**
  - `migrations/0001_init.sql`, com CHECKs, chaves estrangeiras e um índice único parcial para uma só
    reivindicação ativa por usuário e item.
  - `src/lib/` (http, sessão, discord, validação, itens, reivindicações).
  - As rotas em `functions/api/`.
- **Decisões de segurança:**
  - `state` do OAuth ligado ao navegador por cookie.
  - Sessão com token aleatório de 256 bits, com só o hash SHA-256 guardado no banco.
  - Checagem de `Origin` contra CSRF.
  - Transições de estado com condição no `WHERE`, `DB.batch` e conferência de `meta.changes`, contra corridas.
  - Limites diários anti-abuso dentro do próprio `INSERT`.

### Agente 3: Interface Vanilla (Claude Sonnet)
- **Skill:** [`skills/vanilla-dom-ui/SKILL.md`](./skills/vanilla-dom-ui/SKILL.md)
- **Papel:** interface responsiva em HTML5, CSS3 e JavaScript puro (módulos ES), sem frameworks e sem
  dependências.
- **Entregas:**
  - `public/index.html`, `public/styles.css`, `public/_headers` (CSP sem `unsafe-inline`) e `public/js/`.
  - Os filtros cruzados ficam em `public/js/filtros.js`, um módulo puro testável no Node.
  - O DOM é montado só com `createElement`, `textContent` e `replaceChildren`.

### Agente 4: Teste e Validação (Claude Sonnet)
- **Skill:** [`skills/teste-validacao/SKILL.md`](./skills/teste-validacao/SKILL.md)
- **Papel:** agente dedicado a teste e validação. Escreve e roda a suíte automatizada, tenta burlar as
  regras do servidor e confere a entrega. Não altera código de produção: só relata.
- **Entregas:**
  - Uma suíte sem dependências em `tests/` (`node:test` e `node:sqlite`). Inclui um adaptador que imita o D1
    sobre SQLite em memória com as migrações reais e um Discord falso para o OAuth.
  - Cobertura de regras de negócio, anti-manipulação (401, 403, 404, 409, 413, 415, 429), privacidade dos
    contatos, checagens estáticas da interface e dos filtros.
  - `dev/servidor-local.mjs`, que roda o projeto no navegador com SQLite local e um login de desenvolvimento
    que só existe nesse servidor.
  - A execução de `node validar-local.mjs`.

### Agente 5: Revisor de Segurança (Claude Sonnet)
- **Skill:** [`skills/revisao-seguranca/SKILL.md`](./skills/revisao-seguranca/SKILL.md)
- **Papel:** revisão adversarial somente leitura: sessão, OAuth2, CSRF, autorização por papel, corridas, SQL,
  XSS, privacidade e abuso.
- **Achados que mudaram o projeto:**
  - O username do Discord aparecia na listagem pública quando a pessoa não tinha nome de exibição.
  - O contato do autor era entregue antes do aceite, o que permitia raspar contatos.
  - Caracteres invisíveis passavam na validação.
  - Servidor de desenvolvimento:
    - escutava em todas as interfaces de rede;
    - deixava um caminho com `..` sair da pasta das rotas.
  - Faltava `nosniff` nas respostas da API.

  Todos foram corrigidos e ganharam testes.

## 4. Como reproduzir a validação

```powershell
cd E26-2B-D0A4-2FE4-5389-225F
node --test tests/            # suíte completa (Node 22.5+; sem npm install)
node dev/servidor-local.mjs   # http://127.0.0.1:8788 com login de desenvolvimento
cd ..
node validar-local.mjs E26-2B-D0A4-2FE4-5389-225F
```
