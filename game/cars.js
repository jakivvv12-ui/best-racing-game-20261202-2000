// Car physics and rival AI. The player car rewards braking before corners:
// grip is capped, so arriving too fast slides the car wide and off the line.

import { SAMPLE_COUNT, TRACK_WIDTH, curvatureAhead, nearestOnTrack, normalAt, onBoostPad, pointAt, tangentAt, wrapIndex } from './track.js';

export const CAR_LENGTH = 46;
export const CAR_WIDTH = 24;

const PLAYER = { accel: 430, brake: 620, reverse: 150, maxSpeed: 560, turn: 2.55, grip: 9.5 };
const AI_BASE = { accel: 380, maxSpeed: 505, turn: 2.2 };

export function createCar(name, color, accent, isPlayer, gridSlot, skill = 1) {
  const progress = SAMPLE_COUNT - 6 - Math.floor(gridSlot / 2) * 4;
  const side = gridSlot % 2 === 0 ? -34 : 34;
  const [cx, cy] = pointAt(progress);
  const [nx, ny] = normalAt(progress);
  const [tx, ty] = tangentAt(progress);
  return {
    name, color, accent, isPlayer, skill,
    x: cx + nx * side, y: cy + ny * side,
    vx: 0, vy: 0, heading: Math.atan2(ty, tx),
    progress, lateral: side, lapsDone: 0, passedHalf: false,
    raceDistance: progress - SAMPLE_COUNT, finishedAt: null,
    boost: 0, drifting: false, offTrack: false, lane: side, seed: gridSlot * 1.7 + 0.4,
  };
}

function forwardSpeed(car) {
  return car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
}

export function speedKmh(car) {
  return Math.round(Math.abs(forwardSpeed(car)) * 0.42);
}

function applyGrip(car, dt, grip, drift) {
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const fwd = car.vx * fx + car.vy * fy;
  const lat = car.vx * -fy + car.vy * fx;
  const kept = lat * Math.exp(-(drift ? grip * 0.32 : grip) * dt);
  car.vx = fx * fwd + -fy * kept;
  car.vy = fy * fwd + fx * kept;
  car.drifting = Math.abs(kept) > 55;
}

function updateProgress(car, totalLaps, raceTime) {
  const near = nearestOnTrack(car.x, car.y, car.progress);
  const prev = car.progress;
  car.progress = near.progress;
  car.lateral = near.lateral;
  car.offTrack = near.distance > TRACK_WIDTH / 2;
  if (car.progress > SAMPLE_COUNT * 0.5) car.passedHalf = true;
  if (car.passedHalf && prev > SAMPLE_COUNT * 0.75 && car.progress < SAMPLE_COUNT * 0.25) {
    car.lapsDone += 1;
    car.passedHalf = false;
    if (car.lapsDone >= totalLaps && car.finishedAt === null) car.finishedAt = raceTime;
  }
  car.raceDistance = car.lapsDone * SAMPLE_COUNT + car.progress;
  if (onBoostPad(car.progress, car.lateral)) car.boost = Math.max(car.boost, 1.1);
}

export function updatePlayer(car, input, dt, totalLaps, raceTime) {
  const speed = forwardSpeed(car);
  const steer = input.steer;
  const speedFactor = Math.min(1, Math.abs(speed) / 140);
  car.heading += steer * PLAYER.turn * speedFactor * dt * (speed < 0 ? -1 : 1) * (input.drift ? 1.35 : 1);

  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  if (input.throttle) {
    car.vx += fx * PLAYER.accel * dt;
    car.vy += fy * PLAYER.accel * dt;
  }
  if (input.brake) {
    if (speed > 12) {
      car.vx -= fx * PLAYER.brake * dt;
      car.vy -= fy * PLAYER.brake * dt;
    } else {
      car.vx -= fx * PLAYER.reverse * dt;
      car.vy -= fy * PLAYER.reverse * dt;
    }
  }
  if (car.boost > 0) {
    car.vx += fx * 520 * dt;
    car.vy += fy * 520 * dt;
    car.boost -= dt;
  }

  // Corner grip cap: too much speed for the bend scrubs speed and slides wide.
  const bend = curvatureAhead(car.progress, 14);
  const cornerLimit = 560 - bend * 300;
  const drag = car.offTrack ? 1.5 : 0.35;
  const damp = Math.exp(-drag * dt);
  car.vx *= damp;
  car.vy *= damp;
  applyGrip(car, dt, PLAYER.grip, input.drift);

  const now = forwardSpeed(car);
  const cap = (car.offTrack ? 210 : Math.max(240, cornerLimit)) + (car.boost > 0 ? 160 : 0);
  if (now > cap && !input.drift) {
    const scale = cap / now;
    car.vx *= scale;
    car.vy *= scale;
  }
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  updateProgress(car, totalLaps, raceTime);
}

export function updateAI(car, dt, totalLaps, raceTime, playerDistance) {
  // Rubber-banding keeps the field close without making rivals unbeatable.
  const gap = playerDistance - car.raceDistance;
  const catchUp = Math.max(-0.06, Math.min(0.09, gap / 4000));
  const bend = curvatureAhead(car.progress, 18);
  const cornerSpeed = 520 - bend * 330;
  const target = Math.min(AI_BASE.maxSpeed * car.skill * (1 + catchUp), Math.max(190, cornerSpeed));

  car.lane += Math.sin(raceTime * 0.35 + car.seed) * 6 * dt;
  car.lane = Math.max(-52, Math.min(52, car.lane));
  const look = car.progress + 10 + Math.abs(forwardSpeed(car)) * 0.03;
  const [tx0, ty0] = pointAt(look);
  const [nx, ny] = normalAt(look);
  const goalX = tx0 + nx * car.lane;
  const goalY = ty0 + ny * car.lane;
  const want = Math.atan2(goalY - car.y, goalX - car.x);
  let diff = want - car.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  car.heading += Math.max(-AI_BASE.turn * dt, Math.min(AI_BASE.turn * dt, diff * 3.2 * dt));

  const speed = forwardSpeed(car);
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  if (speed < target) {
    car.vx += fx * AI_BASE.accel * dt;
    car.vy += fy * AI_BASE.accel * dt;
  } else {
    car.vx -= fx * 420 * dt;
    car.vy -= fy * 420 * dt;
  }
  if (car.boost > 0) {
    car.vx += fx * 460 * dt;
    car.vy += fy * 460 * dt;
    car.boost -= dt;
  }
  applyGrip(car, dt, 8.5, false);
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  updateProgress(car, totalLaps, raceTime);
}

export function collideCars(cars) {
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const min = 34;
      if (dist > 0 && dist < min) {
        const push = (min - dist) / 2;
        const ux = dx / dist;
        const uy = dy / dist;
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
        const swap = 0.35;
        const avx = a.vx;
        const avy = a.vy;
        a.vx = a.vx * (1 - swap) + b.vx * swap;
        a.vy = a.vy * (1 - swap) + b.vy * swap;
        b.vx = b.vx * (1 - swap) + avx * swap;
        b.vy = b.vy * (1 - swap) + avy * swap;
      }
    }
  }
}

export function raceOrder(cars) {
  return [...cars].sort((a, b) => {
    if (a.finishedAt !== null && b.finishedAt !== null) return a.finishedAt - b.finishedAt;
    if (a.finishedAt !== null) return -1;
    if (b.finishedAt !== null) return 1;
    return b.raceDistance - a.raceDistance;
  });
}

export function placeCarAt(car, progress, lateral, speed) {
  const [cx, cy] = pointAt(progress);
  const [nx, ny] = normalAt(progress);
  const [tx, ty] = tangentAt(progress);
  car.x = cx + nx * lateral;
  car.y = cy + ny * lateral;
  car.heading = Math.atan2(ty, tx);
  car.vx = tx * speed;
  car.vy = ty * speed;
  car.progress = wrapIndex(Math.round(progress));
  car.lateral = lateral;
  car.raceDistance = car.lapsDone * SAMPLE_COUNT + car.progress;
}
