function getUser(request) {
    const cookie = request.headers.get("Cookie") || "";
    const match = cookie.match(/discord_session=([^;]+)/);

    if (!match) return null;

    try {
        return JSON.parse(
            decodeURIComponent(atob(match[1]))
        );
    } catch {
        return null;
    }
}

function winner(board) {
    const lines = [
        [0,1,2], [3,4,5], [6,7,8],
        [0,3,6], [1,4,7], [2,5,8],
        [0,4,8], [2,4,6]
    ];

    for (const [a,b,c] of lines) {
        if (board[a] !== "." &&
            board[a] === board[b] &&
            board[a] === board[c]) {
            return board[a];
        }
    }

    return board.includes(".") ? null : "draw";
}

function minimax(board, maximizing) {
    const result = winner(board);

    if (result === "O") return 10;
    if (result === "X") return -10;
    if (result === "draw") return 0;

    let best = maximizing ? -Infinity : Infinity;

    for (let i = 0; i < 9; i++) {
        if (board[i] === ".") {
            board[i] = maximizing ? "O" : "X";

            const score = minimax(board, !maximizing);

            board[i] = ".";

            best = maximizing
                ? Math.max(best, score)
                : Math.min(best, score);
        }
    }

    return best;
}

function computerMove(board) {
    let bestScore = -Infinity;
    let position = -1;

    for (let i = 0; i < 9; i++) {
        if (board[i] === ".") {
            board[i] = "O";

            const score = minimax(board, false);

            board[i] = ".";

            if (score > bestScore) {
                bestScore = score;
                position = i;
            }
        }
    }

    if (position !== -1) board[position] = "O";
}

export async function onRequest(context) {
    const { request, env } = context;
    const user = getUser(request);

    if (!user) {
        return Response.json(
            { error: "Faça login com Discord." },
            { status: 401 }
        );
    }

    if (!env.DB) {
        return Response.json(
            { error: "Banco D1 não configurado." },
            { status: 500 }
        );
    }

    if (request.method === "GET") {
        const games = await env.DB.prepare(
            "SELECT * FROM games WHERE player_x = ? ORDER BY created_at DESC"
        ).bind(user.userId).all();

        return Response.json(games.results);
    }

    if (request.method !== "POST") {
        return Response.json(
            { error: "Método não permitido." },
            { status: 405 }
        );
    }

    const data = await request.json();

    if (data.action === "create") {
        const id = crypto.randomUUID();

        await env.DB.prepare(`
            INSERT INTO games
            (id, player_x, board, current_turn, status, mode)
            VALUES (?, ?, '.........', 'X', 'playing', 'ai')
        `).bind(id, user.userId).run();

        return Response.json({ id, board: "........." });
    }

    if (data.action === "move") {
    const game = await env.DB.prepare(
        "SELECT * FROM games WHERE id = ? AND player_x = ?"
    ).bind(data.gameId, user.userId).first();

    if (!game || game.status !== "playing") {
        return Response.json(
            { error: "Partida inválida." },
            { status: 400 }
        );
    }

    if (!Number.isInteger(data.position) ||
        data.position < 0 || data.position > 8) {
        return Response.json(
            { error: "Posição inválida." },
            { status: 400 }
        );
    }

    let board = game.board.split("");

    if (board[data.position] !== "." ||
        game.current_turn !== "X") {
        return Response.json(
            { error: "Jogada inválida." },
            { status: 400 }
        );
    }

    const statements = [];

    board[data.position] = "X";

    statements.push(
        env.DB.prepare(`
            INSERT INTO moves (game_id, player_id, position, mark)
            VALUES (?, ?, ?, 'X')
        `).bind(game.id, user.userId, data.position)
    );

    let result = winner(board);

    if (!result) {
        const previousBoard = board.slice();

        computerMove(board);

        const aiPosition = board.findIndex(
            (cell, index) =>
                previousBoard[index] === "." && cell === "O"
        );

        if (aiPosition !== -1) {
            statements.push(
                env.DB.prepare(`
                    INSERT INTO moves (game_id, player_id, position, mark)
                    VALUES (?, 'ai', ?, 'O')
                `).bind(game.id, aiPosition)
            );
        }

        result = winner(board);
    }

    const status = result ? "finished" : "playing";

    statements.push(
        env.DB.prepare(`
            UPDATE games
            SET board = ?, current_turn = ?,
                status = ?, winner = ?,
                updated_at = CURRENT_TIMESTAMP
            WHERE id = ?
        `).bind(
            board.join(""),
            result ? "" : "X",
            status,
            result === "draw" ? null : result,
            game.id
        )
    );

    if (result) {
        const wins = result === "X" ? 1 : 0;
        const losses = result === "O" ? 1 : 0;
        const draws = result === "draw" ? 1 : 0;

        statements.push(
            env.DB.prepare(`
                INSERT INTO scores
                (user_id, username, wins, losses, draws)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(user_id) DO UPDATE SET
                    username = excluded.username,
                    wins = scores.wins + excluded.wins,
                    losses = scores.losses + excluded.losses,
                    draws = scores.draws + excluded.draws
            `).bind(
                user.userId,
                user.username,
                wins,
                losses,
                draws
            )
        );
    }

    await env.DB.batch(statements);

    return Response.json({
        board: board.join(""),
        result,
        status
    });
}
    
    return Response.json(
        { error: "Ação inválida." },
        { status: 400 }
    );
}