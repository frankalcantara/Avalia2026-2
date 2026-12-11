import { json } from '../_lib/shared.js';

// Public, read-only diagnostic: no data is created and no cookie is trusted.
export async function onRequestGet({env}) {
  try {
    if (!env.DB) throw new Error('Banco não configurado');
    await env.DB.prepare('SELECT 1 AS ok').first();
    return json({ok:true, d1Connected:true});
  } catch {
    return json({ok:false, d1Connected:false},503);
  }
}
