export const STATUSES = ['Para Ler', 'Lendo', 'Concluído'];

const clean = (value) => (typeof value === 'string' ? value.trim() : '');

export function parseId(value) {
  const text = String(value ?? '');
  if (!/^\d+$/.test(text)) {
    return null;
  }
  const number = Number(text);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function validateUrl(value) {
  const text = clean(value);
  if (!text) {
    return { error: 'Informe o endereço do link.' };
  }
  if (text.length > 2048) {
    return { error: 'O endereço do link é longo demais (máximo de 2048 caracteres).' };
  }
  let parsed;
  try {
    parsed = new URL(text);
  } catch {
    return { error: 'O endereço do link não é válido. Use algo como https://exemplo.com.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { error: 'Só são aceitos links que começam com http:// ou https://.' };
  }
  return { value: parsed.href };
}

export function validateTitle(value) {
  const text = clean(value);
  if (!text) {
    return { error: 'Informe um título para o link.' };
  }
  if (text.length > 150) {
    return { error: 'O título pode ter no máximo 150 caracteres.' };
  }
  return { value: text };
}

export function validateSummary(value) {
  if (value !== undefined && value !== null && typeof value !== 'string') {
    return { error: 'O resumo precisa ser um texto.' };
  }
  const text = clean(value);
  if (text.length > 1000) {
    return { error: 'O resumo pode ter no máximo 1000 caracteres.' };
  }
  return { value: text };
}

export function validateStatus(value) {
  if (!STATUSES.includes(value)) {
    return { error: 'Escolha um status válido: Para Ler, Lendo ou Concluído.' };
  }
  return { value };
}

export function validateCollectionName(value) {
  const text = clean(value);
  if (!text) {
    return { error: 'Informe um nome para a coleção.' };
  }
  if (text.length > 60) {
    return { error: 'O nome da coleção pode ter no máximo 60 caracteres.' };
  }
  return { value: text };
}

export function validateLinkInput(body, { partial = false } = {}) {
  const values = {};
  const checks = {
    url: validateUrl,
    title: validateTitle,
    summary: validateSummary,
    status: validateStatus,
  };
  for (const [field, check] of Object.entries(checks)) {
    if (body[field] === undefined) {
      continue;
    }
    const result = check(body[field]);
    if (result.error) {
      return { error: result.error };
    }
    values[field] = result.value;
  }
  if (body.collection_id !== undefined) {
    const id = parseId(body.collection_id);
    if (!id) {
      return { error: 'Escolha uma coleção válida.' };
    }
    values.collection_id = id;
  }
  if (partial) {
    if (Object.keys(values).length === 0) {
      return { error: 'Nenhum campo para atualizar.' };
    }
    return { values };
  }
  if (values.url === undefined) {
    return { error: 'Informe o endereço do link.' };
  }
  if (values.title === undefined) {
    return { error: 'Informe um título para o link.' };
  }
  if (values.collection_id === undefined) {
    return { error: 'Escolha uma coleção.' };
  }
  values.summary ??= '';
  values.status ??= 'Para Ler';
  return { values };
}

export function validateCollectionInput(body, { partial = false } = {}) {
  const values = {};
  if (body.name !== undefined) {
    const result = validateCollectionName(body.name);
    if (result.error) {
      return { error: result.error };
    }
    values.name = result.value;
  }
  if (body.is_public !== undefined) {
    if (typeof body.is_public !== 'boolean') {
      return { error: 'O campo is_public precisa ser verdadeiro ou falso.' };
    }
    values.is_public = body.is_public ? 1 : 0;
  }
  if (partial) {
    if (Object.keys(values).length === 0) {
      return { error: 'Nenhum campo para atualizar.' };
    }
    return { values };
  }
  if (values.name === undefined) {
    return { error: 'Informe um nome para a coleção.' };
  }
  values.is_public ??= 0;
  return { values };
}
