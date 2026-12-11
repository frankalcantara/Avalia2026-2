import { json } from './shared.js';
export const ATTRIBUTES = ['strength','dexterity','constitution','intelligence','wisdom','charisma'];
export function validId(value) { return /^\d{1,12}$/.test(String(value || '')) && Number(value) > 0 && Number.isSafeInteger(Number(value)); }
export function formatCharacter(row) { return { id:row.id, name:row.name, class_name:row.class_name, attributes:Object.fromEntries(ATTRIBUTES.map(k=>[k,row[k]])), created_at:row.created_at, updated_at:row.updated_at }; }
export async function input(request) {
 if (!(request.headers.get('Content-Type') || '').toLowerCase().startsWith('application/json')) return {error:json({error:'Envie dados em JSON.'},415)};
 try { return {body:await request.json()}; } catch { return {error:json({error:'JSON inválido.'},400)}; }
}
export function validateCharacter(body) {
 if (!body || typeof body !== 'object' || typeof body.name !== 'string' || !body.name.trim() || [...body.name.trim()].length > 80 || typeof body.class_name !== 'string' || !body.class_name.trim() || [...body.class_name.trim()].length > 60) return null;
 const attributes = body.attributes;
 if (!attributes || typeof attributes !== 'object' || !ATTRIBUTES.every(k=>Number.isInteger(attributes[k]) && attributes[k] >= 1 && attributes[k] <= 30)) return null;
 return {name:body.name.trim(),class_name:body.class_name.trim(),attributes};
}
