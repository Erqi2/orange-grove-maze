# Orange Grove Maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/erqi2/orange-grove-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/erqi2/orange-grove-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

Dusk is coming to the grove. Wander foggy hedges as a little capybara with
an orange on its head, gather every orange to unlock the garden gate, and
slip out before the light runs out. Five seeded groves grow bigger and
bolder: bees patrol the paths and sting away your daylight, the minimap
fills in as you explore, and paw-print hints cost score. Keyboard, mouse
and touch. Fully offline — no network, no build step, no dependencies.

## Play

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
python3 -m http.server 8080 --directory game
```

Then visit http://localhost:8080

Controls: WASD / arrow keys or drag to move, `H` hint, `P` pause, `M` sound.

## Entry layout

- `main.ts` — builds the deterministic `dossier.json` via the vendored library
- `game/` — the playable game (`index.html`, `style.css`, `src/`)
- `screenshots/` — renders of the game
- `vendor/makefun-game.ts` — make.fun's library, copied unmodified
- `LICENSE` — MIT

```sh
node main.ts ./out   # writes ./out/dossier.json
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
