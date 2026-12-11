export function emptyResume(name='') {
  return {fullName:name,headline:'',email:'',phone:'',location:'',summary:'',website:'',github:'',theme:'modern',published:false,experience:[],education:[],projects:[],skills:[]};
}
export function validateResume(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Currículo inválido.');
  const result={};
  function text(value,name,max,required=false) {
    if (typeof value !== 'string') throw new Error(`${name}: informe um texto.`);
    const clean=value.trim();
    if (clean.length>max || (required && !clean)) throw new Error(`${name}: tamanho inválido (máximo ${max}).`);
    if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(clean)) throw new Error(`${name}: caracteres inválidos.`);
    return clean;
  }
  function link(value,name) {
    const clean=text(value,name,500);
    if (!clean) return clean;
    let url;
    try {url=new URL(clean);} catch {throw new Error(`${name}: URL inválida.`);}
    if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw new Error(`${name}: utilize uma URL http ou https.`);
    if (url.href.length>500) throw new Error(`${name}: URL muito longa após codificação (máximo 500 caracteres).`);
    return url.href;
  }
  for (const [field,max] of Object.entries({fullName:120,headline:160,email:254,phone:40,location:120,summary:4000})) result[field]=text(input[field],field,max,field==='fullName');
  if (result.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.email)) throw new Error('E-mail inválido.');
  result.website=link(input.website,'website');
  result.github=link(input.github,'github');
  if (!['classic','modern','minimal'].includes(input.theme)) throw new Error('Tema inválido.');
  if (typeof input.published !== 'boolean') throw new Error('Publicação inválida.');
  result.theme=input.theme;
  result.published=input.published;
  const schemas={experience:{role:120,company:120,start:40,end:40,description:2000},education:{course:160,institution:160,start:40,end:40},projects:{name:160,description:2000,url:'url'}};
  for (const [field,schema] of Object.entries(schemas)) {
    if (!Array.isArray(input[field]) || input[field].length>20) throw new Error(`${field}: máximo de 20 registros.`);
    result[field]=input[field].map(item=> {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error(`${field}: registro inválido.`);
      return Object.fromEntries(Object.entries(schema).map(([prop,max])=>[prop,max==='url'?link(item[prop],prop):text(item[prop],prop,max,['role','course','name'].includes(prop))]));
    });
  }
  if (!Array.isArray(input.skills) || input.skills.length>50) throw new Error('Máximo de 50 habilidades.');
  result.skills=[...new Set(input.skills.map(value=>text(value,'Habilidade',80,true)))];
  return result;
}
