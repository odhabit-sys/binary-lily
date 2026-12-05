// Small deterministic math helpers (no allocation in hot paths).

export function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}
export const progress = (t, a, b) => clamp((t - a) / (b - a));
export const easeInOutSine = (x) => -(Math.cos(Math.PI * clamp(x)) - 1) / 2;
export const invEaseInOutSine = (y) => Math.acos(1 - 2 * clamp(y)) / Math.PI;
export const easeOutCubic = (x) => 1 - Math.pow(1 - clamp(x), 3);
export const easeInOutCubic = (x) => {
  x = clamp(x);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

export function norm3(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}
export function cross3(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function mixC(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}
export function scaleC(c, s) {
  return [c[0] * s, c[1] * s, c[2] * s];
}

export const smootherstep = (x) => {
  x = clamp(x);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

/** Biological growth: slow start, confident middle, gentle finish (logistic-like). */
export const growthCurve = (x, a = 1.9) => {
  x = clamp(x);
  const p = Math.pow(x, a);
  return p / (p + Math.pow(1 - x, a));
};

/**
 * Smooth ease that overshoots ~4% near the end and settles back to 1 with zero
 * velocity — the little "settle" of a petal or leaf finding its place.
 */
export const settleEase = (x, c = 7) => {
  x = clamp(x);
  const s = x * x * (3 - 2 * x);
  return s + c * x * x * x * (1 - x) * (1 - x);
};
