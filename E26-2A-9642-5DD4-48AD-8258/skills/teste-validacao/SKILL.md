---
name: teste-validacao
description: Checklist de revisão independente para o sistema de agendamento em Cloudflare Pages, com foco na rubrica, sessões, conflitos de horário, acessibilidade e prontidão do deploy.
---

# Skill: Teste e validação do sistema de agendamento

## Objetivo

Revisar de forma independente a cobertura do enunciado e os riscos de autenticação, autorização, persistência, conflito de horários, acessibilidade e publicação. Registrar o que foi inspecionado e separar evidência estática de testes realmente executados.

## Regras para a revisão

1. Não inventar a chave oficial `E26-...`, a URL do fork, a URL do deploy, credenciais, testes ou resultados.
2. Não expor nem copiar Client Secret, tokens OAuth, segredo de sessão ou dados pessoais para relatórios.
3. Examinar primeiro o código e a migração SQL; não tratar presença de nomes de arquivos ou palavras-chave como prova de comportamento correto.
4. Para cada item, registrar um estado: **Conferido no código**, **Pendente de execução/publicação**, **Falha observada** ou **Não aplicável**, acompanhado de caminho/trecho relevante.
5. Não declarar que um teste passou se ele não foi executado. Uma revisão estática não substitui o validador oficial, uma execução local ou a verificação no deploy publicado.
6. O validador oficial é uma checagem estrutural; ele não prova que OAuth, D1, concorrência ou a experiência de ponta a ponta estejam funcionando.

## 1. Cobertura da rubrica e integridade da entrega

- Conferir HTML semântico, CSS e JavaScript puro; procurar dependências ou CDNs de frameworks proibidos.
- Confirmar preço e duração no catálogo; para esta atividade, conferir que a chave fornecida coincide no nome da pasta de saída, README, rodapé e nome planejado da base D1. Não repetir a chave em relatórios se não for necessário.
- Conferir `LICENSE` MIT, README com a chave e URL real, `AGENTS.md` e as skills vinculadas.
- Confirmar que os agentes e suas entregas em `AGENTS.md` correspondem a trabalho que realmente ocorreu, incluindo um revisor/testador.
- Confirmar que o projeto está dentro da subpasta cujo nome é exatamente a chave do estudante e que o diff de entrega não altera arquivos fora dela.
- Registrar que a chave está na pasta do fork e conferir que README, rodapé e nome planejado da base D1 correspondem. Para esta execução, a pasta completa E26 foi publicada na branch `main` do fork público; nenhum arquivo fora dela foi alterado.
- Verificar o formato de chave aceito pelo gerador e validador oficiais. O README descreve `E26-...`, mas os `KEY_REGEX` em `iniciar.mjs` e `validar-local.mjs` aceitam só `P26`/`T26`; registrar que a CLI rejeita `E26`, não contornar nem editar os arquivos da raiz e solicitar orientação oficial.

## 2. Autenticação, sessão e autorização

- Seguir somente o fluxo Discord do site até o callback: `state` deve ser aleatório, vinculado ao navegador e validado uma única vez; o callback não deve aceitar estado ausente ou diferente. O Google é usado no portal do exame, não na autenticação do site.
- Conferir configuração do Discord: Client ID/Secret e callback URL exatos; o escopo deve ser mínimo. Não documentar variáveis Google para o login do site.
- Verificar que o backend troca o `code` com o provedor e valida a resposta antes de criar identidade/sessão.
- Conferir atributos do cookie de produção (`HttpOnly`, `Secure`, `SameSite`, `Path`, expiração) e assinatura/expiração da sessão no servidor.
- Conferir que endpoints privados derivam a identidade da sessão validada, não de um `user_id` do corpo ou query string.
- Revisar autorização por objeto: histórico e cancelamento devem filtrar pelo usuário autenticado no servidor.
- Verificar tratamento de falhas, expiração e logout; não retornar token, segredo, query SQL ou stack trace ao cliente.
- Observar defesa contra CSRF/origem nas rotas mutáveis que usam cookie e validação de conteúdo/tamanho nos payloads.
- O usuário decidiu seguir a rubrica oficial com Discord-only no site. O PDF menciona Google para o login do site; registrar a divergência e esclarecer que o Google continua sendo usado no portal do exame para obter/confirmar a chave.

## 3. Reservas e conflitos de horário

- Confirmar que a disponibilidade e a reserva são calculadas no backend com o serviço, duração, expediente, profissional/cadeira e fuso corretos.
- Verificar rejeição de data passada, serviço inexistente, horário fora da grade, reserva sem sessão e dados inválidos.
- Procurar uma proteção contra concorrência real na camada D1: transação, restrição adequada ou estratégia atômica que impeça reservas simultâneas sobre intervalos sobrepostos. Uma checagem `SELECT` seguida de `INSERT` sem proteção não é suficiente.
- Conferir que preço e duração vêm do catálogo confiável do servidor, e que valores enviados pelo navegador não podem alterar o preço ou encurtar o intervalo reservado.
- Verificar que cancelamento atualiza apenas uma reserva ativa pertencente ao usuário; revisar a política de cancelamento e os estados usados.
- Examinar SQL parametrizado, índices e relações da migração, incluindo integridade de usuário/serviço/agenda.
- Conferir conversão e exibição de horário no fuso documentado, especialmente mudanças de data entre UTC e horário local.

## 4. Interface e acessibilidade

- Verificar navegação completa por teclado, ordem de foco, foco visível e operação de modais/menus sem mouse.
- Conferir rótulos associados aos campos, botões com nomes claros, controles nativos apropriados e mensagens de erro ligadas ao campo/estado correspondente.
- Revisar contraste, zoom e layout em viewport estreito; conteúdo não deve depender apenas de cor ou hover.
- Verificar anúncios de carregamento, sucesso, indisponibilidade e erro para tecnologias assistivas, sem mensagens que desapareçam antes da leitura.
- Confirmar que cancelar reserva requer uma ação compreensível e que não há submissões duplicadas acidentais.

## 5. Cloudflare e prontidão de publicação

- Conferir `wrangler.jsonc` para entrada `public`, compatibilidade das Functions e binding D1 `DB`.
- Ler a migração SQL e confirmar que há instruções de aplicação no README.
- Conferir a presença/documentação dos nomes de variáveis requeridos e garantir que valores secretos não estejam versionados.
- Verificar se o callback registrado no Discord coincide com o domínio publicado e caminho `/api/auth/discord/callback`.
- Confirmar se a URL real responde e se as rotas críticas foram exercitadas no deploy; se não houver acesso ou deploy, marcar como pendente, não como aprovado.
- Registrar a necessidade de rodar o validador oficial com a chave real na raiz do fork: `node validar-local.mjs E26-...`.
- O item de deploy só pode ser fechado após verificar o endereço de produção e o fluxo real com configuração e D1 remotos.

## Formato do relatório de revisão

Organizar o resultado em:

1. **Bloqueadores**: qualquer requisito que impeça submissão válida ou exponha dados/permita reserva inválida.
2. **Achados estáticos**: problemas comprovados no código, com arquivo e breve explicação.
3. **Itens pendentes de execução**: deploy, validador oficial, login real, D1 remoto e concorrência se ainda não exercitados.
4. **Conferências sem achados**: somente itens que foram de fato inspecionados.
5. **Estado da entrega**: rascunho, pronto para configurar, ou pronto após validação online; não marcar “pronto para entrega” sem chave, fork e URL publicada.







## Registro da inspeção estrutural local desta execução

- A função exportada `inspecionarSubpasta()` foi chamada contra a pasta E26 com `checkLiveUrl: false`.
- Indicadores locais reportados como aprovados: MIT; README e footer com a chave; três agentes com agente de revisão; três skills; frontend Vanilla sem frameworks proibidos; presença de Pages Functions, D1 e Discord.
- Essa chamada direta não equivale à CLI oficial: `validar-local.mjs` ainda rejeita a chave E26 no `KEY_REGEX`. Não registrar a CLI como aprovada.
- Como `checkLiveUrl` estava desativado e não há URL publicada, o retorno tinha `cloudflareUrl` vazio e `cloudflareOnline: false`.
- A migração foi aplicada no Console D1 e houve retorno de sucesso. Não houve consulta independente das tabelas nem testes de endpoints; OAuth e deploy continuam pendentes.
