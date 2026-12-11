import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluate, calcStats } from '../functions/lib/util.js';
import { WORDS } from '../functions/lib/words.js';

test('letra repetida não ganha amarelo extra', () =>
  assert.deepEqual(evaluate('AAAAA', 'CASAL'), ['absent', 'correct', 'absent', 'correct', 'absent']));
test('correta, presente e ausente', () =>
  assert.deepEqual(evaluate('TOTAL', 'TERMO'), ['correct', 'present', 'absent', 'absent', 'absent']));
test('lista de palavras: 5 letras A-Z, sem repetidas', () => {
  assert.ok(WORDS.every(w => /^[A-Z]{5}$/.test(w)));
  assert.equal(new Set(WORDS).size, WORDS.length);
});
test('streak e distribuição', () => {
  const s = calcStats([{ day: '2026-12-06', status: 'won', attempts: 3 }, { day: '2026-12-07', status: 'won', attempts: 4 }, { day: '2026-12-08', status: 'won', attempts: 3 }], '2026-12-08');
  assert.deepEqual([s.streak, s.best, s.won], [3, 3, 3]);
  assert.deepEqual(s.dist, [0, 0, 2, 1, 0, 0]);
});
test('derrota quebra a sequência', () => {
  const s = calcStats([{ day: '2026-12-05', status: 'won', attempts: 2 }, { day: '2026-12-06', status: 'lost', attempts: 6 }, { day: '2026-12-07', status: 'won', attempts: 5 }], '2026-12-08');
  assert.deepEqual([s.streak, s.best], [1, 1]);
});
