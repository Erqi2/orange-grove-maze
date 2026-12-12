// Seeded maze generation and pathfinding for Orange Grove Maze.
// A maze is a grid of cells; each cell stores which of its four walls stand.

export function makeRng(seed) {
  let s = (seed >>> 0) || 1;
  return function next() {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export const DIRS = [
  { name: 'up', dx: 0, dy: -1, wall: 'n', opposite: 's' },
  { name: 'right', dx: 1, dy: 0, wall: 'e', opposite: 'w' },
  { name: 'down', dx: 0, dy: 1, wall: 's', opposite: 'n' },
  { name: 'left', dx: -1, dy: 0, wall: 'w', opposite: 'e' },
];

export function generateMaze(cols, rows, seed) {
  const rng = makeRng(seed);
  const cells = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, seen: false });
    }
  }
  const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? null : cells[y * cols + x];
  // Iterative depth-first carving: every cell reachable, exactly one route
  // between any two cells before we knock a few extra loops open.
  const stack = [at(0, 0)];
  stack[0].seen = true;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const options = DIRS
      .map((d) => ({ d, next: at(cur.x + d.dx, cur.y + d.dy) }))
      .filter((o) => o.next && !o.next.seen);
    if (!options.length) { stack.pop(); continue; }
    const { d, next } = options[Math.floor(rng() * options.length)];
    cur.walls[d.wall] = false;
    next.walls[d.opposite] = false;
    next.seen = true;
    stack.push(next);
  }
  // Knock open ~6% of remaining inner walls so wrong turns can loop back
  // instead of always forcing a full backtrack.
  for (const cell of cells) {
    for (const d of DIRS) {
      const next = at(cell.x + d.dx, cell.y + d.dy);
      if (next && cell.walls[d.wall] && rng() < 0.06) {
        cell.walls[d.wall] = false;
        next.walls[d.opposite] = false;
      }
    }
  }
  return { cols, rows, cells, at };
}

export function neighbours(maze, cell) {
  const out = [];
  for (const d of DIRS) {
    if (cell.walls[d.wall]) continue;
    const next = maze.at(cell.x + d.dx, cell.y + d.dy);
    if (next) out.push(next);
  }
  return out;
}

// Breadth-first shortest path, used for hints, par time and orange placement.
export function findPath(maze, from, to) {
  const key = (c) => c.y * maze.cols + c.x;
  const prev = new Map([[key(from), null]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    if (cur === to) break;
    for (const next of neighbours(maze, cur)) {
      if (!prev.has(key(next))) { prev.set(key(next), cur); queue.push(next); }
    }
  }
  if (!prev.has(key(to))) return [];
  const path = [];
  for (let cur = to; cur; cur = prev.get(key(cur))) path.unshift(cur);
  return path;
}

export function distancesFrom(maze, from) {
  const dist = new Map([[from.y * maze.cols + from.x, 0]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    const d = dist.get(cur.y * maze.cols + cur.x);
    for (const next of neighbours(maze, cur)) {
      const k = next.y * maze.cols + next.x;
      if (!dist.has(k)) { dist.set(k, d + 1); queue.push(next); }
    }
  }
  return dist;
}

// Place oranges on cells that are far from the start and spread apart, so
// collecting all three means exploring, not strolling down the solution.
export function placeOranges(maze, start, exit, count, seed) {
  const rng = makeRng(seed ^ 0x9e3779b9);
  const dist = distancesFrom(maze, start);
  const candidates = maze.cells
    .filter((c) => c !== start && c !== exit)
    .map((c) => ({ c, d: dist.get(c.y * maze.cols + c.x) || 0, jitter: rng() }))
    .sort((a, b) => (b.d + b.jitter * 6) - (a.d + a.jitter * 6));
  const picked = [];
  for (const { c } of candidates) {
    if (picked.length >= count) break;
    if (picked.every((p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) >= 4)) picked.push(c);
  }
  return picked;
}
