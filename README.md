# Avalia2026-2 — Repositório Oficial de Entrega e Avaliação Automática de Projetos (Avaliação e Exame)

Bem-vindo ao repositório oficial de entrega dos projetos de **2026** do **Prof. Frank de Alcantara** ([`https://frankalcantara.com/projetos2026`](https://frankalcantara.com/projetos2026)).

> **📢 AVISO IMPORTANTE — EXAME / RECUPERAÇÃO 2026**
>
> **Este repositório (`frankalcantara/Avalia2026-2`) é o repositório oficial que será utilizado para a realização e entrega do Exame / Recuperação.**
>
> - Os trabalhos enviados na fase de avaliação anterior (`P26-...`) foram removidos temporariamente da branch `main` para que, ao fazer o **Fork** deste repositório, você receba apenas as pastas e arquivos necessários para a realização do Exame.
> - **Sorteio do Exame:** [`https://frankalcantara.com/projetos2026/exame`](https://frankalcantara.com/projetos2026/exame) (turmas **2A, 2B, 2C e 3A**), gerando uma nova Chave Única no formato `E26-<TURMA>-XXXX-XXXX-XXXX-XXXX` com um tema diferente daquele sorteado na avaliação comum.
> - **Prazo limite do Exame:** **10/12/2026 às 23:59 (horário de Brasília)** · **Nota de 0,0 a 10,0**.
> - **Atenção:** leia atentamente os [**Critérios Eliminatórios (o que anula a entrega e zera a nota)**](#-critérios-eliminatórios--o-que-anula-a-entrega-e-zera-a-nota) antes de abrir o seu Pull Request.

Cada estudante desenvolve seu trabalho dentro de uma **subpasta exclusiva nomeada exatamente com a sua Chave Única** (`E26-...` no Exame), utiliza essa mesma subpasta no seu próprio **Fork** para alimentar o deploy online na **Cloudflare (Pages + D1)** com autenticação **Discord OAuth2**, e realiza a entrega abrindo um **Pull Request** para este repositório.

---

## 🖥️ Como Executar nos Computadores da Instituição (Node.js em Modo Usuário via Scoop)

Os computadores dos laboratórios da instituição utilizam o **Node.js instalado em modo usuário através do Scoop** (`C:\Users\<usuario>\scoop\apps\nodejs\current`). Todos os scripts deste repositório (`iniciar.mjs` e `validar-local.mjs`) foram construídos com **zero dependências externas** (100% módulos nativos do Node.js) para funcionar imediatamente sem exigir permissões de Administrador ou compiladores C++.

### Verificação Rápida no Terminal do Laboratório

1. Abra o **PowerShell** ou **Prompt de Comando (CMD)** e verifique se o Node.js e o Git do Scoop estão ativos:
   ```powershell
   node -v
   git --version
   ```
2. **Caso o comando `node` não seja reconhecido** em uma janela nova do PowerShell, recarregue os *shims* do Scoop no seu perfil de usuário:
   ```powershell
   $env:PATH = "$env:USERPROFILE\scoop\shims;$env:PATH"
   ```
3. **Atenção à Política de Execução (`ExecutionPolicy`) do PowerShell:**
   - Para rodar nossos scripts, use sempre **`node iniciar.mjs ...`** e **`node validar-local.mjs ...`** (o executável `node.exe` nunca é bloqueado pelo PowerShell).
   - Quando precisar rodar o `wrangler` ou `npm` no PowerShell da instituição, adicione `.cmd` ao comando (**`npx.cmd wrangler ...`** ou **`npm.cmd ...`**) para evitar o bloqueio de scripts `.ps1` do Windows.

---

## 🧪 Etapa 1 (Obrigatória para Todos): Projeto 0 — Teste de Ambiente e Entrega (Sem Sorteio e Sem Nota)

Antes de entregar o seu projeto oficial, **todos os estudantes fazem um mesmo Projeto Extra de Teste (Projeto 0)**, **sem sorteio e sem valer nota**, exclusivamente para testar:
- O funcionamento do Node.js via Scoop na máquina da instituição;
- A criação automática da subpasta e dos 3 agentes + skills;
- A publicação da subpasta no Cloudflare Pages + D1 com Discord OAuth2;
- A validação local da entrega. **Atenção:** o Pull Request de teste **não é aceito** — ele é rejeitado e fechado automaticamente.

### Passo a Passo do Projeto de Teste (`T26-...`)

1. Acesse o **Modo de Teste** em [`https://frankalcantara.com/projetos2026/teste`](https://frankalcantara.com/projetos2026/teste) (nesta URL todos os sorteios oficiais estão protegidos e bloqueados), faça login com sua conta Google, registre seu Nome Completo, Turma e RA e clique no link de confirmação enviado para seu e-mail.
2. Na tela do sistema (e no e-mail de confirmação), copie a sua **Chave de Teste (Sem Nota)** no formato `T26-<TURMA>-XXXX-XXXX-XXXX-XXXX`.
3. Clique no botão **Fork** no topo direito deste repositório (`frankalcantara/Avalia2026-2`) para criar uma cópia na sua conta do GitHub (mantenha seu fork **Público**).
4. Clone o seu fork na máquina do laboratório:
   ```powershell
   git clone https://github.com/SEU-USUARIO/Avalia2026-2.git
   cd Avalia2026-2
   ```
5. Execute o gerador automático passando a sua **Chave de Teste (`T26-...`)**:
   ```powershell
   node iniciar.mjs T26-2A-XXXX-XXXX-XXXX-XXXX
   ```
   O script verificará seu ambiente Scoop/Node.js, validará sua chave na API oficial e criará a pasta `T26-2A-XXXX-XXXX-XXXX-XXXX/` contendo o **Painel de Diagnóstico Cloudflare + D1 + Discord** completo e pronto para publicação!
6. Faça commit e push da sua pasta de teste para o seu fork:
   ```powershell
   git add T26-2A-XXXX-XXXX-XXXX-XXXX
   git commit -m "Teste de entrega T26-2A-XXXX-XXXX-XXXX-XXXX"
   git push origin main
   ```
7. Conecte o seu fork ao **Cloudflare Pages**:
   - Em **Workers & Pages → Create → Pages → Connect to Git**, escolha seu repositório `Avalia2026-2`.
   - Em **Root directory (Diretório raiz)**, informe o nome exato da subpasta: `T26-2A-XXXX-XXXX-XXXX-XXXX`.
   - Em **Build command**, deixe em branco *(HTML/CSS/JS puro)*.
   - Em **Build output directory**, informe: `public`.
8. **Vincule o Cloudflare D1 ao seu Pages (Obrigatório para persistência serverless):**
   - No terminal (dentro da subpasta `T26-...`), crie o banco D1 e aplique as migrações:
     ```powershell
     cd T26-2A-XXXX-XXXX-XXXX-XXXX
     npx.cmd wrangler d1 create db-t26-2a-xxxx-xxxx-xxxx-xxxx
     # Cole o database_id gerado no arquivo wrangler.jsonc e execute:
     npx.cmd wrangler d1 migrations apply DB --remote
     ```
   - No painel da Cloudflare: acesse seu projeto Pages → **Settings** → **Functions** → **D1 database bindings**.
   - Adicione o binding: **Variable name:** `DB` | **D1 database:** selecione o banco que você criou.
9. **Configure o Discord OAuth2 (Obrigatório para autenticação de usuários):**
   - Acesse o [Discord Developer Portal](https://discord.com/developers/applications) e crie uma nova Application.
   - Na aba **OAuth2**:
     - Copie o **Client ID** e gere o **Client Secret**.
     - Em **Redirects**, adicione a URL exata do seu projeto na Cloudflare:
       `https://<seu-projeto>.pages.dev/api/auth/discord/callback`
   - No painel do seu projeto no Cloudflare Pages:
     - Acesse **Settings** → **Environment variables**.
     - Adicione as variáveis `DISCORD_CLIENT_ID` e `DISCORD_CLIENT_SECRET`.
10. Copie a URL gerada pela Cloudflare (`https://...pages.dev`), cole no campo `URL_CLOUDFLARE` dentro de `T26-.../README.md`, valide localmente e atualize seu branch:
   ```powershell
   node validar-local.mjs T26-2A-XXXX-XXXX-XXXX-XXXX
   git add T26-2A-XXXX-XXXX-XXXX-XXXX
   git commit -m "Atualiza URL Cloudflare do projeto de teste"
   git push origin main
   ```
11. **Não abra Pull Request com a chave de teste.** O Projeto 0 é apenas um treino local e de deploy. Qualquer Pull Request contendo uma pasta `T26-.../` será **rejeitado e fechado automaticamente**, sem merge e sem avaliação.

---

## 🔒 Política de Merges

- **Nenhum Pull Request é mesclado automaticamente.**
- Os merges do Exame / Recuperação (`E26-...`) na branch `main` só poderão ocorrer **a partir de 11/12/2026 às 08:00 (horário de Brasília)**, exclusivamente por comando manual do professor.
- **Prazo da Avaliação Comum (`P26-...`):** 20/11/2026 às 23:59 (horário de Brasília).
- **Prazo do Exame / Recuperação (`E26-...`):** 10/12/2026 às 23:59 (horário de Brasília) · **Nota de 0 a 10**.
- Pull Requests válidos (`P26-...` ou `E26-...`) permanecem **abertos** e podem receber novos commits até o encerramento do respectivo prazo.
- Pull Requests de teste (`T26-...`) são **rejeitados e fechados automaticamente**, sem merge, em qualquer data.

## 🔄 Etapa 2B: Exame / Recuperação (Nota de 0 a 10 — Chave `E26-...`)

Para estudantes em recuperação, o sorteio deve ser realizado em [`https://frankalcantara.com/projetos2026/exame`](https://frankalcantara.com/projetos2026/exame) escolhendo sua turma (**2A, 2B, 2C ou 3A**). O sistema gera uma nova chave única no formato `E26-<TURMA>-XXXX-XXXX-XXXX-XXXX` e garante que o tema sorteado não repita o projeto da avaliação comum.

- **Prazo limite de entrega:** **10/12/2026 às 23:59 (horário de Brasília)**.
- **Escala da nota:** **0,0 a 10,0** (calculada a partir da mesma rubrica de 100 pontos abaixo).
- **Fluxo idêntico ao oficial:** execute `node iniciar.mjs E26-...`, desenvolva exclusivamente na pasta `E26-.../`, valide com `node validar-local.mjs E26-...` e abra o Pull Request para este repositório.

## 🏆 Etapa 2: Entrega do Projeto Oficial Sorteado (Valendo 100 Pontos — Chave `P26-...`)

Após confirmar o recebimento do e-mail de sorteio em [`https://frankalcantara.com/projetos2026`](https://frankalcantara.com/projetos2026), você terá acesso ao seu **Projeto Oficial Sorteado (`#1` a `#45`)** e à sua **Chave Única Oficial (`P26-<TURMA>-XXXX-XXXX-XXXX-XXXX`)**.

1. Na raiz do seu fork, gere a estrutura oficial para a sua chave `P26-...`:
   ```powershell
   node iniciar.mjs P26-2A-XXXX-XXXX-XXXX-XXXX
   ```
2. Desenvolva todo o código do seu projeto sorteado **exclusivamente dentro da pasta `P26-2A-XXXX-XXXX-XXXX-XXXX/`**:
   - `public/` — Frontend em HTML5, CSS3 e JavaScript puro (Vanilla JS), exibindo a chave `P26-...` no rodapé (`<footer>`).
   - `functions/` — Rotas serverless nas Cloudflare Pages Functions com autenticação **Discord OAuth2** (`/api/auth/discord` e `/api/auth/discord/callback`) e validações de negócio no servidor.
   - `migrations/` — Esquema SQLite relacional para o banco **Cloudflare D1**.
   - `AGENTS.md` — Documentação detalhada dos **mínimo 3 agentes diferentes** utilizados no desenvolvimento (sendo obrigatoriamente **1 agente de teste e validação**) e em qual **harness** operaram.
   - `skills/` — Diretório contendo os arquivos `SKILL.md` que os seus agentes utilizaram.
   - `LICENSE` — Licença MIT.
   - `README.md` — Documentação contendo sua Chave Única (`P26-...`) e a `URL_CLOUDFLARE` pública do projeto funcionando.
3. Antes de abrir o Pull Request final, execute a bateria de validação local:
   ```powershell
   node validar-local.mjs P26-2A-XXXX-XXXX-XXXX-XXXX
   ```
4. Faça o commit/push apenas da sua pasta `P26-.../`, abra o **Pull Request** para `frankalcantara/Avalia2026-2` e poste as URLs do projeto online e do seu repositório GitHub no **AVA da instituição**. O Pull Request será avaliado e mantido **aberto** — o merge é manual e ocorrerá somente a partir de 20/11/2026.

---

## 📊 Rubrica Oficial de Avaliação (100 Pontos)

> No **Exame / Recuperação (`E26-...`)**, os 100 pontos da rubrica são convertidos proporcionalmente para a escala de **0,0 a 10,0**.

| Critério e Requisitos Obrigatórios | Pontuação |
| :--- | :---: |
| **1. Deploy Online no Cloudflare e Funcionamento Pleno (Pré-requisito eliminatório):** Projeto online na Cloudflare (`Pages`/`Workers`) e funcionando integralmente. | **25 pts** |
| **2. Arquitetura Serverless (Cloudflare Functions + D1) e Discord OAuth2:** Login exclusivo via Discord OAuth2, persistência no Cloudflare D1 e validações no servidor. | **25 pts** |
| **3. Interface Web em HTML5, CSS3 e JavaScript Puro (Vanilla JS):** Manipulação direta do DOM sem frameworks de UI proibidos. | **15 pts** |
| **4. Engenharia de Agentes (Mín. 3 Agentes + 1 de Teste/Validação + Harness + Skills):** Documento `AGENTS.md` explicando os agentes criados e o harness, mais os arquivos em `skills/`. | **25 pts** |
| **5. Repositório Público, Licença MIT e Auditoria:** Repositório público com código completo, licença MIT, Chave Única no `README.md` e no rodapé da interface, e entrega das URLs no AVA. | **10 pts** |
| **Total** | **100 pts** |

### ⛔ Critérios Eliminatórios — O que Anula a Entrega e Zera a Nota

O descumprimento de **qualquer um** dos pontos abaixo **anula automaticamente a entrega do projeto e faz com que a nota do aluno seja zerada**:

1. **Alterar, criar ou excluir arquivos fora da sua subpasta (`E26-.../` ou `P26-.../`) — Violação de Isolamento:**
   - O seu Pull Request deve conter **exclusivamente** arquivos dentro da pasta nomeada exatamente com a sua Chave Única.
   - Qualquer alteração em arquivos da raiz do repositório (`README.md`, `LICENSE`, `.gitignore`, `iniciar.mjs`, `validar-local.mjs`), em `.github/`, ou em pastas fora da sua chave **anula a entrega imediatamente** (PR fechado sem avaliação e nota zerada — registrado no banco como `-2`: *"violou regras de envio: alterou arquivos fora da pasta"*).
2. **Entrega ou atualização após o prazo limite:**
   - Qualquer Pull Request aberto **ou que receba commits após o prazo limite** (**10/12/2026 às 23:59, horário de Brasília**, para o Exame) é desconsiderado e fechado automaticamente, **anulando a entrega e zerando a nota** (registrado no banco como `-1`: *"Não foi considerado por ter sido enviado depois do prazo limite"*).
3. **Não abrir o Pull Request neste repositório dentro do prazo:**
   - Apenas fazer commits no seu próprio fork **não conta como entrega**. É obrigatório abrir o Pull Request contra `frankalcantara/Avalia2026-2` antes do encerramento do prazo; caso contrário, a entrega é considerada não realizada (**nota 0,0**).
4. **Projeto fora do ar ou sem deploy funcional na Cloudflare:**
   - Para receber nota, a aplicação **deve estar publicada online na Cloudflare (`Pages`/`Workers`) e funcionando**. Projetos offline, com URL ausente/inválida ou sem funcionamento real não cumprem o pré-requisito eliminatório da avaliação.
5. **Chave Única inválida, ausente, não confirmada, de teste ou de outro aluno:**
   - Pull Requests com pasta fora do formato exato da Chave Única (`E26-<TURMA>-XXXX-XXXX-XXXX-XXXX` no Exame), chave de teste (`T26-...`), chave de turma inexistente (`2D`/`3B`), chave pertencente a outro estudante ou sorteio sem confirmação de e-mail são rejeitados e **anulam a entrega (nota zerada)**.
6. **Entrega do projeto antigo da avaliação comum no lugar do projeto sorteado para o Exame:**
   - No Exame, deve ser desenvolvido exclusivamente o **novo tema sorteado** em [`/projetos2026/exame`](https://frankalcantara.com/projetos2026/exame) sob a nova chave `E26-...`. Reaproveitar o projeto da avaliação anterior ou enviar com chave `P26-...` no Exame anula a entrega.
7. **Repositório/fork privado ou sem código-fonte completo auditável:**
   - O fork e o código-fonte completo do projeto devem estar **públicos** no GitHub sob licença MIT para validação automática e auditoria. Repositórios inacessíveis/privados impedem a avaliação e zeram a nota.
8. **Plágio ou fraude na autoria/auditoria:**
   - Cópia de projeto de terceiros, falsificação de chave no rodapé/README ou manipulação das verificações anula integralmente a entrega (**nota zerada**).

> **Lembrete sobre múltiplos envios:** você pode corrigir e atualizar sua entrega quantas vezes quiser **até o prazo limite** (seja enviando novos commits no mesmo Pull Request ou abrindo um novo Pull Request válido). Ao encerrar o prazo, **apenas o último Pull Request válido dentro do prazo é considerado** — os envios anteriores são fechados automaticamente como duplicados.
