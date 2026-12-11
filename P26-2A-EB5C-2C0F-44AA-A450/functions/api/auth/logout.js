export async function onRequestPost() {
  return Response.json({ ok: true }, { headers: { "Set-Cookie": "sudoku_session=; Path=/; Max-Age=0" } });
}
