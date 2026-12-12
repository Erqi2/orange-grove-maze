// Orange Grove Maze — make.fun entry point.
//
// The scorer runs `node main.ts` and expects /output/dossier.json to match
// what the vendored buildDossier produces from game/ and screenshots/.
// The caps below are the bounty's gate values; passing them all means this
// program refuses exactly what the scorer would refuse. Output is
// deterministic: buildDossier sorts paths and keys, and nothing here reads
// the clock, the network, or anything outside this repository.

import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = process.argv[2] ?? '/output';

const dossier = buildDossier(here, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

mkdirSync(outputDir, { recursive: true });
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`dossier.json written (${dossier.length} bytes)`);
