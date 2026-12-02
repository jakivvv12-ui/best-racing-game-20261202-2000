// Neon Apex GP: race flow, input and the main loop. Three laps against five
// rivals on a circuit with a hairpin, a chicane and boost pads on the line.

import { SAMPLE_COUNT, TOTAL_LAPS, WORLD, normalAt, pointAt } from './track.js';
import { collideCars, createCar, placeCarAt, raceOrder, updateAI, updatePlayer } from './cars.js';
import { drawScene, formatTime } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const TIME_LIMIT = 240;

const RIVALS = [
  ['Vex', '#e33f3f', '#ffd34d', 1.0],
  ['Mira', '#3f7fe3', '#eef4ff', 0.98],
  ['Sol', '#f28c28', '#20304a', 0.96],
  ['Kite', '#9b59d0', '#ffd34d', 0.95],
  ['Rune', '#2bb3a3', '#eef4ff', 0.93],
];

const keys = new Set();
const pointer = { down: false, x: 0, y: 0 };

const state = {
  phase: 'title',
  cars: [],
  player: null,
  totalLaps: TOTAL_LAPS,
  time: 0,
  countdown: 0,
  goFlash: 0,
  position: 6,
  bestLap: null,
  lapStart: 0,
  message: '',
  messageTimer: 0,
  won: false,
  resultLines: [],
  particles: [],
  skids: [],
  camera: { x: WORLD.width / 2, y: WORLD.height / 2, zoom: 0.45 },
};

function overviewCamera() {
  const zoom = Math.min(canvas.width / WORLD.width, canvas.height / WORLD.height) * 1.02;
  return { x: WORLD.width / 2, y: WORLD.height / 2, zoom };
}

function resetRace() {
  state.cars = RIVALS.map(([name, color, accent, skill], i) => createCar(name, color, accent, false, i, skill));
  state.player = createCar('You', '#ffd34d', '#20304a', true, 5);
  state.cars.push(state.player);
  state.time = 0;
  state.bestLap = null;
  state.lapStart = 0;
  state.message = '';
  state.messageTimer = 0;
  state.won = false;
  state.resultLines = [];
  state.particles = [];
  state.skids = [];
  state.position = state.cars.length;
  state.camera = overviewCamera();
}

function startCountdown() {
  resetRace();
  state.phase = 'countdown';
  state.countdown = 3.2;
}

function finishRace(won, headline) {
  state.phase = 'finished';
  state.won = won;
  const order = raceOrder(state.cars);
  state.position = order.indexOf(state.player) + 1;
  const winner = order[0];
  state.resultLines = [
    headline,
    `Position ${state.position} of ${state.cars.length} · Time ${formatTime(state.time)}`,
    state.bestLap !== null ? `Best lap ${formatTime(state.bestLap)}` : 'No completed lap',
    won ? 'Clean lines win races.' : `${winner.name} took the flag. Brake earlier into the hairpin.`,
  ];
  state.camera = overviewCamera();
}

function readInput() {
  const left = keys.has('ArrowLeft') || keys.has('a');
  const right = keys.has('ArrowRight') || keys.has('d');
  const input = {
    throttle: keys.has('ArrowUp') || keys.has('w'),
    brake: keys.has('ArrowDown') || keys.has('s'),
    drift: keys.has(' '),
    steer: (right ? 1 : 0) - (left ? 1 : 0),
  };
  if (pointer.down && state.phase === 'racing') {
    const rect = canvas.getBoundingClientRect();
    const px = (pointer.x - rect.left) * (canvas.width / rect.width);
    const py = (pointer.y - rect.top) * (canvas.height / rect.height);
    const wx = state.camera.x + (px - canvas.width / 2) / state.camera.zoom;
    const wy = state.camera.y + (py - canvas.height / 2) / state.camera.zoom;
    let diff = Math.atan2(wy - state.player.y, wx - state.player.x) - state.player.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    input.steer = Math.max(-1, Math.min(1, diff * 1.9));
    input.throttle = true;
  }
  return input;
}

function spawnEffects(dt) {
  const player = state.player;
  if (player.drifting || player.offTrack) {
    state.particles.push({
      x: player.x - Math.cos(player.heading) * 18,
      y: player.y - Math.sin(player.heading) * 18,
      vx: -player.vx * 0.12, vy: -player.vy * 0.12,
      life: 0.7, max: 0.7, size: 7 + Math.random() * 6,
      color: player.offTrack ? '#b8a06a' : '#dfe6f0',
    });
    state.skids.push({ x1: player.x - 4, y1: player.y - 4, x2: player.x + 4, y2: player.y + 4 });
    if (state.skids.length > 220) state.skids.shift();
  }
  if (player.boost > 0) {
    state.particles.push({
      x: player.x - Math.cos(player.heading) * 24,
      y: player.y - Math.sin(player.heading) * 24,
      vx: -player.vx * 0.25, vy: -player.vy * 0.25,
      life: 0.35, max: 0.35, size: 5,
      color: '#54e0ff',
    });
  }
  for (const p of state.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
}

function step(dt) {
  if (state.phase === 'countdown') {
    state.countdown -= dt;
    if (state.countdown <= 0) {
      state.phase = 'racing';
      state.goFlash = 0.9;
      state.lapStart = 0;
    }
    return;
  }
  if (state.phase !== 'racing') return;

  state.time += dt;
  state.goFlash = Math.max(0, state.goFlash - dt);
  state.messageTimer -= dt;
  if (state.messageTimer <= 0) state.message = '';

  const lapsBefore = state.player.lapsDone;
  updatePlayer(state.player, readInput(), dt, state.totalLaps, state.time);
  for (const car of state.cars) {
    if (!car.isPlayer) updateAI(car, dt, state.totalLaps, state.time, state.player.raceDistance);
  }
  collideCars(state.cars);
  spawnEffects(dt);

  if (state.player.lapsDone > lapsBefore && state.player.finishedAt === null) {
    const lapTime = state.time - state.lapStart;
    if (state.bestLap === null || lapTime < state.bestLap) state.bestLap = lapTime;
    state.lapStart = state.time;
    state.message = state.player.lapsDone === state.totalLaps - 1 ? 'FINAL LAP' : `LAP ${state.player.lapsDone + 1}`;
    state.messageTimer = 2;
  }

  const order = raceOrder(state.cars);
  state.position = order.indexOf(state.player) + 1;

  const lookX = state.player.x + state.player.vx * 0.22;
  const lookY = state.player.y + state.player.vy * 0.22;
  state.camera.x += (lookX - state.camera.x) * Math.min(1, dt * 5);
  state.camera.y += (lookY - state.camera.y) * Math.min(1, dt * 5);
  state.camera.zoom += (1.04 - state.camera.zoom) * Math.min(1, dt * 2.5);

  if (state.player.finishedAt !== null) {
    finishRace(state.position === 1, state.position === 1 ? 'You took the chequered flag!' : 'You crossed the line.');
  } else if (state.time > TIME_LIMIT) {
    finishRace(false, 'Time expired before the finish.');
  }
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  step(dt);
  drawScene(ctx, state);
  requestAnimationFrame(frame);
}

function activate() {
  if (state.phase === 'title' || state.phase === 'finished') startCountdown();
}

window.addEventListener('keydown', (event) => {
  keys.add(event.key.length === 1 ? event.key.toLowerCase() : event.key);
  if (event.key === 'Enter') activate();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(event.key)) event.preventDefault();
});
window.addEventListener('keyup', (event) => {
  keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
});
canvas.addEventListener('pointerdown', (event) => {
  pointer.down = true;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  activate();
});
window.addEventListener('pointermove', (event) => {
  pointer.x = event.clientX;
  pointer.y = event.clientY;
});
window.addEventListener('pointerup', () => { pointer.down = false; });

// Deterministic screenshot states: ?shot=start|play|drift|end
function setupShot(kind) {
  resetRace();
  if (kind === 'start') {
    state.phase = 'countdown';
    state.countdown = 2.4;
    state.camera = overviewCamera();
  } else if (kind === 'play') {
    state.phase = 'racing';
    state.time = 42.3;
    state.bestLap = 38.6;
    state.player.lapsDone = 1;
    placeCarAt(state.player, SAMPLE_COUNT * 0.3, -12, 430);
    state.player.boost = 0.8;
    state.cars.forEach((car, i) => {
      if (!car.isPlayer) {
        car.lapsDone = 1;
        placeCarAt(car, SAMPLE_COUNT * 0.3 + (i - 2) * 7, (i % 2 ? 26 : -30), 400);
      }
    });
    state.camera = { x: state.player.x, y: state.player.y, zoom: 1.05 };
    for (let i = 0; i < 8; i++) {
      state.particles.push({ x: state.player.x - i * 9, y: state.player.y + (i % 3) * 4, vx: 0, vy: 0, life: 0.3, max: 0.35, size: 5, color: '#54e0ff' });
    }
  } else if (kind === 'drift') {
    state.phase = 'racing';
    state.time = 71.2;
    state.bestLap = 39.4;
    state.player.lapsDone = 1;
    placeCarAt(state.player, 78, 34, 250);
    state.player.heading += 0.55;
    state.player.drifting = true;
    state.cars.forEach((car, i) => {
      if (!car.isPlayer) {
        car.lapsDone = 1;
        placeCarAt(car, 78 + (i - 2) * 9, i % 2 ? -24 : 18, 300);
      }
    });
    for (let i = 0; i < 12; i++) {
      const p = 78 - i * 1.3;
      const [cx, cy] = pointAt(p);
      const [nx, ny] = normalAt(p);
      const lat = 34 - i * 1.5;
      state.skids.push({ x1: cx + nx * lat - 5, y1: cy + ny * lat - 5, x2: cx + nx * lat + 5, y2: cy + ny * lat + 5 });
      state.particles.push({ x: cx + nx * lat, y: cy + ny * lat, vx: 0, vy: 0, life: 0.6, max: 0.7, size: 8 + i * 0.5, color: '#dfe6f0' });
    }
    state.camera = { x: state.player.x, y: state.player.y, zoom: 1.05 };
  } else if (kind === 'end') {
    state.phase = 'racing';
    state.time = 118.4;
    state.bestLap = 37.9;
    state.player.lapsDone = state.totalLaps;
    state.player.finishedAt = 118.4;
    placeCarAt(state.player, 5, -8, 130);
    state.cars.forEach((car, i) => {
      if (!car.isPlayer) {
        car.lapsDone = 2;
        placeCarAt(car, SAMPLE_COUNT - 14 - i * 8, i % 2 ? 24 : -26, 360);
      }
    });
    finishRace(true, 'You took the chequered flag!');
  }
  const order = raceOrder(state.cars);
  state.position = order.indexOf(state.player) + 1;
  if (kind === 'end') state.position = 1;
  drawScene(ctx, state);
}

const shot = new URLSearchParams(location.search).get('shot');
if (shot) {
  setupShot(shot);
} else {
  resetRace();
  requestAnimationFrame(frame);
}
