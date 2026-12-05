export const meta = {
  name: 'vitrine-achados-implementacao',
  description: 'Implementa a Vitrine de Achados e Perdidos com agentes Sonnet (servidor, interface, testes), roda os testes, corrige e revisa seguranca',
  phases: [
    { title: 'Construir', detail: 'servidor, interface e testes em paralelo', model: 'sonnet' },
    { title: 'Testar', detail: 'agente de teste roda a suite', model: 'sonnet' },
    { title: 'Corrigir', detail: 'agente do servidor corrige falhas', model: 'sonnet' },
    { title: 'Revisar', detail: 'revisor de seguranca', model: 'sonnet' },
  ],
}

const RAIZ = 'E:\\dev\\Avalia2026-2-\\E26-2B-D0A4-2FE4-5389-225F'
const COMUM = `Voce trabalha SOMENTE dentro da pasta ${RAIZ} (o projeto do exame). Nunca crie, edite ou apague arquivos fora dela, nunca rode git commit/push, nunca instale pacotes (sem npm install, sem npx). Responda e comente codigo em portugues do Brasil; identificadores podem ser em portugues ou ingles, mas seja consistente com o contrato.
Leia primeiro ${RAIZ}\\docs\\CONTRATO.md (fonte da verdade) e a sua skill. Se o contrato tiver lacuna ou contradicao, escolha a opcao mais simples e segura e LISTE a decisao no seu relatorio final.

LAYOUT FIXO DOS ARQUIVOS (todos os agentes contam com ele):
- functions/api/auth/discord.js (GET inicia OAuth)
- functions/api/auth/discord/callback.js (GET)
- functions/api/auth/logout.js (POST)
- functions/api/me.js (GET)
- functions/api/items/index.js (GET lista, POST cria)
- functions/api/items/[id]/index.js (GET detalhe)
- functions/api/items/[id]/claims.js (POST abre reivindicacao)
- functions/api/items/[id]/encerrar.js (POST)
- functions/api/claims/index.js (GET)
- functions/api/claims/[id]/[acao].js (POST; acao = aceitar|recusar|cancelar|concluir; outra acao = 404)
- Cada arquivo exporta onRequestGet/onRequestPost conforme o caso e onRequest que devolve 405 para outros metodos.
- src/lib/http.js, src/lib/sessao.js, src/lib/discord.js, src/lib/validacao.js, src/lib/itens.js, src/lib/reivindicacoes.js
- src/lib/sessao.js EXPORTA obrigatoriamente: hashToken(token) -> Promise<string hex sha256>; salvarUsuario(env, { id, username, global_name, avatar }) -> Promise<void> (upsert); criarSessao(env, userId) -> Promise<{ token, cookie }> (cookie = valor completo do Set-Cookie); usuarioDaSessao(request, env) -> Promise<usuario|null> (usuario tem id, username, global_name, avatar). Nome do cookie: ap_session. Cookie do state: ap_oauth_state.
- migrations/0001_init.sql (substitui o esquema antigo; tabelas users, sessions, items, claims exatamente como no contrato)
- public/index.html, public/styles.css, public/_headers, public/js/app.js, public/js/api.js, public/js/filtros.js (filtros.js e modulo ES PURO sem DOM, exporta normalizarTexto(s), filtrar(itens, filtros) e contarFacetas(itens, filtros) para poder ser testado no Node), public/js/ui.js (helpers de DOM) e o que mais precisar em public/js/.
- tests/apoio/d1.mjs, tests/apoio/contexto.mjs, tests/*.test.mjs
- dev/servidor-local.mjs
- package.json SEM dependencias, so { "name", "private": true, "type": "module", "scripts": { "test": "node --test tests/", "dev": "node dev/servidor-local.mjs" } }
- Runtime de producao: Cloudflare Workers (APIs Web: fetch, crypto.subtle, crypto.getRandomValues, Response, URL, btoa/atob). Nada de node:* em functions/, src/ ou public/.
Node local: v24 (tem node:sqlite com DatabaseSync).`

const SERVIDOR = `${COMUM}

Voce e o AGENTE ARQUITETO SERVERLESS. Sua skill: ${RAIZ}\\skills\\serverless-d1-discord\\SKILL.md.
Tarefa: implemente todo o backend do contrato: migrations/0001_init.sql (reescreva), src/lib/*.js e todas as rotas de functions/ do layout. Apague functions/api/status.js (rota antiga do esqueleto, nao faz parte do contrato). Mantenha wrangler.jsonc como esta (o database_id real sera preenchido no deploy). Crie package.json como descrito.
Pontos de atencao: Origin obrigatorio e igual a origem em todo POST (403 ORIGEM_INVALIDA); Content-Type application/json nos POST com corpo (415); limite de 16 KiB (413); Cache-Control no-store; condicoes de status no WHERE + meta.changes + DB.batch nas transicoes (regras 7 a 10); indice unico parcial para reivindicacao ativa (trate o erro de UNIQUE como 409 REIVINDICACAO_DUPLICADA); limites de 24h (429 LIMITE); contatos so para as duas partes; data_ocorrencia validada como data real de calendario. Use cookies Secure mesmo em http://localhost (navegadores aceitam em localhost).
Ao final, rode um teste rapido de sintaxe com: node --check em cada arquivo .js que voce criou (via Bash). Retorne um relatorio curto: arquivos criados, decisoes tomadas sobre lacunas do contrato, e qualquer coisa que nao implementou.`

const INTERFACE = `${COMUM}

Voce e o AGENTE INTERFACE VANILLA. Sua skill: ${RAIZ}\\skills\\vanilla-dom-ui\\SKILL.md.
Tarefa: implemente toda a interface de public/ conforme a secao 5 do contrato, consumindo a API da secao 4. Apague public/app.js (arquivo antigo do esqueleto) e reescreva public/index.html e public/styles.css. Crie public/_headers com a CSP do contrato.
O titulo da pagina e "Vitrine de Achados e Perdidos do Campus". O <footer> do index.html deve conter literalmente: "Chave do projeto: E26-2B-D0A4-2FE4-5389-225F", e tambem "Projeto #34 · Exame Projetos 2026 · João Pedro Sehnem Scheuer · Licença MIT".
Visual: limpo, moderno, paleta com bom contraste (tema claro, pode ter tema escuro via prefers-color-scheme), cartoes com selo colorido para Perdi (ex.: tom quente) e Encontrei (ex.: tom verde/azul), icone simples por categoria feito com caracteres ou SVG inline no HTML estatico (sem imagens externas), estados vazios e de carregamento, mensagens de erro claras. Nada de text-shadow. Nada de innerHTML/insertAdjacentHTML/outerHTML com dados; nada de handlers ou style inline.
Formulario de cadastro: tipo (radio Perdi/Encontrei), categoria (select com Eletronicos, Documentos, Garrafas, Vestuario), titulo, local exato, data (input date com max = hoje), descricao; validacao no cliente espelhando o contrato (o servidor valida de novo). Detalhe do item: botoes conforme papel (reivindicar para terceiros logados com item aberto; aceitar/recusar/encerrar para o autor; cancelar/concluir para as partes), mostrando os contatos do Discord das duas partes quando o servidor os entregar, com texto explicando que eles devem combinar a devolucao pelo Discord. Usuario nao logado ve a vitrine e um convite para entrar com Discord. No cabecalho logado: avatar, nome, e o user_id do Discord em texto pequeno.
filtros.js deve ser puro (sem DOM) e exportar normalizarTexto, filtrar, contarFacetas; o filtro 'de'/'ate' compara data_ocorrencia (AAAA-MM-DD); status padrao do filtro: 'ativos' (aberto + em_devolucao), com opcoes todos, aberto, em_devolucao, encerrado.
Ao final rode node --check em public/js/*.js (sao modulos ES; se --check reclamar de import, use node --input-type=module -e "await import('file:///...')" apenas para filtros.js). Retorne um relatorio curto: arquivos, decisoes, pendencias.`

const TESTES = `${COMUM}

Voce e o AGENTE DE TESTE E VALIDACAO. Sua skill: ${RAIZ}\\skills\\teste-validacao\\SKILL.md.
Tarefa nesta fase (o backend esta sendo escrito AO MESMO TEMPO por outro agente, entao escreva os testes contra o CONTRATO e o LAYOUT FIXO, sem esperar o codigo):
1. tests/apoio/d1.mjs: adaptador D1 sobre node:sqlite (DatabaseSync em memoria, PRAGMA foreign_keys=ON). API: db.prepare(sql) -> stmt; stmt.bind(...v) -> novo stmt ligado; stmt.first(coluna?) -> linha|valor|null; stmt.all() -> { results, success: true, meta }; stmt.run() -> { success: true, meta: { changes, last_row_id } }; db.batch([stmts]) -> roda em transacao (BEGIN/COMMIT/ROLLBACK) e devolve array de resultados (para SELECT/RETURNING use all, senao run); db.exec(sql). Converta undefined em null nos binds e booleanos em 0/1. Funcao criarBanco() que aplica todos os migrations/*.sql em ordem alfabetica.
2. tests/apoio/contexto.mjs: helpers para criar env ({ DB, DISCORD_CLIENT_ID: 'cliente-teste', DISCORD_CLIENT_SECRET: 'segredo-teste' }), criar usuario + sessao (importando salvarUsuario e criarSessao de src/lib/sessao.js), montar Request com origem https://vitrine.teste, cookie e Origin, chamar a Function certa (importando o modulo de functions/ e o onRequestX do metodo, ou onRequest se nao existir) com params, e ler o JSON. Um fetch falso do Discord configuravel (token ok/erro, @me).
3. tests/*.test.mjs cobrindo TUDO da secao 'O que todo ciclo cobre' da skill (itens 1 a 5): regras de negocio, anti-manipulacao, OAuth, privacidade, e checagens estaticas de public/ (sem innerHTML/insertAdjacentHTML/outerHTML, sem text-shadow, chave no footer do index.html, sem atributos on*= nem style= no HTML). Tambem teste public/js/filtros.js (filtrar e contarFacetas, acentos/maiusculas, datas). Use node:test e node:assert/strict.
4. dev/servidor-local.mjs: servidor HTTP so de desenvolvimento (node:http) na porta 8788 (ou PORT): serve public/ (com os cabecalhos de public/_headers), roteia /api/* para functions/ imitando o roteamento por arquivo do Pages ([param].js, index.js, pasta vs arquivo), usa o adaptador de tests/apoio/d1.mjs com um arquivo SQLite em dev/.dados/dev.sqlite (criar a pasta; aplicar migracoes so se o banco for novo) e com a origem http://localhost:PORT. Login de desenvolvimento: intercepta GET /api/auth/discord e redireciona para /dev/login?usuario=ana; GET /dev/login?usuario=<nome entre ana, beto, carla> salva o usuario (ids '100000000000000001', '...02', '...03', usernames ana.dev, beto.dev, carla.dev) e cria sessao com as funcoes de src/lib/sessao.js, define o cookie e redireciona para /. Esse login existe SO no servidor local; deixe isso claro num comentario no topo. Crie dev/.gitignore com '.dados/'.
Ao final, rode node --test tests/ uma vez (pode falhar porque o backend ainda pode estar incompleto; isso e esperado) e retorne: lista de arquivos, numero de testes, e um resumo das falhas atuais.`

phase('Construir')
const [relServidor, relInterface, relTestes] = await parallel([
  () => agent(SERVIDOR, { label: 'Arquiteto Serverless', phase: 'Construir', model: 'sonnet' }),
  () => agent(INTERFACE, { label: 'Interface Vanilla', phase: 'Construir', model: 'sonnet' }),
  () => agent(TESTES, { label: 'Teste e Validacao (escrita)', phase: 'Construir', model: 'sonnet' }),
])

const RODAR = (rodada) => `${COMUM}

Voce e o AGENTE DE TESTE E VALIDACAO (rodada ${rodada}). Skill: ${RAIZ}\\skills\\teste-validacao\\SKILL.md.
O backend, a interface e os testes ja foram escritos. Rode: cd "${RAIZ}" && node --test tests/ . Para cada falha, decida com base no CONTRATO se o erro esta no codigo de producao ou no teste. Voce PODE corrigir arquivos de tests/ e dev/ quando o teste estiver errado em relacao ao contrato (explique). Voce NAO corrige functions/, src/, migrations/ nem public/ — apenas relata.
Tambem rode na raiz do repositorio: cd "E:\\dev\\Avalia2026-2-" && node validar-local.mjs E26-2B-D0A4-2FE4-5389-225F (o item de deploy online vai falhar: esperado).
Retorne JSON com: passaram, falharam, falhas (lista com teste, arquivo de producao suspeito, esperado, obtido), ajustes_em_testes, validar_local (resumo).`

const SCHEMA_RODADA = {
  type: 'object',
  properties: {
    passaram: { type: 'number' },
    falharam: { type: 'number' },
    falhas: { type: 'array', items: { type: 'object', properties: { teste: { type: 'string' }, arquivo: { type: 'string' }, esperado: { type: 'string' }, obtido: { type: 'string' } }, required: ['teste', 'esperado', 'obtido'] } },
    ajustes_em_testes: { type: 'array', items: { type: 'string' } },
    validar_local: { type: 'string' },
  },
  required: ['passaram', 'falharam', 'falhas', 'validar_local'],
}

const rodadas = []
let rodada = 1
let resultado = await agent(RODAR(rodada), { label: 'Teste e Validacao (rodada 1)', phase: 'Testar', model: 'sonnet', schema: SCHEMA_RODADA })
rodadas.push(resultado)
while (resultado && resultado.falharam > 0 && rodada < 3) {
  log(`Rodada ${rodada}: ${resultado.passaram} passaram, ${resultado.falharam} falharam. Corrigindo.`)
  await agent(`${COMUM}

Voce e o AGENTE ARQUITETO SERVERLESS (correcao). Skill: ${RAIZ}\\skills\\serverless-d1-discord\\SKILL.md.
O Agente de Teste relatou estas falhas (JSON):
${JSON.stringify(resultado.falhas, null, 1)}
Corrija o codigo de producao (functions/, src/, migrations/ e, se a falha for de interface, public/) para cumprir o CONTRATO. Se achar que o teste esta errado em relacao ao contrato, NAO mexa no teste: explique no relatorio. Rode node --test tests/ ao final. Retorne um relatorio curto do que mudou.`, { label: `Arquiteto Serverless (correcao ${rodada})`, phase: 'Corrigir', model: 'sonnet' })
  rodada++
  resultado = await agent(RODAR(rodada), { label: `Teste e Validacao (rodada ${rodada})`, phase: 'Testar', model: 'sonnet', schema: SCHEMA_RODADA })
  rodadas.push(resultado)
}

phase('Revisar')
const revisao = await agent(`${COMUM}

Voce e o AGENTE REVISOR DE SEGURANCA. Skill: ${RAIZ}\\skills\\revisao-seguranca\\SKILL.md.
Revise functions/, src/, migrations/, public/ e dev/ contra o checklist da skill e o CONTRATO. NAO edite arquivos. Seja concreto: arquivo, linha, requisicao que explora. Nao invente problemas: se um item do checklist esta ok, diga que foi verificado.`, {
  label: 'Revisor de Seguranca', phase: 'Revisar', model: 'sonnet',
  schema: {
    type: 'object',
    properties: {
      achados: { type: 'array', items: { type: 'object', properties: { severidade: { type: 'string' }, arquivo: { type: 'string' }, linha: { type: 'number' }, problema: { type: 'string' }, exploracao: { type: 'string' }, correcao: { type: 'string' } }, required: ['severidade', 'arquivo', 'problema', 'correcao'] } },
      verificados_ok: { type: 'array', items: { type: 'string' } },
    },
    required: ['achados', 'verificados_ok'],
  },
})

return { relServidor, relInterface, relTestes, rodadas, revisao }
