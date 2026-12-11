import test from 'node:test';
import assert from 'node:assert/strict';
import { validateResume, emptyResume } from '../functions/_lib/resume.js';
import { sign, verify, hash, randomToken, cookie, session, csrf } from '../functions/_lib/security.js';
import { createD1 } from './d1.mjs';

const env = { SESSION_SECRET: 'local-test-secret-with-at-least-thirty-two-characters' };
const valid = () => ({ ...emptyResume('Ana Exemplo'), email: 'ana@example.com', projects: [{ name: 'Portfólio', description: 'Projeto de estudo', url: 'https://example.com' }] });

test('valida currículo e elimina tentativa de definir o proprietário pelo payload', () => {
  const input = valid();
  input.user_id = 'outro-aluno';
  input.fullName = '  Ana Exemplo  ';
  input.skills = ['JavaScript', 'JavaScript', 'CSS'];
  const result = validateResume(input);
  assert.equal(result.fullName, 'Ana Exemplo');
  assert.deepEqual(result.skills, ['JavaScript', 'CSS']);
  assert.equal(result.user_id, undefined);
});

test('rejeita campos, listas, email e tema inválidos no servidor', () => {
  for (const patch of [
    { fullName: '' }, { fullName: 'a'.repeat(121) }, { email: 'inválido' },
    { theme: 'malicioso' }, { published: 'true' }, { skills: ['x'.repeat(81)] },
    { skills: Array(51).fill('JS') }, { experience: Array(21).fill({}) },
    { projects: [null] }, { summary: '\u0000' },
  ]) assert.throws(() => validateResume({ ...valid(), ...patch }), JSON.stringify(patch));
  assert.throws(() => validateResume(null));
  assert.throws(() => validateResume([]));
});

test('rejeita javascript, data, credenciais e URLs relativas em links', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,x', '/relativa', 'https://user:secret@example.com', 'ftp://example.com']) {
    assert.throws(() => validateResume({ ...valid(), website: url }));
    assert.throws(() => validateResume({ ...valid(), projects: [{ name: 'X', description: '', url }] }));
  }
});

test('sessões HMAC rejeitam falsificação e cookies possuem flags de segurança', async () => {
  const token = randomToken();
  assert.match(token, /^[a-f0-9]{64}$/);
  const signed = await sign(token, env);
  assert.equal(await verify(signed, env), token);
  assert.equal(await verify(signed.replace(/^./, token[0] === 'a' ? 'b' : 'a'), env), null);
  assert.equal(await verify(token, env), null);
  const header = cookie(new Request('https://curriculo.example/'), 'portfolio_session', signed, 3600);
  for (const flag of ['HttpOnly', 'SameSite=Lax', 'Secure', 'Path=/']) assert.ok(header.includes(flag));
});

test('SQLite real: sessão depende de hash, validade e vínculo com usuário', async () => {
  const DB = createD1();
  try {
    const token = randomToken();
    const signed = await sign(token, env);
    await DB.prepare('INSERT INTO discord_users(user_id,username,avatar) VALUES(?,?,?)').bind('123', 'ana', 'https://example.com/a.png').run();
    await DB.prepare('INSERT INTO sessions(token_hash,user_id,csrf_token,expires_at) VALUES(?,?,?,?)').bind(await hash(token), '123', 'csrf', Date.now() + 10000).run();
    const request = new Request('https://curriculo.example/api/me', { headers: { Cookie: `portfolio_session=${signed}` } });
    assert.equal((await session(request, { ...env, DB })).user_id, '123');
    await DB.prepare('UPDATE sessions SET expires_at=0').run();
    assert.equal(await session(request, { ...env, DB }), null);
    assert.equal(await session(new Request('https://curriculo.example/api/me', { headers: { Cookie: 'portfolio_session=forjado' } }), { ...env, DB }), null);
  } finally { DB.close(); }
});

test('CSRF exige origem exata e token de sessão simultaneamente', () => {
  const request = headers => new Request('https://curriculo.example/api/resume', { method: 'PUT', headers });
  const auth = { csrf_token: 'token-correto' };
  assert.equal(csrf(request({ Origin: 'https://curriculo.example', 'X-CSRF-Token': 'token-correto' }), auth), true);
  assert.equal(csrf(request({ Origin: 'https://atacante.example', 'X-CSRF-Token': 'token-correto' }), auth), false);
  assert.equal(csrf(request({ Origin: 'https://curriculo.example', 'X-CSRF-Token': 'errado' }), auth), false);
  assert.equal(csrf(request({}), auth), false);
});

test('URLs Unicode são normalizadas de forma estável e não excedem o limite persistido', () => {
  const input = { ...valid(), website: 'https://example.com/ação' };
  const once = validateResume(input);
  assert.deepEqual(validateResume(once), once);
  assert.equal(once.website, 'https://example.com/a%C3%A7%C3%A3o');
  assert.throws(() => validateResume({ ...valid(), website: 'https://example.com/' + 'ç'.repeat(100) }));
});
