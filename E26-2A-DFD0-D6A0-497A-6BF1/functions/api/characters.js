import { currentUser, json, sameOrigin } from '../_lib/shared.js';
import { ATTRIBUTES, formatCharacter, input, validateCharacter } from '../_lib/characters.js';
export async function onRequestGet({request,env}) {
 const user=await currentUser(request,env); if (!user) return json({error:'Entre com Discord para acessar suas fichas.'},401);
 const {results}=await env.DB.prepare('SELECT * FROM characters WHERE user_id = ? ORDER BY id DESC LIMIT 100').bind(user.id).all();
 return json({characters:results.map(formatCharacter)});
}
export async function onRequestPost({request,env}) {
 if (!sameOrigin(request)) return json({error:'Origem não permitida.'},403);
 const user=await currentUser(request,env); if (!user) return json({error:'Entre com Discord para criar uma ficha.'},401);
 const parsed=await input(request); if (parsed.error) return parsed.error;
 const data=validateCharacter(parsed.body); if (!data) return json({error:'Informe nome, classe e atributos inteiros entre 1 e 30.'},400);
 const result=await env.DB.prepare('INSERT INTO characters (user_id,name,class_name,strength,dexterity,constitution,intelligence,wisdom,charisma) VALUES (?,?,?,?,?,?,?,?,?)').bind(user.id,data.name,data.class_name,...ATTRIBUTES.map(k=>data.attributes[k])).run();
 const row=await env.DB.prepare('SELECT * FROM characters WHERE id = ? AND user_id = ?').bind(result.meta.last_row_id,user.id).first();
 return json({character:formatCharacter(row)},201);
}
