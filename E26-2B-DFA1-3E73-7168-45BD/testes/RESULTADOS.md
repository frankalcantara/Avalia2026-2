# Resultados dos Testes (E26-2B-DFA1-3E73-7168-45BD)

Data: 09/12/2026. Ambiente testado: `https://e26-2b-dfa1-3e73-7168-45bd.pages.dev`.
Roteiro gerado pelo Agente 3 (Microsoft Copilot) a partir de `skills/teste-validacao/SKILL.md` e executado pelo estudante.

## Testes funcionais (com prints)

| Teste | Resultado | Evidência |
|---|---|---|
| Login com Discord OAuth2 (nome e avatar no topo) | Aprovado | `01-login.png` |
| Grade horária por sala, com horários passados indisponíveis | Aprovado | `02-grade-de-reservas.png` |
| Reserva de horário e bloqueio ao atingir o limite de 2 horas por dia | Aprovado | `03-reserva-e-limite.png` |

## Roteiro do Agente de Teste e Validação

O estudante executou o roteiro do Copilot (disponibilidade, chamadas sem autenticação, payloads inválidos, SQL injection, XSS, persistência no D1, segurança no front-end e mensagens de erro) e todos os itens aplicáveis ao projeto foram aprovados. Itens do roteiro sobre rotas `PUT`/`PATCH` e áreas administrativas não se aplicam, pois a API possui apenas `GET`, `POST` e `DELETE` e não há perfil de administrador.

## Conformidade

- Todos os arquivos estão dentro de `E26-2B-DFA1-3E73-7168-45BD/`.
- `node validar-local.mjs E26-2B-DFA1-3E73-7168-45BD` executado antes da entrega.
