# Revisão independente — checklist de validação

Este checklist combina inspeção estática com a inspeção estrutural local exportada do validador. A chamada foi feita com `checkLiveUrl: false`; ela não verifica comportamento remoto.

## Chave, fork e isolamento

- [x] A chave oficial foi recebida e consta na pasta de saída, README, rodapé e nome planejado da base D1.
- [x] O fork foi clonado localmente. `git status` mostra somente a pasta `E26-.../` como não rastreada; nenhum arquivo da raiz foi alterado.
- [ ] Resolver incompatibilidade oficial: o README do repositório descreve `E26-...`, mas `KEY_REGEX` em `iniciar.mjs` e `validar-local.mjs` aceita só `P26`/`T26`. A CLI oficial rejeita `E26`; não afirmar que passou e não editar os scripts da raiz. Pedir instruções/arquivos atualizados ao professor.
- [ ] Fazer commit/push somente da pasta da chave depois da orientação sobre a CLI. Ainda não houve envio.

## Estrutura local

- [x] `inspecionarSubpasta()` exportada do validador oficial foi executada contra a pasta da chave com `checkLiveUrl: false`.
- [x] Os indicadores locais para MIT, README/chave, rodapé/chave, três agentes incluindo o revisor, três skills, frontend Vanilla sem frameworks proibidos e presença de Functions/D1/Discord retornaram aprovados.
- [ ] A aprovação da CLI completa `node validar-local.mjs E26-...` está bloqueada: seu `KEY_REGEX` rejeita E26. A chamada direta da função exportada não substitui essa CLI.
- [x] `README.md`, `LICENSE`, `AGENTS.md` e as três skills estão presentes na pasta da chave.

## Código e requisitos funcionais — inspeção estática

- [x] Frontend em HTML5, CSS3 e JavaScript puro; não encontrei framework proibido.
- [x] Catálogo vem da API/D1; preço e duração são calculados no servidor para reservar.
- [x] Disponibilidade e reserva validam serviço, janela de datas, dias abertos, expediente e conflitos por duração.
- [x] A inserção é condicional e impede sobreposição no nível da instrução SQL; efeito sob concorrência real ainda depende de confirmar com D1.
- [x] Histórico e cancelamento verificam usuário autenticado e propriedade da reserva.
- [x] Login do site somente pelo Discord, conforme a rubrica oficial. O PDF menciona Google; o usuário escolheu seguir Discord-only, e Google continua necessário no portal do exame para a chave.
- [x] Sessão HMAC e cookie `HttpOnly`, `Secure`, `SameSite=Lax`; OAuth Discord usa `state` assinado e PKCE S256.

## Cloudflare e validação remota pendentes

- [ ] Criar o banco D1 real e substituir o `database_id` zerado; aplicar migração e conferir binding `DB`.
- [ ] Configurar `SESSION_SECRET`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` e Redirect URI real.
- [ ] Publicar na Cloudflare e preencher `URL_CLOUDFLARE`.
- [ ] Não há `cloudflareUrl` no README nem deployment: no retorno de `inspecionarSubpasta(checkLiveUrl: false)`, `cloudflareUrl` veio vazio e `cloudflareOnline` falso.
- [ ] Verificar login Discord, D1, reservas, conflitos simultâneos, histórico e cancelamento em ambiente remoto. Nenhuma verificação de D1/OAuth/deploy foi feita.

## Estado atual

Os indicadores estruturais locais passaram na função exportada do validador. Isso não equivale a aprovação da CLI oficial e não valida a produção. Para avançar, resolver a aceitação da chave E26 e configurar fork/D1/OAuth/URL Cloudflare.

