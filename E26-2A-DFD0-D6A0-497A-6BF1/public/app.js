const $ = selector => document.querySelector(selector);
const attrNames = {strength:'Força',dexterity:'Destreza',constitution:'Constituição',intelligence:'Inteligência',wisdom:'Sabedoria',charisma:'Carisma'};
const shortNames = {strength:'FOR',dexterity:'DES',constitution:'CON',intelligence:'INT',wisdom:'SAB',charisma:'CAR'};
const state = {user:null,characters:[],editing:null};
const form = $('#character-form');
const dialog = $('#character-dialog');
const diceForm = $('#roll-form');
const modifier = n => Math.floor((Number(n)-10)/2);
const signed = n => n >= 0 ? '+' + n : String(n);
function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined && text !== null) node.textContent = String(text);
  if (className) node.className = className;
  return node;
}
async function api(path, options={}) {
  const init = {...options, headers:{...(options.headers||{})}};
  if (init.body && typeof init.body !== 'string') {init.headers['Content-Type']='application/json';init.body=JSON.stringify(init.body);}
  const res = await fetch(path,init);
  let data = {};
  try {data = await res.json();} catch {if (!res.ok) throw new Error('Não foi possível completar a solicitação.');}
  if (!res.ok) throw new Error(data.error || 'Não foi possível completar a solicitação.');
  return data;
}
function showNotice(message) { const notice=$('#notice'); notice.textContent=message; notice.hidden=!message; }
function setBusy(button,busy,label) {button.disabled=busy; button.textContent=busy?'Aguarde...':label;}
function renderAccount() {
  const box = $('#account'); box.replaceChildren();
  if(!state.user) { const a=el('a','Entrar com Discord ↗','button button-light'); a.href='/api/auth/discord';box.append(a);return;}
  if(state.user.avatar) {const img=el('img');img.src=state.user.avatar;img.alt='';box.append(img);}
  const identity=el('span',null,'identity'); identity.append(el('b',state.user.username),el('small','ID: '+state.user.id));box.append(identity);
  const logout=el('button','Sair','button button-outline');logout.type='button';logout.style.color='#fff';
  logout.addEventListener('click',async()=>{ try {await api('/api/auth/logout',{method:'POST'});window.location.href='/';}catch(e){showNotice(e.message);} });box.append(logout);
}
function renderCharacters() {
  const list=$('#character-list');list.replaceChildren();
  $('#login-note').hidden=Boolean(state.user);
  $('#character-empty').hidden=!state.user||state.characters.length>0;
  $('#new-character').disabled=!state.user;
  const select=$('#roll-character');const selected=select.value;select.replaceChildren(new Option('Selecione uma ficha',''));
  for(const c of state.characters) {
    const card=el('article',null,'character-card');
    card.append(el('div',c.class_name,'character-class'),el('h3',c.name));
    const stats=el('div',null,'stats');
    for(const key of Object.keys(attrNames)){const s=el('div',null,'stat');s.append(el('span',shortNames[key]),el('b',c.attributes[key]),el('small',' '+signed(modifier(c.attributes[key]))));stats.append(s);}
    const actions=el('div',null,'card-actions');
    const edit=el('button','Editar','button button-outline');edit.type='button';edit.addEventListener('click',()=>openCharacter(c));
    const del=el('button','Excluir','button button-outline');del.type='button';del.addEventListener('click',()=>removeCharacter(c));
    actions.append(edit,del);card.append(stats,actions);list.append(card);
    select.add(new Option(c.name,String(c.id)));
  }
  if([...select.options].some(o=>o.value===selected)) select.value=selected;
  $('#roll-button').disabled=!state.user||state.characters.length===0;
}
function openCharacter(character=null) {
  if(!state.user){showNotice('Entre com o Discord para criar uma ficha.');return;}
  state.editing=character?.id ?? null;form.reset();$('#character-message').textContent='';
  $('#dialog-title').textContent=character?'Editar ficha':'Nova ficha';
  if(character){form.elements.name.value=character.name;form.elements.class_name.value=character.class_name;for(const key of Object.keys(attrNames))form.elements[key].value=character.attributes[key];}
  refreshModifiers();dialog.showModal();form.elements.name.focus();
}
function refreshModifiers(){for(const key of Object.keys(attrNames)){const input=form.elements[key];const node=document.querySelector('[data-modifier="'+key+'"]');node.textContent=input.value===''?'Informe um valor':'Modificador '+signed(modifier(input.value));}}
async function loadCharacters() {
  if(!state.user){state.characters=[];renderCharacters();return;}
  try {const data=await api('/api/characters');state.characters=data.characters||[];renderCharacters();}
  catch(e){showNotice('Não foi possível carregar as fichas: '+e.message);}
}
async function removeCharacter(character) {
  if(!confirm('Excluir a ficha de '+character.name+'? Esta ação não pode ser desfeita.'))return;
  try{await api('/api/characters/'+encodeURIComponent(character.id),{method:'DELETE'});await loadCharacters();showNotice('Ficha excluída.');}
  catch(e){showNotice(e.message);}
}
function formatDate(raw){const d=new Date(raw);return Number.isNaN(d.getTime())?String(raw):new Intl.DateTimeFormat('pt-BR',{dateStyle:'short',timeStyle:'short'}).format(d);}
function renderRolls(rolls){
  const body=$('#history-body');body.replaceChildren();
  $('#history-empty').hidden=rolls.length>0;
  if(!rolls.length) $('#history-empty').textContent='Ainda não há jogadas. A próxima pode ser sua.';
  for(const r of rolls){
    const tr=el('tr');const who=el('td',null,'history-player');who.append(el('span',r.author_name),el('small',r.character_name));
    const roll=el('td');roll.append(el('span','d'+r.die),el('small',r.attribute?' · '+(attrNames[r.attribute]||r.attribute):''));
    const result=el('td');result.append(el('span',r.total,'result'),el('small',' ('+r.value+' '+signed(Number(r.modifier))+')'));
    tr.append(who,roll,result,el('td',formatDate(r.created_at)));body.append(tr);
  }
}
async function loadRolls(){
  try{const data=await api('/api/rolls');renderRolls(data.rolls||[]);}
  catch(e){$('#history-empty').hidden=false;$('#history-empty').textContent='Não foi possível carregar o histórico. '+e.message;}
}
$('#new-character').addEventListener('click',()=>openCharacter());
$('#close-dialog').addEventListener('click',()=>dialog.close());
$('#cancel-dialog').addEventListener('click',()=>dialog.close());
$('#attribute-inputs').addEventListener('input',refreshModifiers);
$('#refresh').addEventListener('click',loadRolls);
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if(!form.reportValidity())return;
  const attributes={};for(const key of Object.keys(attrNames)) attributes[key]=Number(form.elements[key].value);
  const payload={name:form.elements.name.value.trim(),class_name:form.elements.class_name.value.trim(),attributes};
  const btn=$('#save-character');setBusy(btn,true,'Salvar ficha ↗');$('#character-message').textContent='';
  try {await api(state.editing===null?'/api/characters':'/api/characters/'+encodeURIComponent(state.editing),{method:state.editing===null?'POST':'PUT',body:payload});dialog.close();await loadCharacters();showNotice('Ficha salva com sucesso.');}
  catch(e){$('#character-message').textContent=e.message;}
  finally{setBusy(btn,false,'Salvar ficha ↗');}
});
diceForm.addEventListener('submit',async event=>{
  event.preventDefault();if(!diceForm.reportValidity())return;
  const payload={character_id:$('#roll-character').value,die:Number($('#roll-die').value),attribute:$('#roll-attribute').value||null};
  const btn=$('#roll-button');setBusy(btn,true,'Rolar dado ↗');$('#roll-message').textContent='';
  try {const data=await api('/api/rolls',{method:'POST',body:payload});$('#roll-message').textContent='Resultado: '+data.roll.total+' (dado '+data.roll.value+' '+signed(Number(data.roll.modifier))+').';await loadRolls();}
  catch(e){$('#roll-message').textContent=e.message;}
  finally{setBusy(btn,false,'Rolar dado ↗');}
});
async function start(){
  const params=new URLSearchParams(location.search);if(params.has('auth_error'))showNotice('Não foi possível entrar com o Discord. Confira a configuração e tente novamente.');
  try{const data=await api('/api/me');state.user=data.user||null;renderAccount();await loadCharacters();}
  catch(e){renderAccount();renderCharacters();showNotice('Não foi possível verificar a sessão: '+e.message);}
  await loadRolls();
}
start();
