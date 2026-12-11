import { currentUser, json, sameOrigin } from '../_lib/shared.js';
import { ATTRIBUTES, input, validId } from '../_lib/characters.js';
const DICE=[4,6,8,10,12,20];
// Rejection sampling prevents modulo bias.
function rollDie(sides) {
 const limit=0x100000000-(0x100000000%sides), values=new Uint32Array(1);
 do { crypto.getRandomValues(values); } while(values[0]>=limit);
 return (values[0]%sides)+1;
}
export async function onRequestGet({env}) {
 const {results}=await env.DB.prepare('SELECT id,character_id,character_name,author_id,author_name,die,attribute,value,modifier,total,created_at FROM rolls ORDER BY id DESC LIMIT 100').all();
 return json({rolls:results});
}
export async function onRequestPost({request,env}) {
 if (!sameOrigin(request)) return json({error:'Origem não permitida.'},403);
 const user=await currentUser(request,env); if (!user) return json({error:'Entre com Discord para rolar os dados.'},401);
 const parsed=await input(request); if (parsed.error) return parsed.error;
 const body=parsed.body;
 if (!body || !validId(body.character_id) || !Number.isInteger(body.die) || !DICE.includes(body.die) || !(body.attribute == null || ATTRIBUTES.includes(body.attribute))) return json({error:'Escolha uma ficha, dado e atributo válidos.'},400);
 const character=await env.DB.prepare('SELECT * FROM characters WHERE id = ? AND user_id = ?').bind(Number(body.character_id),user.id).first();
 if (!character) return json({error:'Ficha não encontrada.'},404);
 const attribute=body.attribute || null, modifier=attribute ? Math.floor((character[attribute]-10)/2) : 0, value=rollDie(body.die);
 const result=await env.DB.prepare('INSERT INTO rolls (character_id,character_name,author_id,author_name,die,attribute,value,modifier,total) VALUES (?,?,?,?,?,?,?,?,?)').bind(character.id,character.name,user.id,user.username,body.die,attribute,value,modifier,value+modifier).run();
 const roll=await env.DB.prepare('SELECT id,character_id,character_name,author_id,author_name,die,attribute,value,modifier,total,created_at FROM rolls WHERE id = ?').bind(result.meta.last_row_id).first();
 return json({roll},201);
}
