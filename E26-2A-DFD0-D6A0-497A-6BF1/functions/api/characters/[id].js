import { currentUser, json, sameOrigin } from '../../_lib/shared.js';
import { ATTRIBUTES, formatCharacter, input, validId, validateCharacter } from '../../_lib/characters.js';
export async function onRequestPut({request,env,params}) {
 if (!sameOrigin(request)) return json({error:'Origem não permitida.'},403);
 const user=await currentUser(request,env); if (!user) return json({error:'Entre com Discord para editar uma ficha.'},401);
 if (!validId(params.id)) return json({error:'Ficha inválida.'},400);
 const parsed=await input(request); if (parsed.error) return parsed.error;
 const data=validateCharacter(parsed.body); if (!data) return json({error:'Informe nome, classe e atributos inteiros entre 1 e 30.'},400);
 const result=await env.DB.prepare("UPDATE characters SET name=?,class_name=?,strength=?,dexterity=?,constitution=?,intelligence=?,wisdom=?,charisma=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND user_id=?").bind(data.name,data.class_name,...ATTRIBUTES.map(k=>data.attributes[k]),Number(params.id),user.id).run();
 if (!result.meta.changes) return json({error:'Ficha não encontrada.'},404);
 const row=await env.DB.prepare('SELECT * FROM characters WHERE id = ? AND user_id = ?').bind(Number(params.id),user.id).first(); return json({character:formatCharacter(row)});
}
export async function onRequestDelete({request,env,params}) {
 if (!sameOrigin(request)) return json({error:'Origem não permitida.'},403);
 const user=await currentUser(request,env); if (!user) return json({error:'Entre com Discord para excluir uma ficha.'},401);
 if (!validId(params.id)) return json({error:'Ficha inválida.'},400);
 const result=await env.DB.prepare('DELETE FROM characters WHERE id = ? AND user_id = ?').bind(Number(params.id),user.id).run();
 if (!result.meta.changes) return json({error:'Ficha não encontrada.'},404); return json({ok:true});
}
