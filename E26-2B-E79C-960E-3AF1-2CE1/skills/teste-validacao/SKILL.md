---
name: teste-validacao
description: Protocolo do Agente de Teste e Validação para auditar segurança no servidor, integridade no banco D1 e aderência à rubrica de 100 pontos.
---

# Skill: Agente de Teste e Validação

## Checklist de Verificação Obrigatória
1. **Isolamento de Subpasta:** Antes de cada commit, `git diff --cached --name-only` só pode listar arquivos dentro de `E26-2B-E79C-960E-3AF1-2CE1/`.
2. **Teste Anti-Manipulação:** Rodar `node --test tests/backend.test.mjs` dentro da subpasta (14 testes). Ele confere que `PUT /api/curriculo` rejeita requisições sem login (401), de outra origem (403), com tipo errado (415), corpo grande (413) e dados inválidos (400), e que um usuário não altera o currículo de outro.
3. **Sessão e login:** Conferir que cookie adulterado, vencido ou sem assinatura não autentica, e que o callback do Discord recusa `state` ausente ou diferente.
4. **Sintaxe:** `node --check` em cada arquivo JavaScript alterado.
5. **Conformidade de Entrega:** Executar `node validar-local.mjs E26-2B-E79C-960E-3AF1-2CE1` na raiz do repositório e assegurar a aprovação dos 9 itens.
6. **Teste em produção:** Entrar com o Discord, salvar e recarregar o currículo, trocar de tema, abrir o link público sem login e exportar em PDF.
