'use strict';
const $ = (selector) => document.querySelector(selector);
const themes = ['classic', 'modern', 'minimal'];
const scalarFields = ['fullName', 'headline', 'email', 'phone', 'location', 'summary', 'website', 'github'];
const example = {
  fullName: 'Alex Silva', headline: 'Estudante de desenvolvimento de software',
  email: 'alex@exemplo.com', phone: '', location: 'São Paulo, SP', website: '', github: 'https://github.com',
  summary: 'Exemplo fictício de currículo. Tenho interesse em criar experiências digitais acessíveis e transformar o que aprendo em projetos práticos. Busco minha primeira oportunidade em desenvolvimento.',
  theme: 'modern', published: false,
  education: [{ course: 'Engenharia de Software', institution: 'Universidade Exemplo', start: '2026', end: 'Em andamento' }],
  experience: [],
  projects: [{ name: 'Biblioteca de estudos', description: 'Projeto acadêmico de catálogo de livros com busca, filtros e organização por assunto. Desenvolvido com HTML, CSS e JavaScript.', url: 'https://github.com' }],
  skills: ['HTML5', 'CSS3', 'JavaScript', 'Git', 'SQL']
};
const emptyResume = {fullName:'', headline:'', email:'', phone:'', location:'', summary:'', website:'', github:'', theme:'modern', published:false, education:[], experience:[], projects:[], skills:[]};
const schemas = {
  education: [['course','Curso',160],['institution','Instituição',160],['start','Início',40],['end','Conclusão / previsão',40]],
  experience: [['role','Cargo / atuação',120],['company','Organização',120],['start','Início',40],['end','Término',40],['description','Atividades e resultados',2000,'textarea']],
  projects: [['name','Nome do projeto',160],['description','O que você desenvolveu?',2000,'textarea'],['url','Repositório ou demonstração',500,'url']]
};
let resume = structuredClone(example), user = null, csrfToken = '', dirty = false, savedPublished = false, publicMode = false, saving = false, revision = 0;
function tell(text, error=false) { const box=$('#message'); box.textContent=text; box.classList.toggle('error',error); box.hidden=false; }
function node(tag, text, cls) { const element=document.createElement(tag); if(text!==undefined)element.textContent=text; if(cls)element.className=cls; return element; }
function safeUrl(value) { try { const url=new URL(value); return ['https:','http:'].includes(url.protocol)&&!url.username&&!url.password ? url.href : ''; } catch { return ''; } }
function anchor(label, value) { const url=safeUrl(value); if(!url)return null; const link=node('a',label); link.href=url; link.target='_blank'; link.rel='noopener noreferrer'; return link; }
function normalize(data) { const result={...structuredClone(emptyResume),...data}; for(const key of ['education','experience','projects','skills'])if(!Array.isArray(result[key]))result[key]=[]; if(!themes.includes(result.theme))result.theme='modern'; return result; }
function markDirty() { dirty=true; revision++; $('#saveState').textContent=user?'Alterações não salvas':'Exemplo · não salvo'; }
function setLoading(loading) {
  $('#resumeFields').disabled=loading;
  $('#resumeForm').setAttribute('aria-busy',String(loading));
  document.querySelectorAll('[data-theme]').forEach(button=>{button.disabled=loading;});
  $('#printButton').disabled=loading;
  $('#shareButton').disabled=loading;
}
function validateSkills() {
  $('#skillsInput').setCustomValidity(resume.skills.length>50?'Use até 50 habilidades.':resume.skills.some(skill=>skill.length>80)?'Cada habilidade deve ter até 80 caracteres.':'');
}
function validateForm() {
  const form=$('#resumeForm');
  const invalid=Array.from(form.elements).filter(control=>control.willValidate&&!control.validity.valid);
  invalid.forEach(control=>{let parent=control.parentElement;while(parent&&parent!==form){if(parent.tagName==='DETAILS')parent.open=true;parent=parent.parentElement;}});
  return form.reportValidity();
}
function mountFields() {
  for(const field of scalarFields) $('#resumeForm').elements.namedItem(field).value=resume[field] || '';
  $('#skillsInput').value=resume.skills.join(', '); validateSkills(); $('#publishedInput').checked=Boolean(resume.published);
  for(const group of Object.keys(schemas)) mountRepeater(group);
  refreshTheme(); render();
}
function mountRepeater(group) {
  const list=$('#'+group+'List'); list.replaceChildren();
  resume[group].forEach((entry,index)=>{
    const card=node('div',undefined,'repeat-card'); const heading=node('div',undefined,'repeat-heading');
    heading.append(node('span',group==='projects'?'PROJETO':group==='education'?'FORMAÇÃO':'EXPERIÊNCIA'));
    const remove=node('button','Remover','remove-button'); remove.type='button'; remove.setAttribute('aria-label','Remover '+(entry.name||entry.course||entry.role||'item'));
    remove.addEventListener('click',()=>{resume[group].splice(index,1);markDirty();mountRepeater(group);render();}); heading.append(remove); card.append(heading);
    const fields=node('div',undefined,'fields');
    for(const [key,label,max,type] of schemas[group]) {
      const holder=node('label',label, ['description','url','course','institution','name'].includes(key)?'full':'');
      const control=document.createElement(type==='textarea'?'textarea':'input');
      control.id=group+'-'+index+'-'+key; control.required=['role','course','name'].includes(key); control.maxLength=max; control.value=entry[key]||'';
      if(type==='textarea')control.rows=3; else control.type=type==='url'?'url':'text';
      if(key==='start') control.placeholder='Ex.: 2026';
      if(key==='end')control.placeholder='Ex.: Em andamento';
      if(type==='url')control.placeholder='https://github.com/...';
      control.addEventListener('input',()=>{entry[key]=control.value;markDirty();render();});holder.append(control);fields.append(holder);
    }
    card.append(fields);list.append(card);
  });
}
function refreshTheme() {
  document.querySelectorAll('[data-theme]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.theme===resume.theme)));
}
function section(title, entries, build) { if(!entries.length)return null; const result=node('section',undefined,'cv-section');result.append(node('h2',title));entries.forEach(entry=>result.append(build(entry)));return result; }
function item(title, subtitle, description) { const block=node('div',undefined,'cv-item');block.append(node('h3',title||'Título a preencher'));if(subtitle)block.append(node('div',subtitle,'cv-meta'));if(description)block.append(node('p',description));return block; }
function render() {
  const paper=$('#resumePreview');paper.className='resume theme-'+resume.theme;paper.replaceChildren();
  const header=node('header',undefined,'cv-header');header.append(node('h1',resume.fullName||'Seu nome'),node('p',resume.headline||'Sua área de atuação','cv-headline'));
  const contact=node('div',undefined,'cv-contact');
  [resume.email,resume.phone,resume.location].filter(Boolean).forEach(value=>contact.append(node('span',value)));
  for(const [label,key] of [['GitHub','github'],['Site / LinkedIn','website']]) { const link=anchor(label,resume[key]);if(link)contact.append(link); }
  header.append(contact);paper.append(header);
  if(resume.summary){const summary=node('section',undefined,'cv-section cv-summary');summary.append(node('h2','Perfil'),node('p',resume.summary));paper.append(summary);}
  const layout=node('div',undefined,'cv-layout'), aside=node('div',undefined,'cv-aside'), content=node('div',undefined,'cv-main');
  const education=section('Formação',resume.education,e=>item(e.course,[e.institution,[e.start,e.end].filter(Boolean).join(' — ')].filter(Boolean).join(' · ')));
  if(education)aside.append(education);
  if(resume.skills.length){const skills=node('section',undefined,'cv-section');skills.append(node('h2','Habilidades'));const badges=node('div',undefined,'cv-skills');resume.skills.forEach(skill=>badges.append(node('span',skill,'cv-skill')));skills.append(badges);aside.append(skills);}
  const experience=section('Experiência',resume.experience,e=>item(e.role,[e.company,[e.start,e.end].filter(Boolean).join(' — ')].filter(Boolean).join(' · '),e.description));
  if(experience)content.append(experience);
  const projects=section('Projetos',resume.projects,e=>{const block=item(e.name,'',e.description);const link=anchor('Ver projeto',e.url);if(link)block.append(link);return block;});
  if(projects)content.append(projects);
  if(!aside.childElementCount||!content.childElementCount){layout.style.gridTemplateColumns='1fr';layout.className+=' single-column';}
  if(aside.childElementCount)layout.append(aside);if(content.childElementCount)layout.append(content);paper.append(layout);
}
async function api(path, options={}) {
  let response;
  try { response=await fetch(path,{credentials:'same-origin',signal:AbortSignal.timeout(15000),...options,headers:{'Accept':'application/json',...options.headers}}); } catch { throw new Error('Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.'); }
  const body=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(body.message||body.error||'Não foi possível concluir esta ação.');return body;
}
function setAccount() {
  const account=$('#account');account.replaceChildren();const box=node('div',undefined,'account-user');
  const avatar=user.avatar||user.avatar_url||user.avatarUrl;
  if(avatar&&safeUrl(avatar)&&new URL(avatar).hostname==='cdn.discordapp.com'){const image=node('img');image.src=avatar;image.alt='';box.append(image);}
  box.append(node('span',user.global_name||user.username||user.name||'Conectado ao Discord'));
  const logout=node('button','Sair','text-button');logout.type='button';logout.addEventListener('click',async()=>{if(dirty&&!window.confirm('Há alterações não salvas. Deseja sair?'))return;try{await api('/api/logout',{method:'POST',headers:{'X-CSRF-Token':csrfToken}});dirty=false;location.assign('/');}catch(error){tell(error.message,true);}});box.append(logout);account.append(box);
  $('#demoNotice').hidden=true;$('#modeBadge').textContent='SEU CURRÍCULO';
}
async function save(event) {
  event.preventDefault();if(saving)return;
  if(!user){tell('Entre com o Discord para criar seu currículo e salvar no banco. As alterações no exemplo são apenas uma demonstração.');return;}
  if(!validateForm())return;
  const snapshot=structuredClone(resume), savedRevision=revision;saving=true;$('#saveButton').disabled=true;$('#saveButton').textContent='Salvando…';
  try { const result=await api('/api/resume',{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':csrfToken},body:JSON.stringify(snapshot)});const savedResume=normalize(result.resume||snapshot);savedPublished=Boolean(savedResume.published);
    if(revision===savedRevision){resume=savedResume;mountFields();dirty=false;$('#saveState').textContent='Todas as alterações salvas';}else $('#saveState').textContent='Novas alterações não salvas';
    tell(savedPublished?'Currículo salvo e disponível pelo link público.':'Currículo salvo. Ele permanece privado até você ativar a publicação e salvar.');
  }catch(error){tell(error.message,true);$('#saveState').textContent='Falha ao salvar · tente novamente';}finally{saving=false;$('#saveButton').disabled=false;$('#saveButton').textContent='Salvar currículo';}
}
async function share() {
  if(!publicMode&&(!user||!savedPublished)){tell('Entre com Discord, marque “Tornar meu currículo público” e salve para gerar seu link.');return;}
  const id=publicMode?new URLSearchParams(location.search).get('user'):(user.user_id||user.id);
  if(!id){tell('Não foi possível identificar o perfil para compartilhar.',true);return;}
  const url=new URL('/',location.origin);url.searchParams.set('user',id);
  try{await navigator.clipboard.writeText(url.href);tell(dirty?'Link copiado. Ele mostra a última versão salva; salve suas alterações para atualizá-lo.':'Link público copiado!');}
  catch{tell('Seu link público: '+url.href);}
}
async function init() {
  const params=new URLSearchParams(location.search), id=params.get('user');
  setLoading(true);
  $('#printButton').addEventListener('click',()=>window.print());$('#shareButton').addEventListener('click',share);
  if(params.has('user')){publicMode=true;document.body.classList.add('public-view');$('#resumePreview').textContent='Carregando currículo…';
    try{const data=await api('/api/resume?user='+encodeURIComponent(id||''));resume=normalize(data.resume||data);document.title=(resume.fullName||'Currículo')+' — Trajetória';render();$('#printButton').disabled=false;$('#shareButton').disabled=false;}
    catch(error){$('#resumePreview').replaceChildren(node('h1','Currículo indisponível'),node('p','Este perfil não foi publicado ou o link está incorreto.'));tell(error.message,true);$('#printButton').hidden=true;$('#shareButton').hidden=true;}return;
  }
  mountFields();
  $('#saveState').textContent='Verificando sua sessão…';
  scalarFields.forEach(field=>$('#resumeForm').elements.namedItem(field).addEventListener('input',event=>{resume[field]=event.target.value;markDirty();render();}));
  $('#skillsInput').addEventListener('input',event=>{resume.skills=event.target.value.split(',').map(s=>s.trim()).filter(Boolean);validateSkills();markDirty();render();});
  $('#publishedInput').addEventListener('change',event=>{resume.published=event.target.checked;markDirty();});
  document.querySelectorAll('[data-add]').forEach(button=>button.addEventListener('click',()=>{const group=button.dataset.add;if(resume[group].length>=20){tell('Limite de 20 itens por seção.',true);return;}resume[group].push(Object.fromEntries(schemas[group].map(([key])=>[key,''])));markDirty();mountRepeater(group);render();const cards=$('#'+group+'List').children;cards[cards.length-1].querySelector('input,textarea')?.focus();}));
  document.querySelectorAll('[data-theme]').forEach(button=>button.addEventListener('click',()=>{resume.theme=button.dataset.theme;markDirty();refreshTheme();render();}));
  $('#resumeForm').addEventListener('submit',save);
  try{const data=await api('/api/me');if(data.user){user=data.user;csrfToken=data.csrfToken;resume=normalize(data.resume||{...emptyResume,fullName:user.global_name||user.username||user.name||''});savedPublished=Boolean(resume.published);setAccount();mountFields();$('#saveState').textContent=data.updatedAt?'Última versão salva':'Pronto para começar';}else $('#saveState').textContent='Exemplo · não salvo';}
  catch(error){tell('Modo de demonstração. '+error.message,true);}
  finally{setLoading(false);if(!user)$('#saveState').textContent='Exemplo · não salvo';}
  if(params.has('error')||params.has('auth_error'))tell('Não foi possível concluir o login pelo Discord. Tente novamente.',true);
}
window.addEventListener('beforeunload',event=>{if(user&&dirty){event.preventDefault();event.returnValue='';}});
init();
