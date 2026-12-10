import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseId,
  validateCollectionInput,
  validateLinkInput,
  validateStatus,
  validateSummary,
  validateTitle,
  validateUrl,
} from '../functions/_lib/validate.js';

test('validateUrl aceita http e https e normaliza', () => {
  assert.equal(validateUrl('  https://exemplo.com/a b ').value, 'https://exemplo.com/a%20b');
  assert.equal(validateUrl('http://exemplo.com').value, 'http://exemplo.com/');
});

test('validateUrl recusa esquemas perigosos e textos soltos', () => {
  for (const bad of ['javascript:alert(1)', 'data:text/html,<b>x</b>', 'ftp://exemplo.com', 'file:///etc/passwd', 'exemplo.com', '', '   ', null, undefined, 42]) {
    assert.ok(validateUrl(bad).error, `deveria recusar ${String(bad)}`);
  }
});

test('validateUrl recusa endereço maior que 2048 caracteres', () => {
  assert.ok(validateUrl('https://exemplo.com/' + 'a'.repeat(2100)).error);
});

test('validateTitle exige texto e limita em 150', () => {
  assert.equal(validateTitle('  Compiladores  ').value, 'Compiladores');
  assert.ok(validateTitle('').error);
  assert.ok(validateTitle('a'.repeat(151)).error);
  assert.equal(validateTitle('a'.repeat(150)).value.length, 150);
});

test('validateSummary é opcional e limita em 1000', () => {
  assert.equal(validateSummary(undefined).value, '');
  assert.equal(validateSummary('  ok ').value, 'ok');
  assert.ok(validateSummary('a'.repeat(1001)).error);
  assert.ok(validateSummary(123).error);
});

test('validateStatus aceita só os três status', () => {
  for (const ok of ['Para Ler', 'Lendo', 'Concluído']) {
    assert.equal(validateStatus(ok).value, ok);
  }
  for (const bad of ['para ler', 'Concluido', 'Talvez', '', undefined]) {
    assert.ok(validateStatus(bad).error);
  }
});

test('parseId aceita só inteiros positivos', () => {
  assert.equal(parseId('12'), 12);
  assert.equal(parseId(7), 7);
  for (const bad of ['0', '-1', '1.5', 'abc', '', null, undefined, '99999999999999999999']) {
    assert.equal(parseId(bad), null);
  }
});

test('validateLinkInput na criação aplica padrões e exige campos', () => {
  const ok = validateLinkInput({ url: 'https://exemplo.com', title: 'T', collection_id: 3 });
  assert.deepEqual(ok.values, {
    url: 'https://exemplo.com/',
    title: 'T',
    collection_id: 3,
    summary: '',
    status: 'Para Ler',
  });
  assert.ok(validateLinkInput({ title: 'T', collection_id: 3 }).error);
  assert.ok(validateLinkInput({ url: 'https://exemplo.com', collection_id: 3 }).error);
  assert.ok(validateLinkInput({ url: 'https://exemplo.com', title: 'T' }).error);
  assert.ok(validateLinkInput({ url: 'https://exemplo.com', title: 'T', collection_id: 'x' }).error);
});

test('validateLinkInput parcial só valida o que veio', () => {
  assert.deepEqual(validateLinkInput({ status: 'Lendo' }, { partial: true }).values, { status: 'Lendo' });
  assert.ok(validateLinkInput({}, { partial: true }).error);
  assert.ok(validateLinkInput({ status: 'Nada' }, { partial: true }).error);
});

test('validateCollectionInput trata nome e is_public', () => {
  assert.deepEqual(validateCollectionInput({ name: ' Redes ' }).values, { name: 'Redes', is_public: 0 });
  assert.deepEqual(validateCollectionInput({ name: 'Redes', is_public: true }).values, { name: 'Redes', is_public: 1 });
  assert.ok(validateCollectionInput({ name: 'Redes', is_public: 'true' }).error);
  assert.ok(validateCollectionInput({ name: '' }).error);
  assert.ok(validateCollectionInput({ name: 'a'.repeat(61) }).error);
  assert.deepEqual(validateCollectionInput({ is_public: false }, { partial: true }).values, { is_public: 0 });
  assert.ok(validateCollectionInput({}, { partial: true }).error);
});
