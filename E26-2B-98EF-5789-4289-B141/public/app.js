const board = document.getElementById("board");
const statusText = document.getElementById("status");
const restartBtn = document.getElementById("restart");

let cells = Array(9).fill("");
let gameOver = false;
let gameId = null;
let processing = false;

// HISTÓRICO
const historySection = document.createElement("section");
historySection.id = "history";

const historyTitle = document.createElement("h3");
historyTitle.textContent = "Histórico de partidas";

const historyList = document.createElement("div");
historyList.id = "history-list";

historySection.appendChild(historyTitle);
historySection.appendChild(historyList);

restartBtn.insertAdjacentElement("afterend", historySection);

// ESTATÍSTICAS
const scoreSection = document.createElement("section");
scoreSection.id = "score";

const scoreTitle = document.createElement("h3");
scoreTitle.textContent = "Minhas estatísticas";

const scoreList = document.createElement("div");
scoreList.id = "score-list";

scoreSection.appendChild(scoreTitle);
scoreSection.appendChild(scoreList);

historySection.insertAdjacentElement("afterend", scoreSection);

// RANKING
const rankingSection = document.createElement("section");
rankingSection.id = "ranking";

const rankingTitle = document.createElement("h3");
rankingTitle.textContent = "Ranking de jogadores";

const rankingList = document.createElement("div");
rankingList.id = "ranking-list";

rankingSection.appendChild(rankingTitle);
rankingSection.appendChild(rankingList);

scoreSection.insertAdjacentElement("afterend", rankingSection);

// CARREGAR HISTÓRICO
async function loadHistory() {
    historyList.textContent = "Carregando histórico...";

    try {
        const response = await fetch("/games");

        if (!response.ok) {
            throw new Error("Erro ao carregar histórico.");
        }

        const games = await response.json();

        historyList.innerHTML = "";

        const finishedGames = games.filter(
            game => game.status === "finished"
        );

        if (finishedGames.length === 0) {
            historyList.textContent = "Nenhuma partida finalizada.";
            return;
        }

        finishedGames.forEach(game => {
            const item = document.createElement("div");

            const date = new Date(game.created_at)
                .toLocaleString("pt-BR");

            let result = "Empate";

            if (game.winner === "X") {
                result = "Vitória do jogador";
            } else if (game.winner === "O") {
                result = "Vitória do computador";
            }

            const title = document.createElement("p");
            title.textContent = `Resultado: ${result}`;

            const dateText = document.createElement("small");
            dateText.textContent = `Data: ${date}`;

            const boardText = document.createElement("p");

            boardText.textContent = game.board
                .split("")
                .map(cell => cell === "." ? "-" : cell)
                .join(" | ");

            item.appendChild(title);
            item.appendChild(dateText);
            item.appendChild(boardText);

            item.style.borderBottom = "1px solid #444";
            item.style.padding = "10px";

            historyList.appendChild(item);
        });

    } catch (error) {
        historyList.textContent = error.message;
    }
}

// CARREGAR ESTATÍSTICAS
async function loadScores() {
    scoreList.textContent = "Carregando estatísticas...";

    try {
        const response = await fetch("/scores");

        if (!response.ok) {
            throw new Error("Erro ao carregar estatísticas.");
        }

        const score = await response.json();

        scoreList.textContent =
            `Vitórias: ${score.wins} | ` +
            `Derrotas: ${score.losses} | ` +
            `Empates: ${score.draws}`;

    } catch (error) {
        scoreList.textContent = error.message;
    }
}

// CARREGAR RANKING
async function loadRanking() {
    rankingList.textContent = "Carregando ranking...";

    try {
        const response = await fetch("/ranking");

        if (!response.ok) {
            throw new Error("Erro ao carregar ranking.");
        }

        const ranking = await response.json();

        rankingList.replaceChildren();

        if (ranking.length === 0) {
            rankingList.textContent = "Nenhum jogador no ranking.";
            return;
        }

        ranking.forEach((player, index) => {
            const item = document.createElement("p");

            item.textContent =
                `${index + 1}º ${player.username} — ${player.points} pontos`;

            rankingList.appendChild(item);
        });

    } catch (error) {
        rankingList.textContent = error.message;
    }
}

// CRIAR PARTIDA
async function createGame() {
    if (processing) return;

    processing = true;
    gameOver = false;
    gameId = null;
    cells = Array(9).fill("");

    statusText.textContent = "Iniciando partida...";
    render();

    try {
        const response = await fetch("/games", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                action: "create"
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Erro ao criar partida.");
        }

        gameId = data.id;

        cells = data.board.split("").map(
            cell => cell === "." ? "" : cell
        );

        statusText.textContent = "Sua vez de jogar (X)";

    } catch (error) {
        statusText.textContent = error.message;
        gameId = null;
    } finally {
        processing = false;
        render();
    }
}

// RECUPERAR PARTIDA SALVA
async function resumeGame() {
    processing = true;
    statusText.textContent = "Verificando partidas salvas...";
    render();

    try {
        const response = await fetch("/games");

        if (!response.ok) {
            throw new Error("Erro ao recuperar partidas.");
        }

        const games = await response.json();

        const activeGame = games.find(
            game => game.status === "playing" && game.mode === "ai"
        );

        if (activeGame) {
            gameId = activeGame.id;

            cells = activeGame.board.split("").map(
                cell => cell === "." ? "" : cell
            );

            gameOver = false;

            statusText.textContent =
                "Partida recuperada! Sua vez de jogar (X).";

        } else {
            processing = false;
            await createGame();
            return;
        }

    } catch (error) {
        statusText.textContent = error.message;
    } finally {
        processing = false;
        render();
    }
}

// REALIZAR JOGADA
async function play(index) {
    if (gameOver || processing || !gameId || cells[index]) {
        return;
    }

    processing = true;
    statusText.textContent = "Processando jogada...";
    render();

    try {
        const response = await fetch("/games", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                action: "move",
                gameId: gameId,
                position: index
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.error || "Erro na jogada.");
        }

        cells = data.board.split("").map(
            cell => cell === "." ? "" : cell
        );

        if (data.result) {
            finish(data.result);

            await Promise.all([
                loadHistory(),
                loadScores(),
                loadRanking()
            ]);

        } else {
            statusText.textContent = "Sua vez de jogar (X)";
        }

    } catch (error) {
        statusText.textContent = error.message;
    } finally {
        processing = false;
        render();
    }
}

// FINALIZAR PARTIDA
function finish(result) {
    gameOver = true;

    if (result === "draw") {
        statusText.textContent = "Empate!";
    } else if (result === "X") {
        statusText.textContent = "Você venceu!";
    } else {
        statusText.textContent = "O computador venceu!";
    }
}

// RENDERIZAR TABULEIRO
function render() {
    board.innerHTML = "";

    cells.forEach((value, index) => {
        const button = document.createElement("button");

        button.className = "cell";
        button.textContent = value;

        button.disabled =
            processing ||
            gameOver ||
            !gameId ||
            !!value;

        button.addEventListener("click", () => play(index));

        board.appendChild(button);
    });
}

// BOTÃO DE NOVA PARTIDA
restartBtn.addEventListener("click", createGame);

// INICIALIZAÇÃO
render();
loadHistory();
loadScores();
loadRanking();
resumeGame();