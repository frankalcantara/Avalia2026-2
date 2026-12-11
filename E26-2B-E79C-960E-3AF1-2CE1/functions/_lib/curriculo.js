/**
 * Regras de negocio do curriculo: validacao/saneamento (servidor e a fonte da verdade)
 * e acesso ao D1. Nada aqui confia em dados vindos do cliente, inclusive o user_id.
 */
export const TEMAS = ["classico", "moderno", "minimalista"];
export const MAX_BODY_BYTES = 100 * 1024;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// eslint-disable-next-line no-control-regex
const CONTROL_SINGLE = /[\u0000-\u001F\u007F]/g;
// eslint-disable-next-line no-control-regex
const CONTROL_MULTI = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function limparTexto(value, max, { multiline = false } = {}) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string") return null; // tipo invalido
  const text = multiline ? value.replace(CONTROL_MULTI, "") : value.replace(CONTROL_SINGLE, " ");
  return text.trim().slice(0, max);
}

function urlSegura(value, max) {
  const raw = limparTexto(value, max);
  if (raw === null) return null;
  if (raw === "") return "";
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.username || u.password) return null;
    return u.href.slice(0, max * 2);
  } catch {
    return null;
  }
}

/** Le uma lista de objetos, aplicando um esquema { campo: { max, required, kind } }. */
function lista(entrada, nome, maxItens, esquema, erros) {
  if (entrada === undefined || entrada === null) return [];
  if (!Array.isArray(entrada)) {
    erros.push(`${nome}: deve ser uma lista.`);
    return [];
  }
  if (entrada.length > maxItens) {
    erros.push(`${nome}: no maximo ${maxItens} itens.`);
    return [];
  }
  const saida = [];
  entrada.forEach((item, i) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      erros.push(`${nome}[${i + 1}]: item invalido.`);
      return;
    }
    const obj = {};
    for (const [lerCampo, regra] of Object.entries(esquema)) {
      let v;
      if (regra.kind === "url") v = urlSegura(item[lerCampo], regra.max);
      else v = limparTexto(item[lerCampo], regra.max, { multiline: regra.multiline });
      if (v === null) {
        erros.push(`${nome}[${i + 1}].${lerCampo}: valor invalido.`);
        v = "";
      }
      if (regra.required && v === "") erros.push(`${nome}[${i + 1}].${lerCampo}: obrigatorio.`);
      obj[lerCampo] = v;
    }
    saida.push(obj);
  });
  return saida;
}

/** Valida o corpo do PUT. Retorna { ok:true, dados } ou { ok:false, erros }. */
export function validarCurriculo(corpo) {
  const erros = [];
  if (!corpo || typeof corpo !== "object" || Array.isArray(corpo)) {
    return { ok: false, erros: ["Corpo da requisicao invalido."] };
  }

  const lerCampo = (valor, max, rotulo, opts) => {
    const v = limparTexto(valor, max, opts);
    if (v === null) {
      erros.push(`${rotulo}: valor invalido.`);
      return "";
    }
    return v;
  };

  const dados = {
    nome_completo: lerCampo(corpo.nome_completo, 120, "nome_completo"),
    titulo: lerCampo(corpo.titulo, 120, "titulo"),
    email: lerCampo(corpo.email, 120, "email"),
    localizacao: lerCampo(corpo.localizacao, 120, "localizacao"),
    resumo: lerCampo(corpo.resumo, 1500, "resumo", { multiline: true }),
    tema: corpo.tema === undefined ? "classico" : corpo.tema,
  };
  if (dados.email && !EMAIL_RE.test(dados.email)) erros.push("email: formato inválido.");
  if (!TEMAS.includes(dados.tema)) erros.push(`tema: use um de ${TEMAS.join(", ")}.`);

  dados.experiencias = lista(corpo.experiencias, "experiencias", 20, {
    empresa: { max: 120, required: true },
    cargo: { max: 120, required: true },
    inicio: { max: 20 },
    fim: { max: 20 },
    descricao: { max: 800, multiline: true },
  }, erros);
  dados.formacoes = lista(corpo.formacoes, "formacoes", 20, {
    instituicao: { max: 120, required: true },
    curso: { max: 120, required: true },
    inicio: { max: 20 },
    fim: { max: 20 },
  }, erros);
  dados.projetos = lista(corpo.projetos, "projetos", 20, {
    nome: { max: 120, required: true },
    descricao: { max: 600, multiline: true },
    url: { max: 300, kind: "url" },
  }, erros);
  dados.habilidades = lista(corpo.habilidades, "habilidades", 40, {
    nome: { max: 60, required: true },
    nivel: { max: 30 },
  }, erros);
  dados.links = lista(corpo.links, "links", 15, {
    rotulo: { max: 60, required: true },
    url: { max: 300, kind: "url", required: true },
  }, erros);

  return erros.length ? { ok: false, erros } : { ok: true, dados };
}

export function userIdValido(valor) {
  return typeof valor === "string" && /^[0-9]{1,25}$/.test(valor);
}

const COLUNAS = {
  experiencias: ["empresa", "cargo", "inicio", "fim", "descricao"],
  formacoes: ["instituicao", "curso", "inicio", "fim"],
  projetos: ["nome", "descricao", "url"],
  habilidades: ["nome", "nivel"],
  links: ["rotulo", "url"],
};

/** Salva (substitui) o curriculo do usuario numa unica transacao (db.batch). */
export async function salvarCurriculo(db, usuario, dados) {
  const uid = usuario.uid;
  const stmts = [
    db.prepare(
      "INSERT INTO discord_users (user_id, username, avatar, updated_at) VALUES (?, ?, ?, CURRENT_TIMESTAMP) " +
      "ON CONFLICT(user_id) DO UPDATE SET username = excluded.username, avatar = excluded.avatar, updated_at = CURRENT_TIMESTAMP"
    ).bind(uid, usuario.name || "", usuario.avatar || ""),
    db.prepare(
      "INSERT INTO curriculos (user_id, nome_completo, titulo, email, localizacao, resumo, tema, updated_at) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) " +
      "ON CONFLICT(user_id) DO UPDATE SET nome_completo = excluded.nome_completo, titulo = excluded.titulo, " +
      "email = excluded.email, localizacao = excluded.localizacao, resumo = excluded.resumo, " +
      "tema = excluded.tema, updated_at = CURRENT_TIMESTAMP"
    ).bind(uid, dados.nome_completo, dados.titulo, dados.email, dados.localizacao, dados.resumo, dados.tema),
  ];
  for (const [tabela, colunas] of Object.entries(COLUNAS)) {
    stmts.push(db.prepare(`DELETE FROM ${tabela} WHERE user_id = ?`).bind(uid));
    const marcas = colunas.map(() => "?").join(", ");
    dados[tabela].forEach((item, ordem) => {
      stmts.push(
        db.prepare(`INSERT INTO ${tabela} (user_id, ${colunas.join(", ")}, ordem) VALUES (?, ${marcas}, ?)`)
          .bind(uid, ...colunas.map((c) => item[c]), ordem)
      );
    });
  }
  await db.batch(stmts);
}

/** Le o curriculo publico/privado de um user_id. Retorna null se o usuario nao existir. */
export async function lerCurriculo(db, uid) {
  const [usuario, cur, ...listas] = await db.batch([
    db.prepare("SELECT user_id, username, avatar FROM discord_users WHERE user_id = ?").bind(uid),
    db.prepare("SELECT nome_completo, titulo, email, localizacao, resumo, tema, updated_at FROM curriculos WHERE user_id = ?").bind(uid),
    ...Object.entries(COLUNAS).map(([tabela, colunas]) =>
      db.prepare(`SELECT ${colunas.join(", ")} FROM ${tabela} WHERE user_id = ? ORDER BY ordem, id`).bind(uid)
    ),
  ]);
  const u = usuario.results?.[0];
  if (!u) return null;
  const resultado = {
    usuario: { userId: u.user_id, username: u.username, avatar: u.avatar },
    curriculo: cur.results?.[0] || null,
  };
  Object.keys(COLUNAS).forEach((tabela, i) => { resultado[tabela] = listas[i].results || []; });
  return resultado;
}

export const CURRICULO_VAZIO = {
  nome_completo: "", titulo: "", email: "", localizacao: "", resumo: "", tema: "classico", updated_at: null,
};