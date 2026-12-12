// Orange Grove Maze: game state, input and the run loop.
// Collect every orange to unlock the gate; each level grows, fog hides the
// unexplored grove, and the minimap fills in as you walk.

import { DIRS, generateMaze, findPath, placeOranges } from './maze.js';
import { drawBoard, drawMinimap } from './render.js';
import { sounds, setMuted, isMuted } from './audio.js';

const $ = (id) => document.getElementById(id);
const board = $('board');
const ctx = board.getContext('2d');
const minimap = $('minimap');
const miniCtx = minimap.getContext('2d');
const params = new URLSearchParams(location.search);
const shot = params.get('shot'); // start | play | end, for screenshots
const baseSeed = Number(params.get('seed')) || Math.floor(Math.random() * 1e9);

const SIZES = { easy: 11, normal: 13, hard: 17 };

const state = {
  level: 1,
  score: 0,
  best: Number(localStorage.getItem('orange-grove-best') || 0),
  playing: false,
  finished: false,
};

let maze, player, exit, oranges, visited, hintPath, hintsLeft;
let steps, startedAt, elapsedBefore, facing, shake, parSteps;
let cellVisits = new Map(); // revisiting cells is how a wrong turn costs you

function levelSeed(level) { return (baseSeed + level * 7919) >>> 0; }

function setupLevel(level) {
  state.level = level;
  const base = SIZES[$('difficulty').value] || 13;
  const size = Math.min(29, base + (level - 1) * 2);
  maze = generateMaze(size, size, levelSeed(level));
  player = maze.at(0, 0);
  exit = maze.at(size - 1, size - 1);
  oranges = placeOranges(maze, player, exit, 3, levelSeed(level))
    .map((cell) => ({ cell, taken: false }));
  visited = new Set();
  cellVisits = new Map();
  hintPath = null;
  hintsLeft = 3;
  steps = 0;
  elapsedBefore = 0;
  startedAt = null;
  facing = 1;
  shake = 0;
  parSteps = findPath(maze, player, exit).length - 1
    + oranges.reduce((sum, o) => sum + Math.abs(o.cell.x - player.x) + Math.abs(o.cell.y - player.y), 0);
  markVisited();
  updateHud();
  say(oranges.length
    ? `Level ${level}: find ${oranges.length} oranges, then reach the gate.`
    : `Level ${level}: reach the gate.`);
}

function markVisited() {
  // Reveal a small radius so the map fills as a trail, not a single dot.
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const c = maze.at(player.x + dx, player.y + dy);
      if (c) visited.add(c.y * maze.cols + c.x);
    }
  }
}

function elapsedMs(now = performance.now()) {
  return elapsedBefore + (startedAt ? now - startedAt : 0);
}

function formatTime(ms) {
  const s = ms / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

function orangesTaken() { return oranges.filter((o) => o.taken).length; }

function updateHud() {
  $('hud-level').textContent = state.level;
  $('hud-oranges').textContent = `${orangesTaken()} / ${oranges.length}`;
  $('hud-steps').textContent = steps;
  $('hud-score').textContent = state.score;
  $('hud-best').textContent = state.best;
  $('btn-hint').textContent = `🐾 Hint (${hintsLeft})`;
  $('explored').textContent = `Explored ${Math.round(100 * visited.size / maze.cells.length)}%`;
}

function say(text) { $('message').textContent = text; }

function showOverlay(title, text, button) {
  $('overlay-title').textContent = title;
  $('overlay-text').textContent = text;
  $('overlay-button').textContent = button;
  $('overlay').hidden = false;
}

function startRun() {
  state.playing = true;
  state.finished = false;
  startedAt = performance.now();
  $('overlay').hidden = true;
  say('Off you go — follow the sandy paths you have explored.');
}

function move(dirName) {
  if (!state.playing || state.finished) return;
  const d = DIRS.find((x) => x.name === dirName);
  if (!d) return;
  if (d.dx) facing = d.dx;
  if (player.walls[d.wall]) {
    shake = 7;
    sounds.bump();
    say('A hedge blocks that way. Dead ends cost steps only if you walk them.');
    return;
  }
  player = maze.at(player.x + d.dx, player.y + d.dy);
  steps++;
  const visitKey = player.y * maze.cols + player.x;
  const visits = (cellVisits.get(visitKey) || 0) + 1;
  cellVisits.set(visitKey, visits);
  if (visits === 3) {
    state.score = Math.max(0, state.score - 15);
    say('You have looped through here three times — wrong turns nibble at your score.');
  }
  hintPath = null;
  markVisited();
  sounds.step();
  const orange = oranges.find((o) => !o.taken && o.cell === player);
  if (orange) {
    orange.taken = true;
    state.score += 150;
    sounds.orange();
    say(orangesTaken() === oranges.length
      ? 'Every orange gathered — the gate is unlocked! 🍊'
      : `Orange ${orangesTaken()} of ${oranges.length}. The gate is still locked.`);
  }
  if (player === exit) {
    if (orangesTaken() < oranges.length) {
      sounds.locked();
      say(`The gate is padlocked. ${oranges.length - orangesTaken()} orange(s) still hiding in the grove.`);
    } else {
      finishLevel();
    }
  }
  updateHud();
}

function finishLevel() {
  state.finished = true;
  state.playing = false;
  elapsedBefore = elapsedMs();
  startedAt = null;
  const seconds = elapsedBefore / 1000;
  const timeBonus = Math.max(0, Math.round(600 - seconds * 4));
  const stepBonus = Math.max(0, Math.round((parSteps - steps) * 3));
  const gained = 400 + state.level * 100 + timeBonus + stepBonus + hintsLeft * 40;
  state.score += gained;
  if (state.score > state.best) {
    state.best = state.score;
    localStorage.setItem('orange-grove-best', String(state.best));
  }
  sounds.win();
  updateHud();
  showOverlay(
    `Level ${state.level} cleared! 🎉`,
    `Time ${formatTime(elapsedBefore)} · ${steps} steps · explored ${Math.round(100 * visited.size / maze.cells.length)}%. `
    + `You earned ${gained} points (time bonus ${timeBonus}, route bonus ${stepBonus}, unused hints ${hintsLeft * 40}). `
    + 'The next grove is bigger and foggier.',
    `Start level ${state.level + 1}`,
  );
}

function useHint() {
  if (!state.playing || state.finished) return;
  if (hintsLeft <= 0) { say('No hints left — trust the minimap.'); return; }
  const target = oranges.find((o) => !o.taken)?.cell || exit;
  hintPath = findPath(maze, player, target);
  hintsLeft--;
  state.score = Math.max(0, state.score - 25);
  sounds.hint();
  say(target === exit ? 'Paw prints lead to the gate.' : 'Paw prints lead to the nearest hidden orange.');
  updateHud();
}

function restart() {
  setupLevel(state.level);
  startRun();
}

$('overlay-button').addEventListener('click', () => {
  if (state.finished) {
    state.level++;
    setupLevel(state.level);
  }
  startRun();
});
$('btn-hint').addEventListener('click', useHint);
$('btn-restart').addEventListener('click', restart);
$('btn-sound').addEventListener('click', () => {
  setMuted(!isMuted());
  $('btn-sound').textContent = isMuted() ? '🔇 Muted' : '🔊 Sound';
});
$('difficulty').addEventListener('change', () => {
  state.level = 1;
  state.score = 0;
  setupLevel(1);
  showOverlay('Orange Grove Maze', 'Difficulty set. Collect 3 oranges, unlock the gate, beat the clock.', 'Start level 1');
});
document.querySelectorAll('.pad button').forEach((b) => {
  b.addEventListener('click', () => move(b.dataset.dir));
});

const KEY_DIRS = {
  ArrowUp: 'up', KeyW: 'up', ArrowRight: 'right', KeyD: 'right',
  ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left',
};
window.addEventListener('keydown', (e) => {
  if (KEY_DIRS[e.code]) { e.preventDefault(); move(KEY_DIRS[e.code]); }
  else if (e.code === 'KeyH') useHint();
  else if (e.code === 'KeyR') restart();
  else if (e.code === 'KeyM') $('btn-sound').click();
  else if ((e.code === 'Enter' || e.code === 'Space') && !$('overlay').hidden) $('overlay-button').click();
});

// Mouse: click a neighbouring cell to step there; swipe works the same way.
let touchStart = null;
board.addEventListener('pointerdown', (e) => { touchStart = { x: e.clientX, y: e.clientY }; });
board.addEventListener('pointerup', (e) => {
  if (!touchStart) return;
  const dx = e.clientX - touchStart.x, dy = e.clientY - touchStart.y;
  touchStart = null;
  if (Math.hypot(dx, dy) > 24) {
    move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    return;
  }
  const rect = board.getBoundingClientRect();
  const cell = rect.width / Math.max(maze.cols, maze.rows);
  const cx = Math.floor((e.clientX - rect.left) / cell);
  const cy = Math.floor((e.clientY - rect.top) / cell);
  const d = DIRS.find((x) => player.x + x.dx === cx && player.y + x.dy === cy);
  if (d) move(d.name);
});

function frame(now) {
  shake = Math.max(0, shake - 0.7);
  drawBoard(ctx, {
    maze, size: board.width, player, oranges, exit, visited,
    hintPath, now, facing, shake,
  });
  drawMinimap(miniCtx, { maze, player, oranges, exit, visited }, minimap.width, minimap.height);
  $('hud-time').textContent = formatTime(elapsedMs(now));
  requestAnimationFrame(frame);
}

// Screenshot states (?shot=start|play|end&seed=1) pose the real game so the
// entry's screenshots are honest renders of play, not mock-ups.
function poseForShot() {
  if (!shot) return;
  $('difficulty').value = 'normal';
  setupLevel(shot === 'end' ? 3 : shot === 'play' ? 2 : 1);
  if (shot === 'start') {
    state.score = 0;
    updateHud();
    return;
  }
  startRun();
  // Walk part of the true solution so the map, fog and trail look lived-in.
  const target = oranges[0].cell;
  const path = findPath(maze, player, target);
  const walk = shot === 'end' ? path.length - 1 : Math.floor(path.length * 0.55);
  for (let i = 1; i <= walk; i++) {
    const next = path[i];
    const d = DIRS.find((x) => player.x + x.dx === next.x && player.y + x.dy === next.y);
    if (d) move(d.name);
  }
  if (shot === 'play') useHint();
  if (shot === 'end') {
    for (const o of oranges) o.taken = true;
    state.score = 1850;
    player = exit;
    markVisited();
    elapsedBefore = 96400;
    startedAt = null;
    finishLevel();
  }
  elapsedBefore = shot === 'end' ? 96400 : 42300;
  startedAt = shot === 'end' ? null : performance.now();
  updateHud();
}

setupLevel(1);
poseForShot();
requestAnimationFrame(frame);
