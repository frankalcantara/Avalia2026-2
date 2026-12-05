// Constantes e rótulos em português (módulo puro, sem DOM).
// Os valores técnicos seguem o contrato (docs/CONTRATO.md, seções 2 e 4).

export const TIPOS = ["perdi", "encontrei"];
export const CATEGORIAS = ["eletronicos", "documentos", "garrafas", "vestuario"];
export const STATUS_ITEM = ["aberto", "em_devolucao", "encerrado"];

export const ROTULO_TIPO = { perdi: "Perdi", encontrei: "Encontrei" };

export const ROTULO_CATEGORIA = {
  eletronicos: "Eletrônicos",
  documentos: "Documentos",
  garrafas: "Garrafas",
  vestuario: "Vestuário",
};

export const ROTULO_STATUS_ITEM = {
  aberto: "Aberto",
  em_devolucao: "Em devolução",
  encerrado: "Encerrado",
};

export const ROTULO_STATUS_CLAIM = {
  pendente: "Pendente",
  aceita: "Aceita",
  recusada: "Recusada",
  cancelada: "Cancelada",
  concluida: "Concluída",
};

export const ROTULO_FILTRO_STATUS = {
  ativos: "Ativos (abertos e em devolução)",
  todos: "Todos os status",
  aberto: "Abertos",
  em_devolucao: "Em devolução",
  encerrado: "Encerrados",
};

const DATA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

/** "2026-12-05" -> "05/12/2026" (sem passar por Date, para não sofrer com fuso). */
export function formatarData(iso) {
  const m = DATA_ISO.exec(String(iso ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(iso ?? "");
}

/** "2026-12-05T14:03:00.000Z" -> data e hora curtas no fuso do navegador. */
export function formatarDataHora(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso ?? "");
  return d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
