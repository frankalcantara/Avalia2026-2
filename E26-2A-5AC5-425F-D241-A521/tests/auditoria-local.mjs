import { readFileSync, existsSync } from "node:fs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

const root = process.cwd();
const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys = ON");

for (const name of ["0001_init.sql", "0002_jukebox.sql"]) {
  db.exec(readFileSync(`${root}/migrations/${name}`, "utf8"));
  console.log(`MIGRATION PASS ${name}`);
}

const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
  .all().map((row) => row.name);
for (const name of ["discord_users", "project_records", "rooms", "tracks", "votes"]) {
  assert(tables.includes(name));
}
console.log(`SCHEMA PASS ${tables.join(", ")}`);

assert(db.prepare("INSERT INTO discord_users(user_id,username) VALUES(?,?)").run("u-1", "user-1").changes === 1);
assert(db.prepare("INSERT INTO discord_users(user_id,username) VALUES(?,?)").run("u-2", "user-2").changes === 1);
assert(db.prepare("INSERT INTO rooms(name,created_by) VALUES(?,?)").run("Sala A", "u-1").changes === 1);
assert(db.prepare("INSERT INTO rooms(name,created_by) VALUES(?,?)").run("Sala B", "u-2").changes === 1);
assert(db.prepare("INSERT INTO tracks(room_id,user_id,url,provider,title,genre) VALUES(1,?,?,?,?,?)")
  .run("u-1", "https://youtube.com/watch?v=abc", "youtube", "Faixa Alta", "Rock").changes === 1);
assert(db.prepare("INSERT INTO tracks(room_id,user_id,url,provider,title,genre) VALUES(1,?,?,?,?,?)")
  .run("u-2", "https://open.spotify.com/track/abc", "spotify", "Faixa Empatada", "Rock").changes === 1);
assert(db.prepare("INSERT INTO tracks(room_id,user_id,url,provider,title,genre) VALUES(1,?,?,?,?,?)")
  .run("u-2", "https://soundcloud.com/a/b", "soundcloud", "Faixa Segunda", "Eletrônica").changes === 1);

for (const [uid, track, value] of [["u-1", 1, 1], ["u-2", 1, 1], ["u-1", 2, 1], ["u-2", 3, -1]]) {
  db.prepare("INSERT INTO votes(track_id,user_id,value) VALUES(?,?,?)").run(track, uid, value);
}
db.prepare("INSERT INTO votes(track_id,user_id,value) VALUES(1,?,?) ON CONFLICT(track_id,user_id) DO UPDATE SET value=excluded.value,updated_at=CURRENT_TIMESTAMP")
  .run("u-1", -1);
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM votes").get().n, 4);
assert.equal(db.prepare("SELECT value FROM votes WHERE track_id=1 AND user_id='u-1'").get().value, -1);

const ranked = db.prepare("SELECT t.id, COALESCE(SUM(v.value),0) AS score FROM tracks t LEFT JOIN votes v ON v.track_id=t.id WHERE t.room_id=1 GROUP BY t.id ORDER BY score DESC, t.created_at ASC, t.id ASC").all();
assert.deepEqual(ranked.map((row) => [row.id, row.score]), [[2, 1], [1, 0], [3, -1]]);
console.log("DATA PASS voto duplicado atualizado, chave única e ranking por saldo");

for (const [label, sql] of [
  ["FK sala sem usuário", "INSERT INTO rooms(name,created_by) VALUES('Bad','missing')"],
  ["FK faixa sem sala", "INSERT INTO tracks(room_id,user_id,url,provider,title,genre) VALUES(999,'u-1','https://x','youtube','T','G')"],
  ["FK voto sem usuário", "INSERT INTO votes(track_id,user_id,value) VALUES(1,'missing',1)"],
  ["provider inválido", "INSERT INTO tracks(room_id,user_id,url,provider,title,genre) VALUES(1,'u-1','https://x','bad','T','G')"],
  ["voto inválido", "INSERT INTO votes(track_id,user_id,value) VALUES(1,'u-1',0)"],
  ["título vazio", "INSERT INTO tracks(room_id,user_id,url,provider,title,genre) VALUES(1,'u-1','https://x','youtube','   ','G')"]
]) {
  let rejected = false;
  try { db.prepare(sql).run(); } catch { rejected = true; }
  assert(rejected, label);
  console.log(`CONSTRAINT PASS ${label}`);
}

const html = readFileSync(`${root}/public/index.html`, "utf8");
const css = readFileSync(`${root}/public/styles.css`, "utf8");
const app = readFileSync(`${root}/public/app.js`, "utf8");
assert(html.includes("E26-2A-5AC5-425F-D241-A521"));
assert(app.includes("E26-2A-5AC5-425F-D241-A521"));
assert(/@media \(max-width: 720px\)/.test(css));
assert(/@media \(max-width: 430px\)/.test(css));
assert(!/text-shadow\s*:/i.test(css));
assert(!/drop-shadow/i.test(css));
assert(readFileSync(`${root}/LICENSE`, "utf8").startsWith("MIT License"));
console.log("UI PASS chave no rodapé, media queries, sem text-shadow/filter drop-shadow, licença MIT");

const config = JSON.parse(readFileSync(`${root}/wrangler.jsonc`, "utf8"));
const dbConfig = config.d1_databases?.find((item) => item.binding === "DB");
assert(dbConfig?.database_name);
assert(dbConfig?.database_id);
const placeholder = dbConfig.database_id === "00000000-0000-0000-0000-000000000000";
console.log(`CONFIG ${placeholder ? "NOT READY" : "PASS"} binding DB; database_id=${placeholder ? "placeholder" : dbConfig.database_id}`);

console.log(`VALIDATOR ${existsSync(`${root}/validar-local.mjs`) ? "PRESENT" : "ABSENT"}`);
db.close();
