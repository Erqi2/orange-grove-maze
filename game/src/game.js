// Orange Grove Maze — main game loop, rendering and input.
// The grove is drawn on a canvas in "tile" coordinates: every maze cell
// becomes a 2x2 block of tiles with hedge tiles in between, which makes
// collision a simple circle-versus-tile test and keeps movement smooth.

import { generateMaze, pickLandmarks, findPath, mulberry32 } from './maze.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const minimap = document.getElementById('minimap');
const mctx = minimap.getContext('2d');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayText = document.getElementById('overlay-text');
const startButton = document.getElementById('btn-start');
const toastEl = document.getElementById('toast');
const statLevel = document.getElementById('stat-level');
const statOranges = document.getElementById('stat-oranges');
const statTime = document.getElementById('stat-time');
const statScore = document.getElementById('stat-score');
const footBest = document.getElementById('foot-best');

const TILE = 48;               // pixels per tile at the design resolution
const BASE_SEED = 20261212;    // fixed, so every visitor grows the same groves
const FINAL_GROVE = 5;

const params = new URLSearchParams(location.search);

const game = {
  state: 'menu', // menu | playing | paused | clear | over | victory
  level: 1,
  score: 0,
  best: Number(localStorage.getItem('orange-grove-best') || 0),
  sound: true,
  maze: null,
  solid: null, // Uint8Array over the tile grid
  tileCols: 0,
  tileRows: 0,
  player: { x: 1.5, y: 1.5, vx: 0, vy: 0, face: 1, moving: false, hurt: 0, dash: 0, dashCd: 0 },
  oranges: [],
  bees: [],
  gate: { x: 0, y: 0, open: false },
  timeLeft: 90,
  totalTime: 90,
  combo: 0,
  comboUntil: 0,
  lastTickSecond: -1,
  hintsLeft: 3,
  hintPath: [],
  hintUntil: 0,
  explored: new Set(),
  particles: [],
  keys: new Set(),
  drag: null,
  shake: 0,
  elapsed: 0,
};

function levelConfig(level) {
  return {
    cols: 11 + level * 2,
    rows: 9 + level * 2,
    oranges: 3 + Math.floor(level / 2),
    bees: 1 + level,
    beeSpeed: 1.7 + level * 0.22,
    time: 70 + level * 18,
    seed: BASE_SEED + level * 7919,
  };
}

function buildLevel(level) {
  const cfg = levelConfig(level);
  const maze = generateMaze(cfg.cols, cfg.rows, cfg.seed);
  game.maze = maze;
  game.tileCols = cfg.cols * 2 + 1;
  game.tileRows = cfg.rows * 2 + 1;
  game.solid = new Uint8Array(game.tileCols * game.tileRows).fill(1);
  const open = (tx, ty) => { game.solid[ty * game.tileCols + tx] = 0; };
  for (const cell of maze.cells) {
    open(cell.x * 2 + 1, cell.y * 2 + 1);
    if (!cell.walls[1]) open(cell.x * 2 + 2, cell.y * 2 + 1); // east passage
    if (!cell.walls[2]) open(cell.x * 2 + 1, cell.y * 2 + 2); // south passage
  }

  const landmarks = pickLandmarks(maze, cfg.seed, cfg.oranges + 1 + cfg.bees);
  game.gate = { x: landmarks[0].x, y: landmarks[0].y, open: false };
  game.oranges = landmarks.slice(1, 1 + cfg.oranges)
    .map((p) => ({ x: p.x, y: p.y, taken: false, bob: Math.random() * 6 }));
  // Bees start at the remaining landmarks, far from the entrance, and each
  // carries its own little patrol brain (see updateBees).
  game.bees = landmarks.slice(1 + cfg.oranges).map((p, i) => ({
    x: p.x * 2 + 1.5,
    y: p.y * 2 + 1.5,
    cellX: p.x,
    cellY: p.y,
    path: [],
    speed: cfg.beeSpeed * (0.9 + i * 0.07),
    phase: i * 1.7,
    rest: 0,
    face: 1,
  }));
  game.player = { x: 1.5, y: 1.5, vx: 0, vy: 0, face: 1, moving: false, hurt: 0, dash: 0, dashCd: 0 };
  game.timeLeft = cfg.time;
  game.totalTime = cfg.time;
  game.combo = 0;
  game.comboUntil = 0;
  game.hintsLeft = 3;
  game.hintPath = [];
  game.explored = new Set(['0,0']);
  game.particles = [];
  game.elapsed = 0;
  updateHud();
}

function isSolid(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= game.tileCols || ty >= game.tileRows) return true;
  return game.solid[ty * game.tileCols + tx] === 1;
}

// Move along one axis, then push the circle out of any hedge tile it entered.
function moveAxis(axis, delta) {
  const p = game.player;
  const radius = 0.34;
  p[axis] += delta;
  const minTx = Math.floor(p.x - radius);
  const maxTx = Math.floor(p.x + radius);
  const minTy = Math.floor(p.y - radius);
  const maxTy = Math.floor(p.y + radius);
  for (let ty = minTy; ty <= maxTy; ty += 1) {
    for (let tx = minTx; tx <= maxTx; tx += 1) {
      if (!isSolid(tx, ty)) continue;
      const nearX = Math.max(tx, Math.min(p.x, tx + 1));
      const nearY = Math.max(ty, Math.min(p.y, ty + 1));
      const dx = p.x - nearX;
      const dy = p.y - nearY;
      if (dx * dx + dy * dy >= radius * radius) continue;
      if (axis === 'x') p.x = delta > 0 ? tx - radius - 0.001 : tx + 1 + radius + 0.001;
      else p.y = delta > 0 ? ty - radius - 0.001 : ty + 1 + radius + 0.001;
    }
  }
}

function playerCell() {
  return {
    x: Math.max(0, Math.min(game.maze.cols - 1, Math.floor(game.player.x / 2))),
    y: Math.max(0, Math.min(game.maze.rows - 1, Math.floor(game.player.y / 2))),
  };
}

function burst(x, y, colour, count = 16) {
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + Math.random() * 0.4;
    const speed = 1 + Math.random() * 2.2;
    game.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.8,
      life: 0.7 + Math.random() * 0.4,
      colour,
    });
  }
}

let toastTimer = 0;
function toast(message) {
  toastEl.textContent = message;
  toastEl.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2200);
}

// ------------------------------------------------------------- tiny synth
// All sound is synthesised with WebAudio: no audio files, nothing to load,
// so the game stays fully offline. The context is created on the first
// user gesture, as browsers require.
let audioCtx = null;
function ensureAudio() {
  if (!game.sound) return null;
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audioCtx = new AC();
  }
  if (audioCtx.state === 'suspended') audioCtx.resume();
  return audioCtx;
}

function tone(freq, { dur = 0.16, type = 'sine', gain = 0.12, slide = 0, delay = 0 } = {}) {
  const ac = ensureAudio();
  if (!ac) return;
  const start = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), start + dur);
  amp.gain.setValueAtTime(0, start);
  amp.gain.linearRampToValueAtTime(gain, start + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

const sfx = {
  pickup() { tone(880, { dur: 0.12 }); tone(1318, { dur: 0.18, delay: 0.07 }); },
  gate() { [523, 659, 784, 1046].forEach((f, i) => tone(f, { dur: 0.22, delay: i * 0.09 })); },
  sting() { tone(220, { dur: 0.28, type: 'sawtooth', gain: 0.07, slide: -140 }); },
  hint() { tone(1174, { dur: 0.1, type: 'triangle' }); tone(1568, { dur: 0.14, type: 'triangle', delay: 0.08 }); },
  win() { [659, 784, 988, 1318].forEach((f, i) => tone(f, { dur: 0.3, delay: i * 0.12 })); },
  lose() { [392, 330, 262].forEach((f, i) => tone(f, { dur: 0.34, type: 'triangle', delay: i * 0.16 })); },
  dash() { tone(520, { dur: 0.16, type: 'triangle', gain: 0.06, slide: 420 }); },
  tick() { tone(1568, { dur: 0.05, gain: 0.05 }); },
  chirp() { tone(2400 + Math.random() * 900, { dur: 0.09, type: 'sine', gain: 0.025, slide: 500 }); },
};

function updateHud() {
  const taken = game.oranges.filter((o) => o.taken).length;
  statLevel.textContent = `Grove ${game.level}`;
  statOranges.textContent = `🍊 ${taken}/${game.oranges.length}`;
  statTime.textContent = `☀️ ${Math.max(0, Math.ceil(game.timeLeft))}`;
  statTime.classList.toggle('low', game.timeLeft <= 15 && game.state === 'playing');
  statScore.textContent = `⭐ ${game.score}`;
  footBest.textContent = game.best > 0 ? `Best score: ${game.best}` : '';
}

function showOverlay(title, text, button) {
  overlayTitle.textContent = title;
  overlayText.textContent = text;
  startButton.textContent = button;
  overlay.classList.remove('hidden');
}

function hideOverlay() {
  overlay.classList.add('hidden');
}

function startRun() {
  ensureAudio();
  game.level = 1;
  game.score = 0;
  buildLevel(1);
  game.state = 'playing';
  hideOverlay();
  toast('Gather the oranges to unlock the gate 🍊');
}

function finishLevel() {
  const bonus = Math.ceil(game.timeLeft) * 10;
  game.score += 500 + bonus;
  sfx.win();
  burst(game.player.x, game.player.y, '#ffb35c', 36);
  if (game.score > game.best) {
    game.best = game.score;
    localStorage.setItem('orange-grove-best', String(game.best));
  }
  if (game.level >= FINAL_GROVE) {
    game.state = 'victory';
    showOverlay(
      'You escaped the grove! 🎉',
      `Five groves, every orange gathered, score ${game.score}. The capybara naps under the last tree as dusk falls.`,
      'Wander again',
    );
  } else {
    game.state = 'clear';
    showOverlay(
      `Grove ${game.level} cleared! 🌿`,
      `Time bonus +${bonus}. Score ${game.score}. The next grove is bigger, and the bees are bolder.`,
      `Enter grove ${game.level + 1}`,
    );
  }
  updateHud();
}

function gameOver() {
  game.state = 'over';
  sfx.lose();
  if (game.score > game.best) {
    game.best = game.score;
    localStorage.setItem('orange-grove-best', String(game.best));
  }
  showOverlay(
    'Dusk caught you 🌙',
    `The light ran out in grove ${game.level} with score ${game.score}. The oranges will keep until tomorrow.`,
    'Try again',
  );
  updateHud();
}

function useHint() {
  if (game.state !== 'playing') return;
  if (game.hintsLeft <= 0) {
    toast('No paw prints left in this grove 🐾');
    return;
  }
  const cell = playerCell();
  const targets = game.oranges.filter((o) => !o.taken);
  const goal = targets.length > 0
    ? targets.reduce((best, o) => {
      const d = Math.abs(o.x - cell.x) + Math.abs(o.y - cell.y);
      return d < best.d ? { o, d } : best;
    }, { o: targets[0], d: Infinity }).o
    : game.gate;
  game.hintPath = findPath(game.maze, cell.x, cell.y, goal.x, goal.y);
  game.hintUntil = performance.now() + 3500;
  game.hintsLeft -= 1;
  sfx.hint();
  game.score = Math.max(0, game.score - 25);
  toast(`Paw prints! ${game.hintsLeft} hints left 🐾`);
  updateHud();
}

// Bees patrol cell to cell along real maze paths. One that smells the
// player within a few cells gives chase; otherwise it wanders. A sting
// costs daylight and score, then the bee rests while the player recovers,
// so a single bee can never chain-sting.
function updateBees(dt) {
  const p = game.player;
  const cell = playerCell();
  for (const bee of game.bees) {
    bee.phase += dt * 18;
    if (bee.rest > 0) {
      bee.rest -= dt;
      continue;
    }
    if (bee.path.length === 0) {
      const nearPlayer = Math.abs(bee.cellX - cell.x) + Math.abs(bee.cellY - cell.y) <= 5;
      bee.alert = nearPlayer;
      let goal;
      if (nearPlayer) {
        goal = cell;
      } else {
        goal = {
          x: Math.floor(Math.random() * game.maze.cols),
          y: Math.floor(Math.random() * game.maze.rows),
        };
      }
      bee.path = findPath(game.maze, bee.cellX, bee.cellY, goal.x, goal.y).slice(1);
      if (bee.path.length === 0) continue;
    }
    const next = bee.path[0];
    const tx = next.x * 2 + 1.5;
    const ty = next.y * 2 + 1.5;
    const dx = tx - bee.x;
    const dy = ty - bee.y;
    const dist = Math.hypot(dx, dy);
    const step = bee.speed * dt;
    if (dist <= step) {
      bee.x = tx;
      bee.y = ty;
      bee.cellX = next.x;
      bee.cellY = next.y;
      bee.path.shift();
      // Re-plan often while chasing so the bee tracks a moving player.
      if (Math.abs(bee.cellX - cell.x) + Math.abs(bee.cellY - cell.y) <= 5) bee.path = [];
    } else {
      bee.x += (dx / dist) * step;
      bee.y += (dy / dist) * step;
      if (dx !== 0) bee.face = dx > 0 ? 1 : -1;
    }

    if (p.hurt <= 0 && Math.hypot(p.x - bee.x, p.y - bee.y) < 0.58) {
      p.hurt = 1.8;
      game.timeLeft = Math.max(0, game.timeLeft - 6);
      game.score = Math.max(0, game.score - 50);
      game.shake = 1;
      bee.rest = 1.4;
      bee.path = [];
      burst(p.x, p.y, '#ffd23e', 18);
      sfx.sting();
      toast('Stung! −6 seconds of daylight 🐝');
      updateHud();
    }
  }
}

function update(dt) {
  if (game.state !== 'playing') return;
  game.elapsed += dt;
  game.timeLeft -= dt;
  const wholeSecond = Math.ceil(game.timeLeft);
  if (wholeSecond <= 10 && wholeSecond > 0 && wholeSecond !== game.lastTickSecond) {
    game.lastTickSecond = wholeSecond;
    sfx.tick();
  }
  if (game.timeLeft <= 0) {
    game.timeLeft = 0;
    updateHud();
    gameOver();
    return;
  }

  let ix = 0;
  let iy = 0;
  if (game.keys.has('left')) ix -= 1;
  if (game.keys.has('right')) ix += 1;
  if (game.keys.has('up')) iy -= 1;
  if (game.keys.has('down')) iy += 1;
  if (game.drag) {
    ix += game.drag.dx;
    iy += game.drag.dy;
  }
  const len = Math.hypot(ix, iy);
  const p = game.player;
  if (p.dashCd > 0) p.dashCd -= dt;
  if (p.dash > 0) p.dash -= dt;
  const speed = p.dash > 0 ? 8.6 : 4.4; // tiles per second; dash is a short burst
  p.moving = len > 0.05;
  if (p.moving) {
    const scale = speed / Math.max(1, len);
    moveAxis('x', ix * scale * dt);
    moveAxis('y', iy * scale * dt);
    if (ix !== 0) p.face = ix > 0 ? 1 : -1;
  }
  if (p.hurt > 0) p.hurt -= dt;
  if (p.dash > 0 && p.moving) burst(p.x, p.y + 0.25, '#ffe9c4', 2);

  const cell = playerCell();
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const ex = cell.x + dx;
      const ey = cell.y + dy;
      if (ex >= 0 && ey >= 0 && ex < game.maze.cols && ey < game.maze.rows) {
        game.explored.add(`${ex},${ey}`);
      }
    }
  }
  updateBees(dt);
  game.chirpIn = (game.chirpIn ?? 3) - dt;
  if (game.chirpIn <= 0) {
    game.chirpIn = 2.5 + Math.random() * 4;
    sfx.chirp();
  }

  for (const orange of game.oranges) {
    if (orange.taken) continue;
    const ox = orange.x * 2 + 1.5;
    const oy = orange.y * 2 + 1.5;
    if (Math.hypot(p.x - ox, p.y - oy) < 0.62) {
      orange.taken = true;
      const nowMs = performance.now();
      game.combo = nowMs < game.comboUntil ? game.combo + 1 : 1;
      game.comboUntil = nowMs + 12000;
      const comboBonus = (game.combo - 1) * 25;
      game.score += 150 + comboBonus;
      burst(ox, oy, '#f07f13', 20);
      const left = game.oranges.filter((o) => !o.taken).length;
      if (left === 0) {
        game.gate.open = true;
        sfx.gate();
        toast('The garden gate is open! 🚪');
      } else {
        sfx.pickup();
        toast(comboBonus > 0 ? `Combo x${game.combo}! +${comboBonus} bonus 🍊` : `Orange gathered! ${left} to go 🍊`);
      }
      updateHud();
    }
  }

  const gx = game.gate.x * 2 + 1.5;
  const gy = game.gate.y * 2 + 1.5;
  if (Math.hypot(p.x - gx, p.y - gy) < 0.6) {
    if (game.gate.open) {
      finishLevel();
      return;
    }
    if (!game.gateWarned || performance.now() - game.gateWarned > 2500) {
      game.gateWarned = performance.now();
      toast('Locked — gather every orange first 🔒');
    }
  }

  for (const particle of game.particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 3.2 * dt;
    particle.life -= dt;
  }
  game.particles = game.particles.filter((particle) => particle.life > 0);
  if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 2);
  updateHud();
}

// Deterministic per-tile decoration hash, so hedges look hand-planted but
// never shimmer between frames.
function hash2(x, y) {
  let h = Math.imul(x + 1, 374761393) + Math.imul(y + 1, 668265263);
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function drawOrange(x, y, scale, t) {
  const bob = Math.sin(t * 2.4 + x) * 2;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(scale, scale);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 26);
  glow.addColorStop(0, 'rgba(255,170,60,0.55)');
  glow.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fill();
  const body = ctx.createRadialGradient(-4, -5, 2, 0, 0, 13);
  body.addColorStop(0, '#ffb35c');
  body.addColorStop(1, '#e56e08');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2f6b3a';
  ctx.beginPath();
  ctx.ellipse(4, -12, 7, 3.4, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCapybara(x, y, face, moving, t, hurt) {
  const bob = moving ? Math.abs(Math.sin(t * 11)) * 3 : Math.sin(t * 2) * 1;
  ctx.save();
  ctx.translate(x, y - bob);
  ctx.scale(face, 1);
  if (hurt > 0 && Math.floor(t * 14) % 2 === 0) ctx.globalAlpha = 0.45;
  // shadow
  ctx.fillStyle = 'rgba(40,30,10,0.25)';
  ctx.beginPath();
  ctx.ellipse(0, 16 + bob, 17, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // body
  ctx.fillStyle = '#a9744f';
  ctx.beginPath();
  ctx.ellipse(-2, 2, 19, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  // legs
  ctx.fillStyle = '#8a5a3b';
  const step = moving ? Math.sin(t * 11) * 5 : 0;
  ctx.fillRect(-14 + step, 11, 6, 7);
  ctx.fillRect(4 - step, 11, 6, 7);
  // head and snout
  ctx.fillStyle = '#b9835a';
  ctx.beginPath();
  ctx.ellipse(13, -4, 11, 9.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c99a72';
  ctx.beginPath();
  ctx.ellipse(20, -1, 6.5, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#4a2f1d';
  ctx.beginPath();
  ctx.arc(24.5, -2.5, 1.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(13, -6, 2, 0, Math.PI * 2);
  ctx.fill();
  // ear
  ctx.fillStyle = '#8a5a3b';
  ctx.beginPath();
  ctx.arc(6, -12, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawOrange(x, y - 24 - bob, 0.62, t);
}

function drawGate(x, y, open, t) {
  ctx.save();
  ctx.translate(x, y);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 44);
  glow.addColorStop(0, open ? 'rgba(255,220,130,0.8)' : 'rgba(120,110,90,0.35)');
  glow.addColorStop(1, 'rgba(255,220,130,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#6d4a2a';
  ctx.fillRect(-19, -22, 7, 42);
  ctx.fillRect(12, -22, 7, 42);
  ctx.beginPath();
  ctx.arc(0, -20, 19, Math.PI, 0);
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#6d4a2a';
  ctx.stroke();
  if (open) {
    ctx.fillStyle = `rgba(255,236,180,${0.75 + Math.sin(t * 3) * 0.15})`;
    ctx.fillRect(-12, -20, 24, 40);
  } else {
    ctx.strokeStyle = '#8a6238';
    ctx.lineWidth = 4;
    for (let i = -1; i <= 1; i += 1) {
      ctx.beginPath();
      ctx.moveTo(i * 9, -18);
      ctx.lineTo(i * 9, 20);
      ctx.stroke();
    }
    ctx.fillStyle = '#3d3d3d';
    ctx.beginPath();
    ctx.arc(0, 2, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd76a';
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBee(x, y, bee, t) {
  const hover = Math.sin(t * 6 + bee.phase) * 2.5;
  ctx.save();
  ctx.translate(x, y + hover);
  ctx.scale(bee.face, 1);
  ctx.fillStyle = 'rgba(40,30,10,0.22)';
  ctx.beginPath();
  ctx.ellipse(0, 15 - hover, 11, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  // wings, flapping fast enough to blur
  const flap = Math.sin(bee.phase * 2.2) * 0.55;
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.rotate(side * (0.5 + flap));
    ctx.beginPath();
    ctx.ellipse(-3, -11, 10, 4.6, -0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // striped body
  ctx.fillStyle = '#ffc92e';
  ctx.beginPath();
  ctx.ellipse(0, 0, 14, 10.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 0, 14, 10.5, 0, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#33302a';
  ctx.fillRect(-9, -11, 5, 22);
  ctx.fillRect(0, -11, 5, 22);
  ctx.restore();
  // stinger and cross little face
  ctx.fillStyle = '#33302a';
  ctx.beginPath();
  ctx.moveTo(-13, -3);
  ctx.lineTo(-20, 0);
  ctx.lineTo(-13, 3);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(9, -2.5, 1.9, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#33302a';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(5, -7.5);
  ctx.lineTo(12, -5);
  ctx.stroke();
  ctx.restore();
}

function render(now) {
  const t = now / 1000;
  const width = 960; // design pixels; fitCanvas scales the backing store
  const height = 640;
  const p = game.player;
  const viewTilesX = width / TILE;
  const viewTilesY = height / TILE;
  let camX = p.x - viewTilesX / 2;
  let camY = p.y - viewTilesY / 2;
  camX = Math.max(-1, Math.min(game.tileCols - viewTilesX + 1, camX));
  camY = Math.max(-1, Math.min(game.tileRows - viewTilesY + 1, camY));
  if (game.shake > 0) {
    camX += (Math.random() - 0.5) * game.shake * 0.3;
    camY += (Math.random() - 0.5) * game.shake * 0.3;
  }
  const toPx = (tx, ty) => [(tx - camX) * TILE, (ty - camY) * TILE];

  // Ground: warm dusk gradient with a soft checker of grass.
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#f6d9a8');
  sky.addColorStop(1, '#eec27f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const startTx = Math.max(0, Math.floor(camX));
  const startTy = Math.max(0, Math.floor(camY));
  const endTx = Math.min(game.tileCols - 1, Math.ceil(camX + viewTilesX));
  const endTy = Math.min(game.tileRows - 1, Math.ceil(camY + viewTilesY));

  for (let ty = startTy; ty <= endTy; ty += 1) {
    for (let tx = startTx; tx <= endTx; tx += 1) {
      const [px, py] = toPx(tx, ty);
      if (!isSolid(tx, ty)) {
        ctx.fillStyle = (tx + ty) % 2 === 0 ? '#a8c686' : '#9cbc78';
        ctx.fillRect(px, py, TILE + 1, TILE + 1);
        const h = hash2(tx, ty);
        if (h > 0.72) {
          ctx.fillStyle = h > 0.9 ? '#fff3c9' : '#8fb46a';
          ctx.beginPath();
          ctx.arc(px + 8 + h * 30, py + 10 + ((h * 37) % 1) * 28, h > 0.9 ? 2.4 : 3.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  // Hint paw prints.
  if (performance.now() < game.hintUntil && game.hintPath.length > 1) {
    ctx.fillStyle = 'rgba(255,250,230,0.9)';
    game.hintPath.slice(1, 14).forEach((cell, i) => {
      const [px, py] = toPx(cell.x * 2 + 1.5, cell.y * 2 + 1.5);
      ctx.globalAlpha = Math.max(0.25, 1 - i * 0.06);
      ctx.beginPath();
      ctx.ellipse(px, py, 5, 4, 0.4, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  drawGate(...toPx(game.gate.x * 2 + 1.5, game.gate.y * 2 + 1.5), game.gate.open, t);
  for (const orange of game.oranges) {
    if (!orange.taken) drawOrange(...toPx(orange.x * 2 + 1.5, orange.y * 2 + 1.5), 1, t + orange.bob);
  }

  // Hedges drawn after pickups so the grove feels layered.
  for (let ty = startTy; ty <= endTy; ty += 1) {
    for (let tx = startTx; tx <= endTx; tx += 1) {
      if (!isSolid(tx, ty)) continue;
      const [px, py] = toPx(tx, ty);
      const h = hash2(tx * 3, ty * 3);
      ctx.fillStyle = '#2c5c33';
      ctx.beginPath();
      ctx.roundRect(px - 2, py - 2, TILE + 4, TILE + 4, 14);
      ctx.fill();
      ctx.fillStyle = h > 0.5 ? '#357040' : '#2f683a';
      ctx.beginPath();
      ctx.arc(px + 12 + h * 22, py + 14 + ((h * 53) % 1) * 18, 13, 0, Math.PI * 2);
      ctx.arc(px + 30 - h * 14, py + 30 - ((h * 29) % 1) * 14, 11, 0, Math.PI * 2);
      ctx.fill();
      if (h > 0.78) {
        ctx.fillStyle = '#f07f13';
        ctx.beginPath();
        ctx.arc(px + 10 + h * 26, py + 12 + ((h * 71) % 1) * 24, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  for (const particle of game.particles) {
    const [px, py] = toPx(particle.x, particle.y);
    ctx.globalAlpha = Math.min(1, particle.life * 1.6);
    ctx.fillStyle = particle.colour;
    ctx.beginPath();
    ctx.arc(px, py, 3.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  for (const bee of game.bees) {
    drawBee(...toPx(bee.x, bee.y), bee, t);
    if (bee.alert && bee.rest <= 0) {
      const [bx, by] = toPx(bee.x, bee.y);
      ctx.fillStyle = '#e5482e';
      ctx.font = '800 19px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', bx, by - 24 + Math.sin(t * 8) * 2);
    }
  }
  drawCapybara(...toPx(p.x, p.y), p.face, p.moving, t, p.hurt);

  // Fog of dusk: a soft window of light around the player.
  const [playerPx, playerPy] = toPx(p.x, p.y);
  const daylight = Math.max(0, Math.min(1, game.timeLeft / game.totalTime));
  const dusk = 1 - daylight; // 0 at noon-bright start, 1 as the light dies
  const fog = ctx.createRadialGradient(
    playerPx, playerPy, TILE * (2.9 - dusk * 0.7),
    playerPx, playerPy, TILE * (7 - dusk * 1.1),
  );
  fog.addColorStop(0, 'rgba(30,32,54,0)');
  fog.addColorStop(0.72, `rgba(30,32,54,${0.3 + dusk * 0.24})`);
  fog.addColorStop(1, `rgba(24,26,48,${0.8 + dusk * 0.14})`);
  ctx.fillStyle = fog;
  ctx.fillRect(0, 0, width, height);

  if (game.gate.open && game.state === 'playing') {
    const [gxPx, gyPx] = toPx(game.gate.x * 2 + 1.5, game.gate.y * 2 + 1.5);
    if (gxPx < -30 || gxPx > width + 30 || gyPx < -30 || gyPx > height + 30) {
      const angle = Math.atan2(gyPx - playerPy, gxPx - playerPx);
      const ax = playerPx + Math.cos(angle) * 74;
      const ay = playerPy + Math.sin(angle) * 74;
      ctx.save();
      ctx.translate(ax, ay);
      ctx.rotate(angle);
      ctx.fillStyle = `rgba(255,199,64,${0.75 + Math.sin(t * 5) * 0.25})`;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-8, -9);
      ctx.lineTo(-3, 0);
      ctx.lineTo(-8, 9);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  drawMinimap();
}

function drawMinimap() {
  const size = minimap.width;
  mctx.clearRect(0, 0, size, size);
  if (!game.maze) return;
  const cw = size / game.maze.cols;
  const ch = size / game.maze.rows;
  for (const key of game.explored) {
    const [x, y] = key.split(',').map(Number);
    mctx.fillStyle = 'rgba(190,220,150,0.85)';
    mctx.fillRect(x * cw + 0.5, y * ch + 0.5, cw - 1, ch - 1);
  }
  for (const orange of game.oranges) {
    if (orange.taken) continue;
    mctx.fillStyle = '#f07f13';
    mctx.beginPath();
    mctx.arc((orange.x + 0.5) * cw, (orange.y + 0.5) * ch, Math.max(2.4, cw * 0.24), 0, Math.PI * 2);
    mctx.fill();
  }
  for (const bee of game.bees) {
    if (!game.explored.has(`${bee.cellX},${bee.cellY}`)) continue;
    mctx.fillStyle = '#e5482e';
    mctx.beginPath();
    mctx.arc((bee.cellX + 0.5) * cw, (bee.cellY + 0.5) * ch, Math.max(2.2, cw * 0.22), 0, Math.PI * 2);
    mctx.fill();
  }
  mctx.fillStyle = game.gate.open ? '#ffd76a' : '#9a8f7a';
  mctx.fillRect(game.gate.x * cw + 1, game.gate.y * ch + 1, cw - 2, ch - 2);
  const cell = playerCell();
  mctx.fillStyle = '#fff7e8';
  mctx.strokeStyle = '#7a4a21';
  mctx.beginPath();
  mctx.arc((cell.x + 0.5) * cw, (cell.y + 0.5) * ch, Math.max(3, cw * 0.3), 0, Math.PI * 2);
  mctx.fill();
  mctx.stroke();
}

// ------------------------------------------------------------------ input
const KEYMAP = {
  arrowup: 'up', w: 'up',
  arrowdown: 'down', s: 'down',
  arrowleft: 'left', a: 'left',
  arrowright: 'right', d: 'right',
};

window.addEventListener('keydown', (event) => {
  const key = event.key.toLowerCase();
  if (KEYMAP[key]) {
    game.keys.add(KEYMAP[key]);
    event.preventDefault();
  } else if ((key === 'shift' || key === ' ') && game.state === 'playing') {
    event.preventDefault();
    tryDash();
  } else if (key === 'h') useHint();
  else if (key === 'p' || key === 'escape') togglePause();
  else if (key === 'm') toggleSound();
  else if ((key === ' ' || key === 'enter') && game.state !== 'playing') {
    event.preventDefault();
    advance();
  }
});
window.addEventListener('keyup', (event) => {
  const key = event.key.toLowerCase();
  if (KEYMAP[key]) game.keys.delete(KEYMAP[key]);
});

function tryDash() {
  const p = game.player;
  if (game.state !== 'playing' || p.dashCd > 0 || !p.moving) return;
  p.dash = 0.18;
  p.dashCd = 1.6;
  sfx.dash();
}

function togglePause() {
  if (game.state === 'playing') {
    game.state = 'paused';
    showOverlay('Paused 🌿', 'The grove waits. The light, kindly, waits too.', 'Keep wandering');
  } else if (game.state === 'paused') {
    game.state = 'playing';
    hideOverlay();
  }
}

function toggleSound() {
  game.sound = !game.sound;
  document.getElementById('btn-sound').textContent = game.sound ? '🔊' : '🔇';
  document.getElementById('btn-sound').setAttribute('aria-pressed', String(game.sound));
  toast(game.sound ? 'Sound on 🔊' : 'Sound off 🔇');
}

function advance() {
  if (game.state === 'menu' || game.state === 'over' || game.state === 'victory') startRun();
  else if (game.state === 'clear') {
    game.level += 1;
    buildLevel(game.level);
    game.state = 'playing';
    hideOverlay();
    toast(`Grove ${game.level} — bigger hedges, bolder bees 🌿`);
  } else if (game.state === 'paused') togglePause();
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state === 'playing') togglePause();
});
startButton.addEventListener('click', advance);
document.getElementById('btn-hint').addEventListener('click', useHint);
document.getElementById('btn-pause').addEventListener('click', togglePause);
document.getElementById('btn-sound').addEventListener('click', toggleSound);

// Touch / mouse drag acts as a soft joystick from where the finger lands.
const stage = document.getElementById('stage');
stage.addEventListener('pointerdown', (event) => {
  if (game.state !== 'playing') return;
  game.drag = { startX: event.clientX, startY: event.clientY, dx: 0, dy: 0 };
  stage.setPointerCapture(event.pointerId);
});
stage.addEventListener('pointermove', (event) => {
  if (!game.drag) return;
  game.drag.dx = Math.max(-1, Math.min(1, (event.clientX - game.drag.startX) / 46));
  game.drag.dy = Math.max(-1, Math.min(1, (event.clientY - game.drag.startY) / 46));
});
const endDrag = () => { game.drag = null; };
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);

// Keep the canvas crisp on retina screens without changing game coordinates.
function fitCanvas() {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = 960 * ratio;
  canvas.height = 640 * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

// ------------------------------------------------------------------- boot
buildLevel(1);
if (params.get('demo') === '1') {
  game.level = Math.max(1, Math.min(FINAL_GROVE, Number(params.get('grove') || 1)));
  buildLevel(game.level);
  game.state = 'playing';
  hideOverlay();
  // Walk the player a little way in so screenshots show the grove, not a corner.
  // ?shot=cover|bees|gate stages a specific moment for screenshot tooling.
  const shot = params.get('shot') || 'cover';
  const revealAround = (cx, cy, radius) => {
    for (let y = cy - radius; y <= cy + radius; y += 1) {
      for (let x = cx - radius; x <= cx + radius; x += 1) {
        if (x >= 0 && y >= 0 && x < game.maze.cols && y < game.maze.rows) {
          game.explored.add(`${x},${y}`);
        }
      }
    }
  };
  const placeAt = (cell) => {
    game.player.x = cell.x * 2 + 1.5;
    game.player.y = cell.y * 2 + 1.5;
    revealAround(cell.x, cell.y, 4);
  };
  if (shot === 'gate') {
    game.oranges.forEach((orange) => { orange.taken = true; });
    game.gate.open = true;
    game.score = 900;
    const path = findPath(game.maze, 0, 0, game.gate.x, game.gate.y);
    placeAt(path[Math.max(0, path.length - 3)]);
    path.forEach((cell) => game.explored.add(`${cell.x},${cell.y}`));
  } else if (shot === 'bees') {
    const path = findPath(game.maze, 0, 0, game.oranges[0].x, game.oranges[0].y);
    const here = path[Math.min(7, path.length - 1)];
    placeAt(here);
    game.bees.slice(0, 3).forEach((bee, i) => {
      const cell = path[Math.min(path.length - 1, 9 + i * 2)] || here;
      bee.x = cell.x * 2 + 1.5;
      bee.y = cell.y * 2 + 1.5;
      bee.cellX = cell.x;
      bee.cellY = cell.y;
      bee.alert = true;
    });
    game.oranges[0].taken = true;
    game.score = 450;
  } else {
    const path = findPath(game.maze, 0, 0, game.oranges[0].x, game.oranges[0].y);
    const here = path[Math.min(5, path.length - 1)];
    placeAt(here);
    const beeCell = path[Math.min(path.length - 1, 8)] || here;
    if (game.bees[0]) {
      game.bees[0].x = beeCell.x * 2 + 1.5;
      game.bees[0].y = beeCell.y * 2 + 1.5;
      game.bees[0].cellX = beeCell.x;
      game.bees[0].cellY = beeCell.y;
    }
    game.score = 300;
  }
  updateHud();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  render(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Small handle for automated checks and screenshot tooling.
window.__orangeGrove = { game, buildLevel, startRun, useHint, mulberry32 };
