const WIN_LINES = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export function checkWinner(board) {
  for (const [a, b, c] of WIN_LINES) {
    if (board[a] !== "-" && board[a] === board[b] && board[a] === board[c]) {
      return { winner: board[a], line: [a, b, c] };
    }
  }
  if (!board.includes("-")) {
    return { winner: "draw", line: [] };
  }
  return { winner: null, line: [] };
}

function minimaxScore(boardStr, depth, isMaximizing, aiSymbol, humanSymbol) {
  const { winner } = checkWinner(boardStr);
  if (winner === aiSymbol) return 10 - depth;
  if (winner === humanSymbol) return depth - 10;
  if (winner === "draw") return 0;

  const chars = boardStr.split("");
  if (isMaximizing) {
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (chars[i] === "-") {
        chars[i] = aiSymbol;
        const score = minimaxScore(chars.join(""), depth + 1, false, aiSymbol, humanSymbol);
        chars[i] = "-";
        if (score > best) best = score;
      }
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (chars[i] === "-") {
        chars[i] = humanSymbol;
        const score = minimaxScore(chars.join(""), depth + 1, true, aiSymbol, humanSymbol);
        chars[i] = "-";
        if (score < best) best = score;
      }
    }
    return best;
  }
}

export function chooseBestMove(boardStr, aiSymbol = "O") {
  const humanSymbol = aiSymbol === "O" ? "X" : "O";
  const chars = boardStr.split("");
  let bestScore = -Infinity;
  let bestIndex = -1;

  for (let i = 0; i < 9; i++) {
    if (chars[i] === "-") {
      chars[i] = aiSymbol;
      const score = minimaxScore(chars.join(""), 0, false, aiSymbol, humanSymbol);
      chars[i] = "-";
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
  }
  return bestIndex;
}

export function getSessionUser(request) {
  const cookieHeader = request.headers.get("Cookie") || "";
  const match = cookieHeader.match(/discord_session=([^;]+)/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(atob(match[1])));
    if (parsed && parsed.userId && parsed.username) {
      return {
        userId: String(parsed.userId),
        username: String(parsed.username),
        avatar: String(parsed.avatar || "https://cdn.discordapp.com/embed/avatars/0.png"),
      };
    }
  } catch {}
  return null;
}

export async function ensureGameSchema(db) {
  await db.batch([
    db.prepare(
      "CREATE TABLE IF NOT EXISTS discord_users (user_id TEXT PRIMARY KEY, username TEXT NOT NULL, avatar TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS ttt_rankings (user_id TEXT PRIMARY KEY, username TEXT NOT NULL, avatar TEXT, points INTEGER NOT NULL DEFAULT 1000, wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0, draws INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS ttt_matches (id TEXT PRIMARY KEY, mode TEXT NOT NULL CHECK (mode IN ('async_pvp', 'minimax')), player_x_id TEXT NOT NULL, player_o_id TEXT NOT NULL, board TEXT NOT NULL DEFAULT '---------', current_turn TEXT NOT NULL CHECK (current_turn IN ('X', 'O')), status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'won_x', 'won_o', 'draw')), winner_id TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    ),
    db.prepare(
      "CREATE TABLE IF NOT EXISTS ttt_moves (id INTEGER PRIMARY KEY AUTOINCREMENT, match_id TEXT NOT NULL, player_id TEXT NOT NULL, cell_index INTEGER NOT NULL CHECK (cell_index >= 0 AND cell_index <= 8), symbol TEXT NOT NULL CHECK (symbol IN ('X', 'O')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    ),
    db.prepare(
      "INSERT OR IGNORE INTO discord_users (user_id, username, avatar) VALUES ('minimax_bot', 'Minimax AI', 'https://cdn.discordapp.com/embed/avatars/1.png')"
    ),
    db.prepare(
      "INSERT OR IGNORE INTO ttt_rankings (user_id, username, avatar, points, wins, losses, draws) VALUES ('minimax_bot', 'Minimax AI', 'https://cdn.discordapp.com/embed/avatars/1.png', 1200, 0, 0, 0)"
    ),
  ]);
}

export async function upsertRankingUser(db, userId, username, avatar) {
  await db.prepare(
    `INSERT INTO ttt_rankings (user_id, username, avatar, points, wins, losses, draws, updated_at)
     VALUES (?, ?, ?, 1000, 0, 0, 0, CURRENT_TIMESTAMP)
     ON CONFLICT(user_id) DO UPDATE SET
       username = excluded.username,
       avatar = COALESCE(excluded.avatar, ttt_rankings.avatar),
       updated_at = CURRENT_TIMESTAMP`
  ).bind(userId, username, avatar || "https://cdn.discordapp.com/embed/avatars/0.png").run();
}

export async function applyMatchOutcomeToRanking(db, playerXId, playerOId, outcome) {
  if (playerXId === "minimax_bot" && playerOId === "minimax_bot") return;

  if (outcome === "won_x") {
    if (playerXId !== "minimax_bot") {
      await db.prepare(
        `UPDATE ttt_rankings
         SET points = MAX(0, points + 25), wins = wins + 1, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = ?`
      ).bind(playerXId).run();
    }
    if (playerOId !== "minimax_bot") {
      await db.prepare(
        `UPDATE ttt_rankings
         SET points = MAX(0, points - 15), losses = losses + 1, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = ?`
      ).bind(playerOId).run();
    }
  } else if (outcome === "won_o") {
    if (playerOId !== "minimax_bot") {
      await db.prepare(
        `UPDATE ttt_rankings
         SET points = MAX(0, points + 25), wins = wins + 1, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = ?`
      ).bind(playerOId).run();
    }
    if (playerXId !== "minimax_bot") {
      await db.prepare(
        `UPDATE ttt_rankings
         SET points = MAX(0, points - 15), losses = losses + 1, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = ?`
      ).bind(playerXId).run();
    }
  } else if (outcome === "draw") {
    for (const pid of [playerXId, playerOId]) {
      if (pid && pid !== "minimax_bot") {
        await db.prepare(
          `UPDATE ttt_rankings
           SET points = MAX(0, points + 5), draws = draws + 1, updated_at = CURRENT_TIMESTAMP
           WHERE user_id = ?`
        ).bind(pid).run();
      }
    }
  }
}
