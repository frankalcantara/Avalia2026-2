CREATE TABLE IF NOT EXISTS discord_users (
  user_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  avatar TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS questions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category TEXT NOT NULL,
  prompt TEXT NOT NULL,
  option_a TEXT NOT NULL,
  option_b TEXT NOT NULL,
  option_c TEXT NOT NULL,
  option_d TEXT NOT NULL,
  correct_option TEXT NOT NULL CHECK (correct_option IN ('A', 'B', 'C', 'D')),
  time_limit_seconds INTEGER NOT NULL DEFAULT 20,
  base_points INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS quiz_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL,
  question_id INTEGER NOT NULL,
  sent_at_ms INTEGER NOT NULL,
  deadline_ms INTEGER NOT NULL,
  answered_at_ms INTEGER,
  selected_option TEXT,
  is_correct INTEGER,
  points_awarded INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('PENDING', 'ANSWERED', 'EXPIRED')),
  FOREIGN KEY (user_id) REFERENCES discord_users(user_id),
  FOREIGN KEY (question_id) REFERENCES questions(id)
);

INSERT OR IGNORE INTO questions (id, category, prompt, option_a, option_b, option_c, option_d, correct_option, time_limit_seconds, base_points) VALUES
(1, 'Redes', 'Qual camada do modelo OSI faz o encaminhamento lógico entre redes por endereço IP?', 'Camada de Enlace', 'Camada de Rede', 'Camada de Transporte', 'Camada Física', 'B', 20, 100),
(2, 'Redes', 'Qual protocolo da camada de transporte oferece entrega fiável e orientada a ligação?', 'UDP', 'ICMP', 'TCP', 'ARP', 'C', 20, 100),
(3, 'Programação em C', 'Qual modo no fopen() abre um ficheiro para acrescentar dados no fim sem apagar o conteúdo anterior?', 'w', 'r+', 'a', 'wb', 'C', 20, 100),
(4, 'Programação em C', 'O que o operador & devolve quando aplicado a uma variável em C?', 'O valor da variável', 'O endereço de memória da variável', 'O tamanho em bytes', 'O ponteiro desreferenciado', 'B', 20, 100),
(5, 'Cloud & Web', 'Porque é que o tempo limite da resposta deve ser validado nas Cloudflare Functions e não só no navegador?', 'Porque o CSS não anima barras', 'Porque o cliente pode alterar o código no navegador e falsificar o tempo', 'Porque o navegador não tem relógio', 'Porque o D1 só aceita GET', 'B', 25, 120),
(6, 'Cloud & Web', 'Que dado sensível não deve ir no payload JSON ao enviar uma pergunta no quiz?', 'O texto da pergunta', 'As alternativas A, B, C e D', 'A alternativa correta (gabarito)', 'O tempo limite em segundos', 'C', 20, 100);
