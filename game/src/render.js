// Canvas drawing for Orange Grove Maze: hedge walls, a capybara-ish hero,
// oranges to collect, a garden gate, fog of war and a filling minimap.

export const PALETTE = {
  grass: '#7fb069',
  grassDark: '#6a9a58',
  path: '#f2e3c6',
  pathSeen: '#e8d5ae',
  hedge: '#2d5a27',
  hedgeTop: '#3e7a35',
  orange: '#f59e0b',
  orangeDark: '#d97706',
  leaf: '#4ade80',
  hero: '#f7c948',
  heroDark: '#de911d',
  gate: '#8b5e34',
  ink: '#243010',
};

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawOrange(ctx, cx, cy, r, bob = 0) {
  ctx.save();
  ctx.translate(cx, cy + bob);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.beginPath(); ctx.ellipse(0, r * 0.95, r * 0.8, r * 0.28, 0, 0, Math.PI * 2); ctx.fill();
  const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.2, 0, 0, r * 1.15);
  grad.addColorStop(0, '#fbbf24');
  grad.addColorStop(1, PALETTE.orangeDark);
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = PALETTE.gate;
  ctx.lineWidth = Math.max(2, r * 0.16);
  ctx.beginPath(); ctx.moveTo(0, -r * 0.9); ctx.quadraticCurveTo(r * 0.15, -r * 1.25, r * 0.35, -r * 1.3); ctx.stroke();
  ctx.fillStyle = PALETTE.leaf;
  ctx.beginPath();
  ctx.ellipse(r * 0.45, -r * 1.15, r * 0.5, r * 0.24, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-r * 0.38, -r * 0.42, r * 0.28, r * 0.16, -0.7, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function drawHero(ctx, cx, cy, r, facing = 1, blink = false) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(facing, 1);
  ctx.fillStyle = 'rgba(0,0,0,0.2)';
  ctx.beginPath(); ctx.ellipse(0, r * 0.95, r * 0.85, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  // Body
  ctx.fillStyle = PALETTE.hero;
  ctx.beginPath(); ctx.ellipse(0, r * 0.15, r * 0.92, r * 0.85, 0, 0, Math.PI * 2); ctx.fill();
  // Ears
  ctx.fillStyle = PALETTE.heroDark;
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.arc(s * r * 0.62, -r * 0.62, r * 0.26, 0, Math.PI * 2); ctx.fill();
  }
  // Snout
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath(); ctx.ellipse(r * 0.42, r * 0.28, r * 0.5, r * 0.38, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PALETTE.ink;
  ctx.beginPath(); ctx.ellipse(r * 0.72, r * 0.18, r * 0.1, r * 0.14, 0, 0, Math.PI * 2); ctx.fill();
  // Eye
  if (blink) {
    ctx.strokeStyle = PALETTE.ink; ctx.lineWidth = Math.max(2, r * 0.09);
    ctx.beginPath(); ctx.moveTo(-r * 0.05, -r * 0.25); ctx.lineTo(r * 0.3, -r * 0.25); ctx.stroke();
  } else {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(r * 0.12, -r * 0.28, r * 0.24, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath(); ctx.arc(r * 0.2, -r * 0.28, r * 0.13, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(r * 0.25, -r * 0.34, r * 0.05, 0, Math.PI * 2); ctx.fill();
  }
  // The little orange on top, always.
  drawOrange(ctx, -r * 0.1, -r * 1.05, r * 0.34);
  ctx.restore();
}

export function drawGate(ctx, x, y, size, open) {
  ctx.save();
  ctx.translate(x, y);
  const w = size, h = size;
  ctx.fillStyle = open ? '#fef3c7' : '#d6c7a8';
  roundRect(ctx, w * 0.08, h * 0.04, w * 0.84, h * 0.92, w * 0.18);
  ctx.fill();
  ctx.strokeStyle = PALETTE.gate;
  ctx.lineWidth = Math.max(3, size * 0.07);
  roundRect(ctx, w * 0.08, h * 0.04, w * 0.84, h * 0.92, w * 0.18);
  ctx.stroke();
  ctx.lineWidth = Math.max(2, size * 0.045);
  for (const fx of [0.32, 0.5, 0.68]) {
    ctx.beginPath(); ctx.moveTo(w * fx, h * 0.1); ctx.lineTo(w * fx, h * 0.9); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(w * 0.12, h * 0.5); ctx.lineTo(w * 0.88, h * 0.5); ctx.stroke();
  if (open) {
    ctx.fillStyle = PALETTE.orange;
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.3, size * 0.11, 0, Math.PI * 2); ctx.fill();
  } else {
    // Padlock until every orange is collected.
    ctx.fillStyle = '#78716c';
    roundRect(ctx, w * 0.38, h * 0.44, w * 0.24, h * 0.22, 4); ctx.fill();
    ctx.strokeStyle = '#57534e';
    ctx.lineWidth = Math.max(2, size * 0.05);
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.44, w * 0.09, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#292524';
    ctx.beginPath(); ctx.arc(w * 0.5, h * 0.55, size * 0.035, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

// Draw the whole board. `view` carries everything main.js owns; this file
// only paints, so screenshots and play share exactly one picture.
export function drawBoard(ctx, view) {
  const { maze, size, player, oranges, exit, visited, hintPath, now, facing, shake } = view;
  const cell = size / Math.max(maze.cols, maze.rows);
  const ox = (size - cell * maze.cols) / 2;
  const oy = (size - cell * maze.rows) / 2;
  ctx.save();
  if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);

  // Lawn with a soft checker so corridors read at a glance.
  ctx.fillStyle = PALETTE.grass;
  ctx.fillRect(-10, -10, size + 20, size + 20);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if ((x + y) % 2 === 0) continue;
      ctx.fillStyle = PALETTE.grassDark;
      ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
    }
  }

  // Explored paths are sandy; unexplored stay lawn under the fog.
  for (const c of maze.cells) {
    const k = c.y * maze.cols + c.x;
    if (!visited.has(k)) continue;
    ctx.fillStyle = PALETTE.pathSeen;
    ctx.fillRect(ox + c.x * cell + 1, oy + c.y * cell + 1, cell - 2, cell - 2);
  }

  // Hint trail: dotted paw prints toward the next goal.
  if (hintPath && hintPath.length > 1) {
    ctx.fillStyle = 'rgba(217,119,6,0.75)';
    for (const c of hintPath.slice(1, 14)) {
      ctx.beginPath();
      ctx.arc(ox + (c.x + 0.5) * cell, oy + (c.y + 0.5) * cell, cell * 0.11, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawGate(ctx, ox + exit.x * cell, oy + exit.y * cell, cell, oranges.every((o) => o.taken));

  for (const o of oranges) {
    if (o.taken) continue;
    const bob = Math.sin(now / 320 + o.cell.x) * cell * 0.05;
    drawOrange(ctx, ox + (o.cell.x + 0.5) * cell, oy + (o.cell.y + 0.5) * cell, cell * 0.3, bob);
  }

  // Hedge walls, drawn thick with a lighter top edge.
  const wallW = Math.max(4, cell * 0.16);
  ctx.lineCap = 'round';
  for (const pass of [0, 1]) {
    ctx.strokeStyle = pass === 0 ? PALETTE.hedge : PALETTE.hedgeTop;
    ctx.lineWidth = pass === 0 ? wallW : wallW * 0.45;
    const lift = pass === 0 ? 0 : -wallW * 0.22;
    ctx.beginPath();
    for (const c of maze.cells) {
      const x = ox + c.x * cell, y = oy + c.y * cell + lift;
      if (c.walls.n) { ctx.moveTo(x, y); ctx.lineTo(x + cell, y); }
      if (c.walls.w) { ctx.moveTo(x, y); ctx.lineTo(x, y + cell); }
      if (c.x === maze.cols - 1 && c.walls.e) { ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell); }
      if (c.y === maze.rows - 1 && c.walls.s) { ctx.moveTo(x, y + cell); ctx.lineTo(x + cell, y + cell); }
    }
    ctx.stroke();
  }

  // Fog of war: cells far from the hero fade under translucent dusk, so the
  // minimap (which fills as you explore) is the memory of where you have been.
  for (const c of maze.cells) {
    const d = Math.hypot(c.x - player.x, c.y - player.y);
    const k = c.y * maze.cols + c.x;
    let alpha = 0;
    if (d > 4.5) alpha = visited.has(k) ? 0.2 : 0.42;
    else if (d > 3) alpha = visited.has(k) ? 0.08 : 0.18;
    if (alpha > 0) {
      ctx.fillStyle = `rgba(23,37,18,${alpha})`;
      ctx.fillRect(ox + c.x * cell, oy + c.y * cell, cell + 1, cell + 1);
    }
  }

  const blink = (now % 3400) > 3250;
  drawHero(ctx, ox + (player.x + 0.5) * cell, oy + (player.y + 0.5) * cell, cell * 0.42, facing, blink);
  ctx.restore();
}

// Minimap: only visited cells are inked in, so it visibly fills as you go.
export function drawMinimap(ctx, view, w, h) {
  const { maze, player, oranges, exit, visited } = view;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#1c2b16';
  roundRect(ctx, 0, 0, w, h, 10); ctx.fill();
  const cell = Math.min(w / maze.cols, h / maze.rows);
  const ox = (w - cell * maze.cols) / 2, oy = (h - cell * maze.rows) / 2;
  for (const c of maze.cells) {
    const k = c.y * maze.cols + c.x;
    if (!visited.has(k)) continue;
    ctx.fillStyle = '#e8d5ae';
    ctx.fillRect(ox + c.x * cell, oy + c.y * cell, cell, cell);
    ctx.fillStyle = '#2d5a27';
    const t = Math.max(1, cell * 0.22);
    if (c.walls.n) ctx.fillRect(ox + c.x * cell, oy + c.y * cell, cell, t);
    if (c.walls.w) ctx.fillRect(ox + c.x * cell, oy + c.y * cell, t, cell);
    if (c.walls.e) ctx.fillRect(ox + (c.x + 1) * cell - t, oy + c.y * cell, t, cell);
    if (c.walls.s) ctx.fillRect(ox + c.x * cell, oy + (c.y + 1) * cell - t, cell, t);
  }
  for (const o of oranges) {
    if (o.taken || !visited.has(o.cell.y * maze.cols + o.cell.x)) continue;
    ctx.fillStyle = PALETTE.orange;
    ctx.beginPath();
    ctx.arc(ox + (o.cell.x + 0.5) * cell, oy + (o.cell.y + 0.5) * cell, Math.max(2, cell * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }
  if (visited.has(exit.y * maze.cols + exit.x)) {
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(ox + exit.x * cell + 1, oy + exit.y * cell + 1, cell - 2, cell - 2);
  }
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = PALETTE.orangeDark;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox + (player.x + 0.5) * cell, oy + (player.y + 0.5) * cell, Math.max(2.5, cell * 0.34), 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
}
