export async function onRequestGet({ env }) {
    if (!env.DB) {
        return Response.json(
            { error: "Banco não configurado" },
            { status: 500 }
        );
    }

    const ranking = await env.DB.prepare(`
        SELECT username, wins, losses, draws,
               (wins * 3 + draws) AS points
        FROM scores
        ORDER BY points DESC, wins DESC
        LIMIT 10
    `).all();

    return Response.json(ranking.results);
}