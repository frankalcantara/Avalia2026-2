# Auditoria do rascunho — revisão estática e estrutural local

## Escopo

Revisei interface, Pages Functions, sessão, OAuth, SQL, migração, Wrangler e documentação. Também foi executada a função exportada `inspecionarSubpasta()` do validador oficial sobre a pasta da chave com `checkLiveUrl: false`.

## Resultado da inspeção estrutural

Os indicadores locais retornaram aprovados para MIT, README/chave, rodapé/chave, três agentes (incluindo revisor), três skills, frontend Vanilla sem frameworks proibidos e presença de Functions/D1/Discord.

Isso **não significa que a CLI oficial passou**: o `KEY_REGEX` da CLI aceita apenas `P26`/`T26` e rejeita `E26`. A função exportada foi chamada diretamente e não contorna essa incompatibilidade para fins de entrega. Como a chamada usou `checkLiveUrl: false`, o retorno trouxe `cloudflareUrl` vazio e `cloudflareOnline` falso. Não foram feitas verificações de D1, OAuth ou deploy.

## Bloqueios atuais

1. **Incompatibilidade da CLI para E26.** O README oficial anuncia chaves `E26-...`, mas `iniciar.mjs` e `validar-local.mjs` têm `KEY_REGEX` limitado a `P26`/`T26`. Não alterar a raiz do repositório por causa da regra de isolamento; pedir versões/instruções atualizadas ao professor.
2. **Fork público com projeto enviado.** A pasta E26 está publicada na branch `main` do fork; a conferência visual confirmou a estrutura e não há alterações fora dela.
3. **Cloudflare parcialmente configurada.** O D1 dedicado foi criado, o ID real está em `wrangler.jsonc` e a migração inicial foi aplicada com retorno de sucesso no Console D1; faltam binding, secrets Discord, callback e URL pública. A ausência de URL explica `cloudflareUrl` vazio e `cloudflareOnline: false` no relatório com verificação live desativada.
4. **Sem validação remota.** A migração foi aplicada no Console D1, mas não houve consulta independente das tabelas ou execução da aplicação; OAuth e deploy não foram verificados. A inserção de conflito só foi inspecionada no código.

## Achados de código

- Frontend usa HTML, CSS e JavaScript puro, sem framework ou `innerHTML` observado.
- Catálogo, disponibilidade, agenda, histórico e cancelamento estão conectados a rotas serverless e D1.
- O backend valida usuário, serviço ativo, datas, terça a sábado, horário de expediente e sobreposição entre intervalos.
- A inserção da reserva usa uma instrução SQL condicional `INSERT ... SELECT ... WHERE NOT EXISTS`; o comportamento sob concorrência precisa de verificação no D1 real.
- Histórico e cancelamento filtram pelo proprietário autenticado; cancelamento só aceita reserva futura confirmada.
- As consultas usam `prepare`/`bind`; sessão HMAC usa cookie `HttpOnly`, `Secure`, `SameSite=Lax`; fluxo Discord usa state assinado e PKCE.
- A documentação e skills estão presentes. O login do site é Discord-only, seguindo a escolha do usuário e a rubrica oficial; o PDF menciona Google para o site, divergência registrada no README. Google permanece necessário no portal do exame.
- Há um ponto menor de acessibilidade: `aria-label` em alguns `div` genéricos pode não nomear o grupo conforme esperado; seus links filhos têm nomes próprios.

## Estado

O verificador estrutural local reportou os indicadores listados acima, mas isso não é aprovação da CLI oficial nem confirma operação remota. O projeto segue incompleto até resolver a incompatibilidade E26, enviar a pasta no fork e configurar D1/OAuth/Cloudflare.
