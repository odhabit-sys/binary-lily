import { SurfacePart, TubePart } from './parts.js';
import { Lily } from './lily.js';
import { IDENTITY } from './glyphField.js';
import { makePicker } from './atlas.js';
import {
  mulberry32, lerp, clamp, progress, smoothstep, smootherstep, growthCurve, settleEase,
  norm3, mixC, scaleC,
} from './math.js';
import { FLOWERS, BASE_Y, GATHER_Y, COLORS as C, SEED } from './config.js';

const STEM_K = 110;
const STEM_H = 0.05;
const LEAF_H = 0.05;

function bezier(p0, p1, p2, p3, t) {
  const m = 1 - t;
  const a = m * m * m, b = 3 * m * m * t, c = 3 * m * t * t, d = t * t * t;
  return [
    a * p0[0] + b * p1[0] + c * p2[0] + d * p3[0],
    a * p0[1] + b * p1[1] + c * p2[1] + d * p3[1],
    a * p0[2] + b * p1[2] + c * p2[2] + d * p3[2],
  ];
}

/**
 * Stem rest centreline (its mature shape): straight gathered section, then a
 * cubic curve whose end tangent is the flower axis. Returned as uniform
 * segment directions so the stem can be re-integrated at any length.
 */
function stemCurve(cfg) {
  const b0 = [cfg.base[0], BASE_Y, cfg.base[1]];
  const g = [cfg.gather[0], GATHER_Y, cfg.gather[1]];
  const H = cfg.head;
  const A = norm3(cfg.axis);
  const raw = [];
  for (let k = 0; k <= 12; k++) {
    const t = k / 12;
    raw.push([lerp(b0[0], g[0], t), lerp(b0[1], g[1], t), lerp(b0[2], g[2], t)]);
  }
  const c1 = [g[0] + (H[0] - g[0]) * 0.12, g[1] + (H[1] - g[1]) * 0.45, g[2] + (H[2] - g[2]) * 0.12];
  const c2 = [H[0] - A[0] * cfg.bend, H[1] - A[1] * cfg.bend, H[2] - A[2] * cfg.bend];
  for (let k = 1; k <= 160; k++) raw.push(bezier(g, c1, c2, H, k / 160));

  const cum = [0];
  for (let i = 1; i < raw.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1], raw[i][2] - raw[i - 1][2]));
  }
  const total = cum[cum.length - 1];
  const pts = [];
  let j = 1;
  for (let k = 0; k < STEM_K; k++) {
    const s = (k / (STEM_K - 1)) * total;
    while (j < raw.length - 1 && cum[j] < s) j++;
    const t = clamp((s - cum[j - 1]) / (cum[j] - cum[j - 1] || 1));
    pts.push([0, 1, 2].map((c) => lerp(raw[j - 1][c], raw[j][c], t)));
  }
  const dirs = new Float32Array((STEM_K - 1) * 3);
  for (let k = 0; k < STEM_K - 1; k++) {
    const d = norm3([pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1], pts[k + 1][2] - pts[k][2]]);
    dirs.set(d, k * 3);
  }
  return { origin: pts[0], dirs, length: total };
}

/** Time at which growth fraction g(t) first reaches y (bisection; g is monotonic). */
function timeAt(cfg, y) {
  let a = cfg.stem[0], b = cfg.stem[1];
  for (let i = 0; i < 40; i++) {
    const m = (a + b) / 2;
    if (growthCurve(progress(m, cfg.stem[0], cfg.stem[1])) < y) a = m; else b = m;
  }
  return b;
}

export class Bouquet {
  constructor(field, atlas, seed = SEED) {
    const rng = mulberry32(seed);
    const picker = makePicker(atlas, rng);
    this.items = [];

    FLOWERS.forEach((cfg, i) => {
      const curve = stemCurve(cfg);
      const stem = new TubePart(field, {
        K: STEM_K, strands: 4, h: STEM_H, length: curve.length, rng, picker, flow0: 0, birth: 0.02,
        glow: 0.9, jitter: 0.15, maxAspect: 1.25, spacing: 1.05,
        radiusFn: (u) => lerp(0.032, 0.022, u),
        colorFn: (u, k, r) => {
          const c = mixC(C.stem, C.stemLight, (k % 3 === 0 ? 0.6 : 0.15) + r() * 0.2);
          return scaleC(c, lerp(0.75, 1.0, Math.min(u * 3, 1)) * (0.85 + r() * 0.15));
        },
      });

      // Lanceolate leaves arranged spirally along the upper stem.
      const leaves = [];
      const nLeaves = 5;
      for (let l = 0; l < nLeaves; l++) {
        const ua = 0.28 + (l / (nLeaves - 1)) * 0.45 + (rng() - 0.5) * 0.05;
        const Ll = 0.62 + rng() * 0.3;
        const part = new SurfacePart(field, {
          L: Ll, W: 0.085 + rng() * 0.025, h: LEAF_H, flow0: ua * curve.length, wa: 0.55, wb: 0.8, rng, picker, rowGap: 1.04, colGap: 1.05,
          colorFn: (u, v, r) => {
            const vein = Math.abs(v) < 0.2 ? 0.7 : 0.0;
            return scaleC(mixC(C.leaf, C.leafVein, vein + r() * 0.2), 0.82 + r() * 0.2 - 0.12 * u);
          },
        });
        part.cup = 0.22;
        // a leaf appears once the stem has grown a little past its node
        const pass = timeAt(cfg, Math.min(ua + 0.06, 0.98));
        leaves.push({
          part, ua, t0: pass + rng() * 0.25, phi: i * 1.7 + l * 2.39996 + rng() * 0.4,
          th0: 0.55 + rng() * 0.35, curl: 0.6 + rng() * 0.5, ph: rng() * 6.28,
          dur: 2.2 + rng() * 0.6,
        });
      }

      const lily = new Lily(field, picker, rng, cfg, curve.length);
      this.items.push({
        cfg, stem, curve, leaves, lily, ph: rng() * 6.28, nutPh: rng() * 6.28,
        nutF: 1.1 + rng() * 0.4,
      });
    });

    this.M = { ...IDENTITY };
  }

  /**
   * Re-integrate a stem at its current length. Near the growing tip the young
   * tissue stands more upright and circles slowly (circumnutation); as the stem
   * matures it relaxes into its final curve, letting the flower head nod into place.
   */
  integrateStem(it, t, g) {
    const { cfg, stem, curve } = it;
    const total = curve.length;
    const len = Math.max(total * g, 1e-4);
    const ds = len / (STEM_K - 1);
    const dsr = total / (STEM_K - 1);
    const dirs = curve.dirs;
    const mature = smootherstep(progress(t, cfg.stem[1] - 0.6, cfg.stem[1] + 2.2));
    const youth = 1 - mature;
    const ncos = Math.cos(it.nutF * t + it.nutPh), nsin = Math.sin(it.nutF * t + it.nutPh);
    // gentle wind/breath sway, stronger toward the top, never quite periodic
    const swA = 0.022 + 0.008 * Math.sin(0.31 * t + it.ph);
    const swX = swA * (Math.sin(0.6 * t + it.ph) + 0.35 * Math.sin(1.13 * t + 2 * it.ph));
    const swZ = swA * (Math.cos(0.47 * t + 1.7 * it.ph) + 0.3 * Math.sin(0.97 * t + it.ph));
    const P = stem.P;
    let x = curve.origin[0], y = curve.origin[1], z = curve.origin[2];
    for (let k = 0; k < STEM_K; k++) {
      const s = k * ds;
      const q = s / total;
      const k3 = k * 3;
      P[k3] = x + swX * q * q; P[k3 + 1] = y; P[k3 + 2] = z + swZ * q * q;
      if (k === STEM_K - 1) break;
      const sm = s + ds * 0.5;
      const f = Math.min(sm / dsr, STEM_K - 2.0001);
      const i = f | 0, tt = f - i;
      let dx = lerp(dirs[i * 3], dirs[i * 3 + 3] ?? dirs[i * 3], tt);
      let dy = lerp(dirs[i * 3 + 1], dirs[i * 3 + 4] ?? dirs[i * 3 + 1], tt);
      let dz = lerp(dirs[i * 3 + 2], dirs[i * 3 + 5] ?? dirs[i * 3 + 2], tt);
      // young tip: upright bias + slow circling
      const young = youth * Math.exp(-(len - sm) / 0.75);
      dy += 0.9 * young;
      dx += 0.2 * young * ncos;
      dz += 0.2 * young * nsin;
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      x += (dx / l) * ds; y += (dy / l) * ds; z += (dz / l) * ds;
    }
    stem.computeFrames(0, 0, 1);
    return len;
  }

  update(t) {
    for (const it of this.items) {
      const { cfg, stem, curve } = it;
      const g = t <= cfg.stem[0] ? 0 : growthCurve(progress(t, cfg.stem[0], cfg.stem[1]));
      if (g <= 0) {
        stem.hideAll();
        for (const lf of it.leaves) lf.part.hideAll();
        it.lily.hideAll();
        continue;
      }
      const len = this.integrateStem(it, t, g);
      stem.write(IDENTITY, lerp(0.8, 1, smoothstep(0, 1, g)), g, 1);
      const P = stem.P;

      // leaves: emerge folded tip-first from the node, arch outward, then unfurl
      for (const lf of it.leaves) {
        const e = smootherstep(progress(t, lf.t0, lf.t0 + lf.dur));
        const sNode = lf.ua * curve.length;
        if (e <= 0 || sNode >= len) {
          lf.part.hideAll();
          continue;
        }
        const arch = settleEase(progress(t, lf.t0 + 0.3, lf.t0 + lf.dur + 0.4));
        const open = smootherstep(progress(t, lf.t0 + 0.7, lf.t0 + lf.dur + 1.4));
        const ka = Math.min(Math.round((sNode / len) * (STEM_K - 1)), STEM_K - 1) * 3;
        const T = [stem.T[ka], stem.T[ka + 1], stem.T[ka + 2]];
        const N = [stem.N[ka], stem.N[ka + 1], stem.N[ka + 2]];
        const B = [stem.B[ka], stem.B[ka + 1], stem.B[ka + 2]];
        const c = Math.cos(lf.phi), s = Math.sin(lf.phi);
        const R = [c * N[0] + s * B[0], c * N[1] + s * B[1], c * N[2] + s * B[2]];
        const Bx = [T[1] * R[2] - T[2] * R[1], T[2] * R[0] - T[0] * R[2], T[0] * R[1] - T[1] * R[0]];
        const th0 = lerp(0.04, lf.th0, arch), curl = lf.curl * arch, ph = lf.ph;
        const live = 0.035 * Math.sin(0.8 * t + ph) + 0.015 * Math.sin(1.7 * t + 2.3 * ph);
        const thetaFn = (u) => th0 + curl * Math.pow(u, 1.3) + live * u * arch;
        lf.part.emerge = e;
        lf.part.fold = lerp(1.3, 0.14, open);
        lf.part.cup = lerp(0.05, 0.22, open);
        const r = 0.024;
        lf.part.build(P[ka] + R[0] * r, P[ka + 1] + R[1] * r, P[ka + 2] + R[2] * r, T, R, Bx, thetaFn);
        lf.part.write(IDENTITY, 1);
      }

      // flower frame at the (current) stem tip
      const budG = progress(t, cfg.bud[0], cfg.bud[1]);
      const bloomG = progress(t, cfg.bloom[0], cfg.bloom[1]);
      const e = (STEM_K - 1) * 3;
      const ty = [stem.T[e], stem.T[e + 1], stem.T[e + 2]];
      const n = [stem.N[e], stem.N[e + 1], stem.N[e + 2]];
      const b = [stem.B[e], stem.B[e + 1], stem.B[e + 2]];
      const cr = Math.cos(cfg.roll), sr = Math.sin(cfg.roll);
      const X = [cr * n[0] + sr * b[0], cr * n[1] + sr * b[1], cr * n[2] + sr * b[2]];
      const Z = [X[1] * ty[2] - X[2] * ty[1], X[2] * ty[0] - X[0] * ty[2], X[0] * ty[1] - X[1] * ty[0]];
      const M = this.M;
      M.ox = P[e]; M.oy = P[e + 1]; M.oz = P[e + 2];
      M.xx = X[0]; M.xy = X[1]; M.xz = X[2];
      M.yx = ty[0]; M.yy = ty[1]; M.yz = ty[2];
      M.zx = Z[0]; M.zy = Z[1]; M.zz = Z[2];
      M.s = 1;
      it.lily.update(M, budG, bloomG, t);
    }
  }
}
