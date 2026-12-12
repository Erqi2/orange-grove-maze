// Orange Grove Maze — make.fun entry point.
//
// The grader runs `node main.ts` in a sandbox with this repository read-only
// and /output writable (MAKEFUN_OUTPUT_DIR stands in for /output elsewhere).
// The program hands the game in: it copies game/ and screenshots/ into the
// output directory and writes dossier.json there, built by the vendored
// buildDossier from those same files. The caps below are the bounty's gate
// values, so this program refuses exactly what the scorer would refuse.
// Output is deterministic: files are copied byte for byte, buildDossier
// sorts paths and keys, and nothing here reads the clock or the network.

import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? process.argv[2] ?? '/output';

const dossier = buildDossier(here, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});

mkdirSync(outputDir, { recursive: true });
cpSync(join(here, 'game'), join(outputDir, 'game'), { recursive: true });
cpSync(join(here, 'screenshots'), join(outputDir, 'screenshots'), { recursive: true });
writeFileSync(join(outputDir, 'dossier.json'), dossier);
console.log(`dossier.json written (${dossier.length} bytes)`);
