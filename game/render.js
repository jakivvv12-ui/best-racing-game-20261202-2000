// Rendering for Neon Apex GP: track, cars, effects and the HUD. Everything is
// drawn on one canvas so screenshots show the whole game state at a glance.

import { BOOST_PADS, SAMPLES, SAMPLE_COUNT, TRACK_WIDTH, WORLD, normalAt, pointAt, tangentAt } from './track.js';
import { CAR_LENGTH, CAR_WIDTH, speedKmh } from './cars.js';

export function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function seeded(seed) {
  let value = seed;
  return () => {
    value = (value * 1103515245 + 12345) % 2147483648;
    return value / 2147483648;
  };
}

const TREES = (() => {
  const rand = seeded(20261203);
  const trees = [];
  for (let i = 0; i < 260 && trees.length < 90; i++) {
    const x = 80 + rand() * (WORLD.width - 160);
    const y = 80 + rand() * (WORLD.height - 160);
    let clear = true;
    for (let s = 0; s < SAMPLE_COUNT; s += 3) {
      const dx = x - SAMPLES[s][0];
      const dy = y - SAMPLES[s][1];
      if (dx * dx + dy * dy < (TRACK_WIDTH * 0.85) ** 2) { clear = false; break; }
    }
    if (clear) trees.push([x, y, 16 + rand() * 20]);
  }
  return trees;
})();

function trackPath(ctx) {
  ctx.beginPath();
  ctx.moveTo(SAMPLES[0][0], SAMPLES[0][1]);
  for (let i = 1; i < SAMPLE_COUNT; i++) ctx.lineTo(SAMPLES[i][0], SAMPLES[i][1]);
  ctx.closePath();
}

function drawTrack(ctx) {
  // Kerbs: alternating red and white bands under the asphalt edge.
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < SAMPLE_COUNT; i++) {
    const a = SAMPLES[i];
    const b = SAMPLES[(i + 1) % SAMPLE_COUNT];
    ctx.strokeStyle = Math.floor(i / 6) % 2 === 0 ? '#c93b3b' : '#eef1f5';
    ctx.lineWidth = TRACK_WIDTH + 20;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.lineTo(b[0], b[1]);
    ctx.stroke();
  }
  trackPath(ctx);
  ctx.strokeStyle = '#333945';
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();
  trackPath(ctx);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 5;
  ctx.setLineDash([26, 32]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Boost pads: glowing chevrons on the racing line.
  for (const pad of BOOST_PADS) {
    const [cx, cy] = pointAt(pad);
    const [tx, ty] = tangentAt(pad);
    const [nx, ny] = normalAt(pad);
    ctx.fillStyle = 'rgba(64,224,255,0.85)';
    for (let k = -1; k <= 1; k++) {
      const bx = cx + tx * k * 22;
      const by = cy + ty * k * 22;
      ctx.beginPath();
      ctx.moveTo(bx + tx * 14, by + ty * 14);
      ctx.lineTo(bx - tx * 10 + nx * 26, by - ty * 10 + ny * 26);
      ctx.lineTo(bx - tx * 4, by - ty * 4);
      ctx.lineTo(bx - tx * 10 - nx * 26, by - ty * 10 - ny * 26);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Start / finish line: a chequered band across the full track width.
  const [sx, sy] = pointAt(0);
  const [stx, sty] = tangentAt(0);
  const [snx, sny] = normalAt(0);
  const cols = 10;
  const rows = 2;
  const cellW = TRACK_WIDTH / cols;
  const cellH = 11;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const along = (r - rows / 2 + 0.5) * cellH;
      const across = (c - cols / 2 + 0.5) * cellW;
      ctx.fillStyle = (r + c) % 2 === 0 ? '#10131a' : '#f4f6fa';
      ctx.save();
      ctx.translate(sx + stx * along + snx * across, sy + sty * along + sny * across);
      ctx.rotate(Math.atan2(sty, stx));
      ctx.fillRect(-cellH / 2, -cellW / 2, cellH, cellW);
      ctx.restore();
    }
  }
}

function drawScenery(ctx) {
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  for (let i = 0; i < 26; i++) {
    const x = (i * 397) % WORLD.width;
    const y = (i * 613) % WORLD.height;
    ctx.beginPath();
    ctx.ellipse(x, y, 150, 70, i * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const [x, y, r] of TREES) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(x + 5, y + 7, r, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f6b35';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3f8a46';
    ctx.beginPath();
    ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.62, 0, Math.PI * 2);
    ctx.fill();
  }
  // Grandstand beside the start straight.
  const [gx, gy] = pointAt(SAMPLE_COUNT - 10);
  const [gnx, gny] = normalAt(SAMPLE_COUNT - 10);
  ctx.save();
  ctx.translate(gx + gnx * 190, gy + gny * 190);
  ctx.fillStyle = '#46536b';
  ctx.fillRect(-130, -34, 260, 68);
  ctx.fillStyle = '#e8edf5';
  for (let i = 0; i < 24; i++) ctx.fillRect(-124 + i * 10.5, -26 + (i % 3) * 17, 6, 9);
  ctx.fillStyle = '#ffd34d';
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NEON APEX GP', 0, 58);
  ctx.restore();
}

function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(3, 5, CAR_LENGTH * 0.55, CAR_WIDTH * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#14181f';
  for (const [wx, wy] of [[14, -13], [14, 13], [-15, -13], [-15, 13]]) {
    ctx.fillRect(wx - 6, wy - 3.5, 12, 7);
  }
  ctx.fillStyle = car.color;
  ctx.beginPath();
  ctx.roundRect(-CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 7);
  ctx.fill();
  ctx.fillStyle = car.accent;
  ctx.fillRect(-CAR_LENGTH / 2 + 4, -3, CAR_LENGTH - 8, 6);
  ctx.fillStyle = '#1d2735';
  ctx.beginPath();
  ctx.roundRect(-8, -8, 18, 16, 4);
  ctx.fill();
  ctx.fillStyle = car.accent;
  ctx.fillRect(-CAR_LENGTH / 2 - 3, -13, 6, 26);
  ctx.fillStyle = '#fff6c9';
  ctx.fillRect(CAR_LENGTH / 2 - 3, -9, 3, 5);
  ctx.fillRect(CAR_LENGTH / 2 - 3, 4, 3, 5);
  ctx.restore();
  if (car.isPlayer) {
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath();
    ctx.moveTo(car.x, car.y - 34);
    ctx.lineTo(car.x - 8, car.y - 46);
    ctx.lineTo(car.x + 8, car.y - 46);
    ctx.closePath();
    ctx.fill();
  }
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(9,14,24,0.78)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(140,175,230,0.45)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawHud(ctx, state, width, height) {
  const player = state.player;
  const lap = Math.min(player.lapsDone + 1, state.totalLaps);
  panel(ctx, 16, 16, 252, 104);
  ctx.fillStyle = '#eef4ff';
  ctx.textAlign = 'left';
  ctx.font = 'bold 30px "Trebuchet MS", sans-serif';
  ctx.fillText(`LAP ${lap}/${state.totalLaps}`, 32, 52);
  ctx.font = 'bold 21px "Trebuchet MS", sans-serif';
  ctx.fillText(`POS ${state.position}/${state.cars.length}`, 32, 82);
  ctx.font = '19px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#bcd2f5';
  ctx.fillText(`TIME ${formatTime(state.time)}`, 140, 82);
  if (state.bestLap !== null) {
    ctx.font = '15px "Trebuchet MS", sans-serif';
    ctx.fillText(`BEST ${formatTime(state.bestLap)}`, 32, 106);
  }

  panel(ctx, width - 224, 16, 208, 104);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#eef4ff';
  ctx.font = 'bold 44px "Trebuchet MS", sans-serif';
  ctx.fillText(String(speedKmh(player)), width - 84, 66);
  ctx.font = 'bold 17px "Trebuchet MS", sans-serif';
  ctx.fillStyle = '#bcd2f5';
  ctx.fillText('km/h', width - 32, 66);
  ctx.font = '15px "Trebuchet MS", sans-serif';
  ctx.fillText(player.boost > 0 ? 'BOOST!' : player.drifting ? 'DRIFT' : player.offTrack ? 'OFF TRACK' : 'ON LINE', width - 32, 96);

  // Minimap: the whole circuit shape with every car as a dot.
  const mapW = 236;
  const mapH = 158;
  const mapX = width - mapW - 16;
  const mapY = height - mapH - 16;
  panel(ctx, mapX, mapY, mapW, mapH);
  const sx = (mapW - 24) / WORLD.width;
  const sy = (mapH - 24) / WORLD.height;
  ctx.strokeStyle = '#dfe8f7';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(mapX + 12 + SAMPLES[0][0] * sx, mapY + 12 + SAMPLES[0][1] * sy);
  for (let i = 1; i < SAMPLE_COUNT; i += 2) ctx.lineTo(mapX + 12 + SAMPLES[i][0] * sx, mapY + 12 + SAMPLES[i][1] * sy);
  ctx.closePath();
  ctx.stroke();
  for (const car of state.cars) {
    ctx.fillStyle = car.isPlayer ? '#ffd34d' : car.color;
    ctx.beginPath();
    ctx.arc(mapX + 12 + car.x * sx, mapY + 12 + car.y * sy, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  if (state.phase === 'countdown') {
    const lit = state.countdown > 2 ? 1 : state.countdown > 1 ? 2 : 3;
    panel(ctx, width / 2 - 120, 22, 240, 86);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < lit ? '#e33f3f' : '#39445a';
      ctx.beginPath();
      ctx.arc(width / 2 - 62 + i * 62, 58, 20, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#eef4ff';
    ctx.textAlign = 'center';
    ctx.font = 'bold 19px "Trebuchet MS", sans-serif';
    ctx.fillText('GET READY', width / 2, 98);
  }
  if (state.goFlash > 0) {
    ctx.fillStyle = '#58e08a';
    ctx.textAlign = 'center';
    ctx.font = 'bold 54px "Trebuchet MS", sans-serif';
    ctx.fillText('GO!', width / 2, 92);
  }
  if (state.message) {
    ctx.fillStyle = '#ffd34d';
    ctx.textAlign = 'center';
    ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
    ctx.fillText(state.message, width / 2, 150);
  }
}

function drawOverlay(ctx, state, width, height) {
  if (state.phase === 'title') {
    ctx.fillStyle = 'rgba(7,11,19,0.55)';
    ctx.fillRect(0, 0, width, height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd34d';
    ctx.font = 'bold 72px "Trebuchet MS", sans-serif';
    ctx.fillText('NEON APEX GP', width / 2, height / 2 - 70);
    ctx.fillStyle = '#eef4ff';
    ctx.font = '24px "Trebuchet MS", sans-serif';
    ctx.fillText('Three laps. Six cars. Brake early, drift the hairpin, take the boost line.', width / 2, height / 2 - 22);
    ctx.font = '20px "Trebuchet MS", sans-serif';
    ctx.fillStyle = '#bcd2f5';
    ctx.fillText('WASD / arrows to drive · Space to drift · hold the mouse to steer', width / 2, height / 2 + 16);
    ctx.fillStyle = '#58e08a';
    ctx.font = 'bold 26px "Trebuchet MS", sans-serif';
    ctx.fillText('Press Enter or click to start', width / 2, height / 2 + 64);
  }
  if (state.phase === 'finished') {
    panel(ctx, width / 2 - 300, height / 2 - 150, 600, 300);
    ctx.textAlign = 'center';
    ctx.fillStyle = state.won ? '#ffd34d' : '#eef4ff';
    ctx.font = 'bold 46px "Trebuchet MS", sans-serif';
    ctx.fillText(state.won ? 'YOU WIN!' : 'RACE OVER', width / 2, height / 2 - 84);
    ctx.fillStyle = '#eef4ff';
    ctx.font = '23px "Trebuchet MS", sans-serif';
    state.resultLines.forEach((line, i) => ctx.fillText(line, width / 2, height / 2 - 34 + i * 34));
    ctx.fillStyle = '#58e08a';
    ctx.font = 'bold 21px "Trebuchet MS", sans-serif';
    ctx.fillText('Press Enter or click to race again', width / 2, height / 2 + 112);
  }
}

export function drawScene(ctx, state) {
  const width = ctx.canvas.width;
  const height = ctx.canvas.height;
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, '#7fae5f');
  grad.addColorStop(1, '#5d8a46');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.scale(state.camera.zoom, state.camera.zoom);
  ctx.translate(-state.camera.x, -state.camera.y);
  drawScenery(ctx);
  drawTrack(ctx);

  ctx.strokeStyle = 'rgba(20,22,26,0.4)';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (const skid of state.skids) {
    ctx.beginPath();
    ctx.moveTo(skid.x1, skid.y1);
    ctx.lineTo(skid.x2, skid.y2);
    ctx.stroke();
  }
  for (const car of state.cars) drawCar(ctx, car);
  for (const p of state.particles) {
    ctx.fillStyle = p.color;
    ctx.globalAlpha = Math.max(0, p.life / p.max) * 0.75;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  drawHud(ctx, state, width, height);
  drawOverlay(ctx, state, width, height);
}
