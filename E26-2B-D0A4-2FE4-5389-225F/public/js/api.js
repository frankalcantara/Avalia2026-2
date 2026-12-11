// Único ponto de contato com a API (contrato, seção 4).

export class ApiError extends Error {
  constructor(mensagem, { status = 0, codigo = "ERRO" } = {}) {
    super(mensagem);
    this.name = "ApiError";
    this.status = status;
    this.codigo = codigo;
  }
}

/**
 * api("/api/items", { metodo: "POST", corpo: {...} })
 * Envia JSON com os cookies da mesma origem, lê { ok, erro } e lança ApiError
 * com a mensagem do servidor.
 */
export async function api(caminho, { metodo = "GET", corpo } = {}) {
  const opcoes = {
    method: metodo,
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  };
  if (metodo !== "GET") {
    // O servidor exige Content-Type JSON nas mutações; ações sem dados enviam {}.
    opcoes.headers["Content-Type"] = "application/json";
    opcoes.body = JSON.stringify(corpo ?? {});
  }

  let resposta;
  try {
    resposta = await fetch(caminho, opcoes);
  } catch {
    throw new ApiError("Sem conexão com o servidor. Verifique sua internet e tente de novo.", {
      status: 0,
      codigo: "REDE",
    });
  }

  let dados = null;
  try {
    dados = await resposta.json();
  } catch {
    dados = null;
  }

  if (!resposta.ok || !dados || dados.ok !== true) {
    const erro = dados && dados.erro ? dados.erro : {};
    throw new ApiError(erro.mensagem || `Erro inesperado do servidor (HTTP ${resposta.status}).`, {
      status: resposta.status,
      codigo: erro.codigo || "ERRO",
    });
  }
  return dados;
}
