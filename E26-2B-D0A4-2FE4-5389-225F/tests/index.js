// Atalho de compatibilidade: no Node 22+ o comando `node --test tests/` trata "tests/" como um módulo (não como
// pasta) e procura tests/index.js. Este arquivo importa todos os *.test.mjs da pasta, então o comando do
// package.json funciona. `node --test` (sem argumento) também funciona e descobre os arquivos sozinho.
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const pasta = path.dirname(fileURLToPath(import.meta.url));
const arquivos = readdirSync(pasta)
  .filter((nome) => nome.endsWith('.test.mjs'))
  .sort();

for (const nome of arquivos) {
  await import(pathToFileURL(path.join(pasta, nome)).href);
}
