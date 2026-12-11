import test from 'node:test';
import assert from 'node:assert/strict';
import { renderMarkdown as md } from '../public/markdown.js';
import { validate, signSession, readSession } from '../functions/_lib/util.js';

test('converte cabeçalhos, negrito e listas', () => {
  assert.match(md('# Título'), /<h1>Título<\/h1>/);
  assert.match(md('**forte**'), /<strong>forte<\/strong>/);
  assert.match(md('- a\n- b'), /<ul>\n<li>a<\/li>\n<li>b<\/li>\n<\/ul>/);
  assert.match(md('1. a\n2. b'), /<ol>/);
});
test('bloco de código preserva o conteúdo e escapa HTML', () => {
  assert.match(md('```js\n<b>x</b>\n```'), /<pre><code>&lt;b&gt;x&lt;\/b&gt;<\/code><\/pre>/);
});
test('bloqueia XSS e links javascript:', () => {
  const h = md('<script>alert(1)</script> [x](javascript:alert(1))');
  assert.ok(!h.includes('<script>'));
  assert.ok(!h.includes('href="javascript'));
});
test('validate aplica as regras de negócio', () => {
  assert.ok(validate({ title: '  ', content: '' }).error);
  assert.deepEqual(validate({ title: 'A', content: 'x', tags: ['#Cálculo', 'cálculo', 'ia'] }).tags, ['cálculo', 'ia']);
  assert.ok(validate({ title: 'A', tags: ['a b'] }).error);
  assert.ok(validate({ title: 'A', tags: Array.from({ length: 9 }, (_, i) => 't' + i) }).error);
  assert.ok(validate({ title: 'x'.repeat(121) }).error);
});
test('sessão assinada rejeita adulteração e expiração', async () => {
  const req = (t) => new Request('https://x.dev/', { headers: { Cookie: 'session=' + t } });
  const tok = await signSession({ uid: '1', name: 'Ana', exp: Date.now() + 1e5 }, 'segredo');
  assert.equal((await readSession(req(tok), 'segredo')).name, 'Ana');
  assert.equal(await readSession(req(tok.slice(0, -2) + 'xx'), 'segredo'), null);
  assert.equal(await readSession(req(tok), 'outro-segredo'), null);
  assert.equal(await readSession(req(await signSession({ uid: '1', exp: 1 }, 'segredo')), 'segredo'), null);
});
