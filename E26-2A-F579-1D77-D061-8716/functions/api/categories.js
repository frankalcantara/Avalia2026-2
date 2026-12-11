import { jsonResponse } from "../_lib/auth.js";

export async function onRequestGet({ env }) {
  if (!env.DB) {
    return jsonResponse({ error: "Banco D1 não configurado" }, 500);
  }
  const { results } = await env.DB.prepare(
    `SELECT category, COUNT(*) AS total_questions
     FROM questions
     GROUP BY category
     ORDER BY category ASC`
  ).all();
  return jsonResponse({ categories: results || [] });
}
