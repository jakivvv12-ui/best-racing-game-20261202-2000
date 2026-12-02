// Track geometry for Neon Apex GP: a closed circuit sampled from control
// points, with helpers for progress, lateral offset and corner curvature.

export const WORLD = { width: 2600, height: 1750 };
export const TRACK_WIDTH = 178;
export const TOTAL_LAPS = 3;

// Control points trace a memorable loop: a fast bottom straight, a tight
// hairpin on the right, a sweeping top bend and a left-hand chicane.
const CONTROL = [
  [420, 1420], [900, 1460], [1400, 1420], [1850, 1320], [2180, 1080],
  [2260, 760], [2050, 520], [1700, 430], [1330, 470], [1050, 360],
  [720, 380], [470, 560], [560, 820], [420, 1040], [380, 1260],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const samples = [];
  const n = CONTROL.length;
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let s = 0; s < 14; s++) samples.push(catmull(p0, p1, p2, p3, s / 14));
  }
  return samples;
}

export const SAMPLES = buildSamples();
export const SAMPLE_COUNT = SAMPLES.length;

export function wrapIndex(i) {
  return ((i % SAMPLE_COUNT) + SAMPLE_COUNT) % SAMPLE_COUNT;
}

export function pointAt(progress) {
  const i = Math.floor(progress);
  const f = progress - i;
  const a = SAMPLES[wrapIndex(i)];
  const b = SAMPLES[wrapIndex(i + 1)];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

export function tangentAt(progress) {
  const a = pointAt(progress - 1.5);
  const b = pointAt(progress + 1.5);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  return [dx / len, dy / len];
}

export function normalAt(progress) {
  const t = tangentAt(progress);
  return [-t[1], t[0]];
}

// Curvature ahead: how sharply the centreline bends over the next samples.
// AI braking and the player's grip limit both read this.
export function curvatureAhead(progress, span = 16) {
  const t0 = tangentAt(progress);
  const t1 = tangentAt(progress + span);
  const dot = Math.max(-1, Math.min(1, t0[0] * t1[0] + t0[1] * t1[1]));
  return Math.acos(dot);
}

// Nearest centreline position near a car's last known progress. Returns the
// fractional progress, the signed lateral offset and the distance.
export function nearestOnTrack(x, y, hint) {
  let best = { progress: hint, lateral: 0, distance: Infinity };
  const from = Math.floor(hint) - 24;
  const to = Math.floor(hint) + 24;
  for (let i = from; i <= to; i++) {
    const a = SAMPLES[wrapIndex(i)];
    const b = SAMPLES[wrapIndex(i + 1)];
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const len2 = abx * abx + aby * aby || 1;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * abx + (y - a[1]) * aby) / len2));
    const px = a[0] + abx * t;
    const py = a[1] + aby * t;
    const dx = x - px;
    const dy = y - py;
    const distance = Math.hypot(dx, dy);
    if (distance < best.distance) {
      const len = Math.sqrt(len2);
      const lateral = (dx * -aby + dy * abx) / len;
      best = { progress: i + t, lateral, distance };
    }
  }
  best.progress = wrapIndex(Math.floor(best.progress)) + (best.progress - Math.floor(best.progress));
  return best;
}

// Boost pads sit on the racing line at fixed fractions of the lap.
export const BOOST_PADS = [0.18, 0.46, 0.72].map((f) => f * SAMPLE_COUNT);

export function onBoostPad(progress, lateral) {
  if (Math.abs(lateral) > TRACK_WIDTH * 0.32) return false;
  return BOOST_PADS.some((pad) => {
    const d = Math.abs(wrapIndex(Math.round(progress - pad)));
    return Math.min(d, SAMPLE_COUNT - d) <= 3;
  });
}
