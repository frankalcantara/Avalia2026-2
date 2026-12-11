# Testes independentes

Harness: Codex Desktop; agentes dedicados `/root/qa` e `/root/qa_revisao`.
Skill aplicada: `skills/teste-validacao/SKILL.md`.

Os testes usam o executor nativo `node:test` e SQLite real (`node:sqlite`, Node 24 recomendado).
O adaptador `d1.mjs` executa as migrações e consultas reais com uma interface compatível com as chamadas D1 usadas pela aplicação. Os testes de interface executam funções de produção em DOM mínimo, com substituições pontuais para renderização e rede; não possuem motor de layout.

Executar da pasta do projeto:

```powershell
node --test tests/*.test.mjs
```

Da raiz do repositório, executar também:

```powershell
node validar-local.mjs E26-2A-C14A-9724-DF4F-F43A
```

Resultado da segunda revisão: 24 testes aprovados. As limitações e verificações externas pendentes estão em `docs/VALIDACAO.md`. Os testes não substituem deployment Cloudflare, autorização real Discord nem inspeção do PDF exportado.
