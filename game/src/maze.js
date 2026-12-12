// Seeded maze generation and pathfinding for Orange Grove Maze.
// Everything here is pure and deterministic: the same seed always grows
// the same grove, which keeps levels reproducible and testable offline.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Direction table: north, east, south, west. `opp` is the facing wall of
// the neighbouring cell, so carving a passage clears both sides.
export const DIRS = [
  { dx: 0, dy: -1, opp: 2 },
  { dx: 1, dy: 0, opp: 3 },
  { dx: 0, dy: 1, opp: 0 },
  { dx: -1, dy: 0, opp: 1 },
];

export function generateMaze(cols, rows, seed, braid = 0.09) {
  const rand = mulberry32(seed);
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      cells.push({ x, y, walls: [true, true, true, true], seen: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? null : cells[y * cols + x]);

  // Recursive-backtracker carve (iterative, so big groves cannot blow the stack).
  const stack = [at(0, 0)];
  stack[0].seen = true;
  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const options = [];
    DIRS.forEach((dir, i) => {
      const next = at(cell.x + dir.dx, cell.y + dir.dy);
      if (next && !next.seen) options.push({ dir, i, next });
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { dir, i, next } = options[Math.floor(rand() * options.length)];
    cell.walls[i] = false;
    next.walls[dir.opp] = false;
    next.seen = true;
    stack.push(next);
  }

  // Braiding knocks out a few extra walls so the grove has loops to escape
  // through instead of only dead ends. Border walls always stay.
  for (const cell of cells) {
    for (let i = 0; i < 4; i += 1) {
      if (!cell.walls[i] || rand() >= braid) continue;
      const dir = DIRS[i];
      const next = at(cell.x + dir.dx, cell.y + dir.dy);
      if (!next) continue;
      cell.walls[i] = false;
      next.walls[dir.opp] = false;
    }
  }

  return { cols, rows, cells, at };
}

// Breadth-first distances from one cell; -1 means unreachable (should not
// happen in a carved maze, but callers still guard for it).
export function distancesFrom(maze, sx, sy) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [maze.at(sx, sy)];
  dist[sy * maze.cols + sx] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const cell = queue[head];
    const d = dist[cell.y * maze.cols + cell.x];
    DIRS.forEach((dir, i) => {
      if (cell.walls[i]) return;
      const next = maze.at(cell.x + dir.dx, cell.y + dir.dy);
      if (next && dist[next.y * maze.cols + next.x] === -1) {
        dist[next.y * maze.cols + next.x] = d + 1;
        queue.push(next);
      }
    });
  }
  return dist;
}

// Shortest open path between two cells, as a list of cells including both ends.
export function findPath(maze, sx, sy, tx, ty) {
  const dist = distancesFrom(maze, tx, ty);
  if (dist[sy * maze.cols + sx] < 0) return [];
  const path = [{ x: sx, y: sy }];
  let { x, y } = path[0];
  while (x !== tx || y !== ty) {
    const here = dist[y * maze.cols + x];
    const step = DIRS.findIndex((dir, i) => {
      if (maze.at(x, y).walls[i]) return false;
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      return nx >= 0 && ny >= 0 && nx < maze.cols && ny < maze.rows
        && dist[ny * maze.cols + nx] === here - 1;
    });
    if (step === -1) return [];
    x += DIRS[step].dx;
    y += DIRS[step].dy;
    path.push({ x, y });
  }
  return path;
}

// Pick spread-out landmark cells (oranges, gate) far from the start and from
// each other, deterministically for a given seed.
export function pickLandmarks(maze, seed, count) {
  const rand = mulberry32(seed ^ 0x9e3779b9);
  const dist = distancesFrom(maze, 0, 0);
  const candidates = maze.cells
    .filter((cell) => dist[cell.y * maze.cols + cell.x] >= 6)
    .map((cell) => ({ cell, jitter: rand() }));
  candidates.sort((a, b) => {
    const da = dist[a.cell.y * maze.cols + a.cell.x] + a.jitter * 8;
    const db = dist[b.cell.y * maze.cols + b.cell.x] + b.jitter * 8;
    return db - da;
  });
  const picked = [];
  for (const { cell } of candidates) {
    if (picked.length >= count) break;
    const farEnough = picked.every(
      (p) => Math.abs(p.x - cell.x) + Math.abs(p.y - cell.y) >= 5,
    );
    if (farEnough) picked.push({ x: cell.x, y: cell.y });
  }
  // Tiny groves may not fit the spacing rule; top up with the farthest left.
  for (const { cell } of candidates) {
    if (picked.length >= count) break;
    if (!picked.some((p) => p.x === cell.x && p.y === cell.y)) {
      picked.push({ x: cell.x, y: cell.y });
    }
  }
  return picked;
}
