function getUser(request) {
    const cookie = request.headers.get("Cookie") || "";
    const match = cookie.match(/discord_session=([^;]+)/);

    if (!match) return null;

    try {
        return JSON.parse(decodeURIComponent(atob(match[1])));
    } catch {
        return null;
    }
}

export async function onRequestGet({ request, env }) {
    const user = getUser(request);

    if (!user) {
        return Response.json(
            { error: "Faça login com Discord." },
            { status: 401 }
        );
    }

    const score = await env.DB.prepare(
        "SELECT username, wins, losses, draws FROM scores WHERE user_id = ?"
    ).bind(user.userId).first();

    return Response.json(score || {
        username: user.username,
        wins: 0,
        losses: 0,
        draws: 0
    });
}
