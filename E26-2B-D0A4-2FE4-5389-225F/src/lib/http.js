// Respostas JSON, erros, leitura do corpo e checagem de origem (docs/CONTRATO.md, seção 4).
// Só APIs da plataforma Web: nada de node:* aqui.

export const LIMITE_CORPO_BYTES = 16 * 1024;

/** Erro previsto da API: vira resposta JSON com o status e o código informados. */
export class ErroApi extends Error {
  constructor(status, codigo, mensagem) {
    super(mensagem);
    this.name = 'ErroApi';
    this.status = status;
    this.codigo = codigo;
    this.mensagem = mensagem;
  }
}

/** Monta os cabeçalhos da resposta; "Set-Cookie" aceita texto ou lista de textos. */
function montarCabecalhos(base, extras) {
  const cabecalhos = new Headers(base);
  for (const [nome, valor] of Object.entries(extras || {})) {
    for (const v of Array.isArray(valor) ? valor : [valor]) cabecalhos.append(nome, v);
  }
  return cabecalhos;
}

/** Resposta JSON (sucesso ou qualquer corpo) sempre com no-store. */
export function json(dados, status = 200, cabecalhosExtras) {
  return new Response(JSON.stringify(dados), {
    status,
    headers: montarCabecalhos(
      {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      },
      cabecalhosExtras,
    ),
  });
}

/** Resposta JSON de erro no formato do contrato. */
export function erro(status, codigo, mensagem, cabecalhosExtras) {
  return json({ ok: false, erro: { codigo, mensagem } }, status, cabecalhosExtras);
}

/** Redirecionamento 302 sem cache; "Set-Cookie" aceita texto ou lista. */
export function redirecionar(local, cabecalhosExtras) {
  return new Response(null, {
    status: 302,
    headers: montarCabecalhos(
      { Location: local, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
      cabecalhosExtras,
    ),
  });
}

/** Envolve uma rota: erros previstos viram JSON e o resto vira 500 INTERNO. */
export function tratar(rota) {
  return async (contexto) => {
    try {
      return await rota(contexto);
    } catch (e) {
      if (e instanceof ErroApi) return erro(e.status, e.codigo, e.mensagem);
      console.error('Erro interno:', e);
      return erro(500, 'INTERNO', 'Erro interno do servidor.');
    }
  };
}

/** Manipulador `onRequest` que devolve 405 para os métodos não suportados. */
export function naoPermitido(permitidos) {
  return async () =>
    erro(405, 'METODO_NAO_PERMITIDO', 'Método não permitido.', { Allow: permitidos.join(', ') });
}

/** Devolve o binding do D1 ou falha com 503 se a configuração estiver ausente. */
export function bancoDeDados(env) {
  if (!env || !env.DB) {
    throw new ErroApi(503, 'CONFIGURACAO', 'Banco de dados não configurado.');
  }
  return env.DB;
}

/** Proteção CSRF: o cabeçalho Origin precisa ser igual à origem da requisição. */
export function exigirOrigem(request) {
  const origem = request.headers.get('Origin');
  const esperada = new URL(request.url).origin;
  if (!origem || origem !== esperada) {
    throw new ErroApi(403, 'ORIGEM_INVALIDA', 'Origem da requisição não permitida.');
  }
}

/** Converte um parâmetro de rota em inteiro positivo, ou responde 404. */
export function idDeRota(valor) {
  const texto = typeof valor === 'string' ? valor : '';
  if (!/^[1-9][0-9]{0,14}$/.test(texto)) {
    throw new ErroApi(404, 'NAO_ENCONTRADO', 'Recurso não encontrado.');
  }
  return Number(texto);
}

function corpoGrande() {
  return new ErroApi(413, 'CORPO_GRANDE', 'Corpo da requisição grande demais (máximo 16 KiB).');
}

/** Lê o corpo (até 16 KiB) em pedaços, parando assim que o limite for ultrapassado. */
async function lerBytesLimitados(request) {
  const declarado = request.headers.get('Content-Length');
  if (declarado && Number(declarado) > LIMITE_CORPO_BYTES) throw corpoGrande();
  if (!request.body) return new Uint8Array(0);
  const leitor = request.body.getReader();
  const partes = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > LIMITE_CORPO_BYTES) {
      await leitor.cancel().catch(() => {});
      throw corpoGrande();
    }
    partes.push(value);
  }
  const bytes = new Uint8Array(total);
  let posicao = 0;
  for (const parte of partes) {
    bytes.set(parte, posicao);
    posicao += parte.byteLength;
  }
  return bytes;
}

/** Exige Content-Type application/json (415 se faltar); vale também para ações sem corpo. */
export function exigirJson(request) {
  const tipo = (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
  if (tipo !== 'application/json') {
    throw new ErroApi(415, 'TIPO_NAO_SUPORTADO', 'Use Content-Type: application/json.');
  }
}

/** Lê o corpo JSON de um POST: Content-Type application/json, até 16 KiB, objeto simples. */
export async function lerCorpoJson(request) {
  exigirJson(request);
  const bytes = await lerBytesLimitados(request);
  let dados;
  try {
    dados = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new ErroApi(400, 'JSON_INVALIDO', 'O corpo da requisição não é um JSON válido.');
  }
  if (dados === null || typeof dados !== 'object' || Array.isArray(dados)) {
    throw new ErroApi(400, 'JSON_INVALIDO', 'O corpo da requisição deve ser um objeto JSON.');
  }
  return dados;
}
