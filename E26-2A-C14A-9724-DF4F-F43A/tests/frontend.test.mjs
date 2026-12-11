import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

class Element {
  constructor(tag) { this.tagName = tag; this.children = []; this.style = {}; this._text = ''; }
  set textContent(value) { this._text = String(value); this.children = []; }
  get textContent() { return this._text + this.children.map(child => child.textContent).join(''); }
  get childElementCount() { return this.children.length; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this._text = ''; this.children = children; }
  setAttribute(name, value) { this[name] = value; }
}
function all(element) { return [element, ...element.children.flatMap(all)]; }

test('renderização DOM mantém HTML malicioso como texto e exclui links javascript', () => {
  const preview = new Element('article');
  const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const context = vm.createContext({
    structuredClone, URL,
    document: { querySelector: () => preview, createElement: tag => new Element(tag) },
    window: { addEventListener() {} },
  });
  // Suppress only application boot; exercise the production render function.
  vm.runInContext(source.replace(/init\(\);\s*$/, '') + '\nglobalThis.testRender = data => { resume=normalize(data);render(); };', context);
  context.testRender({ fullName: '<img src=x onerror=alert(1)>', summary: '<script>alert(2)</script>', github: 'javascript:alert(3)', website: 'https://usuario:segredo@example.com', projects: [{ name: '<b>Projeto</b>', description: 'Texto', url: 'data:text/html,x' }], theme: 'modern' });
  assert.ok(preview.textContent.includes('<img src=x onerror=alert(1)>'));
  assert.ok(preview.textContent.includes('<script>alert(2)</script>'));
  assert.equal(all(preview).filter(x => ['script', 'img', 'b'].includes(x.tagName)).length, 0);
  assert.equal(all(preview).filter(x => x.tagName === 'a').length, 0);
  context.testRender({ fullName: 'Ana', github: 'https://github.com/example', theme: 'minimal' });
  assert.equal(preview.className, 'resume theme-minimal');
  const link = all(preview).find(x => x.tagName === 'a');
  assert.equal(link.href, 'https://github.com/example');
  assert.equal(link.rel, 'noopener noreferrer');
});

test('entrega possui três temas, impressão A4 e chave no rodapé', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  for (const theme of ['classic', 'modern', 'minimal']) {
    assert.ok(html.includes(`data-theme="${theme}"`));
    assert.ok(css.includes(`.theme-${theme}`));
  }
  assert.match(css, /@media print/);
  assert.match(css, /@page\s*\{size:A4/);
  assert.match(html, /<footer[^>]*>[\s\S]*E26-2A-C14A-9724-DF4F-F43A[\s\S]*<\/footer>/);
  assert.match(html, /lang="pt-BR"/);
  assert.ok(!/react|vue\.js|angular|svelte/i.test(html));
});

function applicationContext(selectors, extras = {}) {
  const source = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const context = vm.createContext({
    structuredClone, URL, URLSearchParams, AbortSignal,
    document: { querySelector: name => selectors[name], querySelectorAll: () => [], body: { classList: { add() {} } }, createElement: tag => new Element(tag) },
    window: { addEventListener() {} }, location: { search: '' }, ...extras,
  });
  vm.runInContext(source.replace(/init\(\);\s*$/, ''), context);
  return context;
}
function control() { return { disabled: false, textContent: '', addEventListener() {}, setAttribute() {}, classList: { toggle() {} } }; }

test('Validação abre seção recolhida antes de apresentar erro nativo', () => {
  const form = { elements: [], reportValidity() { assert.equal(details.open, true); return false; } };
  const details = { tagName: 'DETAILS', open: false, parentElement: form };
  form.elements.push({ willValidate: true, validity: { valid: false }, parentElement: { tagName: 'LABEL', parentElement: details } });
  const context = applicationContext({ '#resumeForm': form });
  assert.equal(vm.runInContext('validateForm()', context), false);
});

test('Inicialização mantém editor bloqueado enquanto verifica sessão e libera após resposta', async () => {
  const selectors = Object.fromEntries(['#resumeFields', '#printButton', '#shareButton', '#skillsInput', '#publishedInput', '#saveState'].map(name => [name, control()]));
  selectors['#resumeForm'] = { elements: { namedItem: () => control() }, addEventListener() {}, setAttribute() {} };
  let resolveSession;
  const sessionResponse = new Promise(resolve => { resolveSession = resolve; });
  const context = applicationContext(selectors, { fetch: () => sessionResponse });
  // Rendering is covered separately; retain actual boot and loading transitions.
  vm.runInContext('mountFields=()=>{}', context);
  const pending = vm.runInContext('init()', context);
  assert.equal(selectors['#resumeFields'].disabled, true);
  assert.equal(selectors['#printButton'].disabled, true);
  resolveSession({ ok: true, json: async () => ({ user: null }) });
  await pending;
  assert.equal(selectors['#resumeFields'].disabled, false);
  assert.equal(selectors['#printButton'].disabled, false);
  assert.equal(selectors['#saveState'].textContent, 'Exemplo · não salvo');
});

test('Salvar aplica normalização do servidor sem apagar edições feitas durante a requisição', async () => {
  for (const editDuringRequest of [false, true]) {
    const selectors = Object.fromEntries(['#saveButton', '#saveState', '#message'].map(name => [name, control()]));
    selectors['#resumeForm'] = { elements: [], reportValidity: () => true };
    let resolveSave;
    const saveResponse = new Promise(resolve => { resolveSave = resolve; });
    const context = applicationContext(selectors, { fetch: () => saveResponse });
    vm.runInContext("mountFields=()=>{};user={user_id:'123456789'};resume=normalize({fullName:'  Ana  '});dirty=true", context);
    context.event = { preventDefault() {} };
    const pending = vm.runInContext('save(event)', context);
    if (editDuringRequest) vm.runInContext("resume.fullName='Alteração posterior';revision++;dirty=true", context);
    resolveSave({ ok: true, json: async () => ({ resume: { fullName: 'Ana', published: false } }) });
    await pending;
    assert.equal(vm.runInContext('resume.fullName', context), editDuringRequest ? 'Alteração posterior' : 'Ana');
    assert.equal(vm.runInContext('dirty', context), editDuringRequest);
    assert.equal(selectors['#saveButton'].disabled, false);
  }
});
