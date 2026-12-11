# Relatório de teste e validação

Data: 10/12/2026. Harness: Codex Desktop. Agentes de QA: `/root/qa` na primeira implementação e `/root/qa_revisao` na revisão solicitada pelo estudante. Skill lida e aplicada: `skills/teste-validacao/SKILL.md`. Chave: `E26-2A-C14A-9724-DF4F-F43A`.

## Resultado da revisão completa

Comando executado na subpasta do projeto, Node.js 24.22.3:

```powershell
node --test tests/*.test.mjs
```

Resultado observado na revisão: **24 testes aprovados; 0 falhas, 0 ignorados**. A primeira implementação possuía 14 testes; a revisão acrescentou 10 regressões e manteve os casos anteriores.

Os testes executam handlers de produção, migrações e consultas preparadas contra SQLite real em memória (`node:sqlite`), com adaptador da interface D1. A interação externa com Discord é substituída por respostas controladas apenas nos testes OAuth.

| Área | Evidência verificada |
| --- | --- |
| Gravação protegida | Sem login retorna 401; origem ou CSRF incorreto retorna 403; JSON inválido retorna 400; media type incorreto retorna 415; corpo acima de 512 KiB retorna 413. `application/json; charset=utf-8` é aceito e `application/json-malicious` é recusado. |
| Propriedade e banco | Currículo é gravado sob o usuário da sessão, mesmo enviando outro `user_id` no JSON; outro usuário mantém seus próprios dados. Currículo extenso válido com 20 projetos e 20 experiências persiste sem truncamento e pode ser relido publicamente. |
| Publicação | Rascunho retorna 404 publicamente; publicação retorna os dados; despublicação volta a negar acesso. |
| OAuth | Redirecionamento Discord, escopo `identify`, cookie de state, bloqueio sem cookie, expiração e consumo único do state, bloqueio de replay e consentimento negado. Importação de ID, username e avatar após respostas controladas. Troca de token malsucedida e perfil inválido não criam sessão. |
| Configuração | Login e callback retornam 503 quando falta configuração ou SESSION_SECRET é curto; status não anuncia OAuth configurado nesses casos. |
| Sessões | HMAC rejeita token adulterado; banco guarda SHA-256 do token; expiração impede autenticação. Logout exige CSRF, exclui apenas a sessão corrente e preserva a sessão de outro usuário. Cookies HTTPS têm `HttpOnly`, `Secure` e `SameSite=Lax`. |
| Validação do servidor | Nome obrigatório, limites de caracteres e listas, email, tema e booleano de publicação. URLs `javascript:`, `data:`, FTP, relativas e com credenciais são rejeitadas. URL Unicode curta normaliza de modo estável; URL cujo resultado codificado excede 500 caracteres é recusada antes da persistência. |
| API e erros | Métodos incorretos retornam 405 com `Allow`; APIs desconhecidas retornam 404; respostas API usam `no-store`; exceções não expõem sua mensagem interna. |
| DOM e XSS | Render de produção executado em DOM mínimo controlado: HTML em nome/resumo permanece texto; URLs perigosas ou com credenciais não geram links; links HTTPS recebem `noopener noreferrer`. |
| Formulário e concorrência | Validação abre a seção recolhida antes de chamar `reportValidity`. Inicialização mantém os controles bloqueados enquanto aguarda `/api/me` e libera após resposta. Salvar aplica a versão normalizada do servidor quando não houve nova edição; preserva texto editado durante a requisição. |
| Estrutura visual | HTML contém os três seletores; CSS contém seus temas, `@page` A4 e `@media print`; chave confirmada no elemento `footer`; idioma pt-BR e ausência de frameworks no HTML. |

## Correções verificadas na revisão

- O limite global de 64 KiB impedia salvar currículos cujos campos individuais ainda eram válidos. O backend passou a limitar a requisição a 512 KiB, mantendo limite em cabeçalho e leitura do stream. Teste real cobre o roundtrip de um currículo maior que 64 KiB.
- A checagem de configuração não detectava SESSION_SECRET curto e o status podia anunciar prontidão indevida. O backend centralizou a checagem e agora retorna 503 coerente.
- O media type era validado por prefixo e podia aceitar nomes indevidos. A comparação passou a considerar o tipo exato, preservando parâmetros charset válidos.
- Uma URL Unicode podia expandir após normalização e deixar de passar na próxima gravação. O backend agora valida o comprimento normalizado antes de armazenar.
- O editor podia receber interação durante a leitura inicial da sessão. O frontend passou a bloquear os controles até o carregamento terminar.
- Campos inválidos em seções recolhidas precisavam ser revelados antes da mensagem nativa. O frontend passou a abrir seus elementos `details` ancestrais.
- A resposta de gravação normalizada pelo servidor agora é refletida no editor quando seguro, sem sobrescrever alterações novas.
- URLs contendo credenciais também são recusadas no frontend. Resumo aceita o mesmo limite de 4.000 caracteres do servidor. O seletor público vazio é tratado como link inválido em vez de abrir a demonstração.

## Validador oficial

Executado da raiz do repositório:

```powershell
node validar-local.mjs E26-2A-C14A-9724-DF4F-F43A
```

Resultado final observado após atualizar a URL real no README: **9 de 9 itens estruturais aprovados**, incluindo disponibilidade HTTPS da URL Cloudflare e chave no rodapé remoto. O coordenador repetiu a execução e confirmou o texto completo, além do código de saída zero.

## Evidências de integração local já observadas

Na primeira implementação, o coordenador `/root` verificou Wrangler **4.172.1**, compilação das Pages Functions, migração D1 local real e servidor local na porta **8788**. `/api/status` respondeu HTTP **200**, `d1Connected: true` e OAuth ainda não configurado.

Também registrou navegador real CUA: editar nome atualizou a prévia, temas Clássico e Minimalista alteraram o layout e salvar na demonstração exibiu a exigência de login. Em viewport de **390 px**, largura do body **375 px** e prévia **343 px**, sem overflow horizontal observado. Essas evidências pertencem à primeira implementação; o coordenador repetirá a inspeção visual sobre a revisão.

## Limites e verificações externas

Os testes locais, isoladamente, não comprovam publicação no Cloudflare, migrações no D1 remoto, login real em conta Discord ou qualidade do PDF final. Essas evidências foram obtidas separadamente pelo coordenador. O adaptador SQLite não reproduz todos os aspectos do runtime D1 remoto. Os testes DOM usam implementação mínima e mocks pontuais de renderização ou rede; não possuem motor de layout nem substituem interação no navegador real.

O coordenador exportou o currículo real pelo Chrome para PDF A4 de uma página, renderizou a página e inspecionou visualmente o resultado. A paginação de currículos longos e a exportação de cada tema não foram exaustivamente repetidas. O fork público e o PR oficial estão registrados no README; o envio no AVA permanece pendente até confirmação visual no portal institucional.

Para validação final online: abrir a URL HTTPS, autenticar com Discord, salvar dados, recarregar para comprovar persistência, conferir a rota pública em janela sem sessão, despublicar e verificar 404; por fim, exportar cada tema pelo diálogo de impressão do navegador.

## Publicação remota observada pelo coordenador na revisão final

O coordenador `/root` confirmou o deploy Pages **9cb68224** em `https://e26-2a-c14a-9724-df4f-f43a.pages.dev`, a migração no D1 remoto **14b6a1c9-ba40-4e5a-b45f-6093b4fb46ca** e os três segredos de produção criptografados. As verificações HTTP e no Chrome retornaram:

| Requisição | Resultado informado |
| --- | --- |
| `GET /` | 200, chave oficial presente no HTML. |
| `GET /api/status` | 200, `ok: true`, `d1Connected: true`, `discordOAuthConfigured: true`. |
| `GET /api/me` | 200, sessão anônima. |
| `GET /api/resume?user=123456789` | 404, currículo não publicado/inexistente. |
| `GET /api/absent` | 404. |
| `PUT /api/resume` sem sessão | 401. |
| OAuth e persistência reais | Login Discord, importação de perfil, salvar privado, recarregar, publicar, link público, despublicar com 404, republicar e logout confirmados no Chrome. |
| PDF | Exportação nativa do Chrome, uma página A4, PDF renderizado e inspecionado visualmente. |

Essas evidências comprovam publicação HTTPS, conexão remota ao D1 e funcionamento do fluxo principal. O fork público e o PR oficial foram confirmados via GitHub; o envio no AVA ainda aguarda a sessão institucional do estudante.
