export async function onRequest(context) {
  try {
    return await context.next();
  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ error: 'Erro interno. Tente novamente em instantes.' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
}
