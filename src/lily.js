import { SurfacePart, TubePart } from './parts.js';
import { clamp, lerp, smoothstep, smootherstep, settleEase, mixC, scaleC } from './math.js';
import { COLORS as C } from './config.js';

// Glyph sizes (world units). Chosen so a digit is ~12 px tall in the 1080×1920
// output: large enough to read on a phone, small enough to keep lily detail.
const TEPAL_H = 0.06;
const FIL_H = 0.03;
const ANTHER_H = 0.028;

function vary(c, rng, lo = 0.86, hi = 1.03) {
  return scaleC(c, lo + rng() * (hi - lo));
}

function makeSpots(rng, n) {
  const spots = [];
  for (let i = 0; i < n; i++) {
    const v = (rng() - 0.5) * 2 * (0.25 + 0.5 * rng());
    spots.push({ u: 0.1 + Math.pow(rng(), 1.3) * 0.55, v, r: 0.03 + rng() * 0.025 });
  }
  return spots;
}

function pinkColor(spots, Lt) {
  return (u, v, rng, hw) => {
    const av = Math.abs(v);
    const p = (1 - smoothstep(0.28, 0.92, av + (rng() - 0.5) * 0.14)) *
      (1 - smoothstep(0.7, 0.98, u)) * smoothstep(0.02, 0.16, u);
    let c = mixC(C.pinkWhite, C.rose, smoothstep(0, 0.55, p));
    c = mixC(c, C.deepPink, smoothstep(0.5, 1, p));
    const nect = (1 - smoothstep(0, 0.18, av)) * (1 - smoothstep(0.06, 0.3, u));
    c = mixC(c, C.paleGreen, nect * 0.75);
    for (const s of spots) {
      const dx = (u - s.u) * Lt, dy = (v - s.v) * hw;
      if (dx * dx + dy * dy < s.r * s.r) return vary(C.speck, rng, 0.9, 1.1);
    }
    return vary(scaleC(c, 1 + 0.22 * p), rng);
  };
}

function whiteColor() {
  return (u, v, rng) => {
    const r = rng();
    let c = r < 0.22 ? C.warm : r < 0.55 ? C.pearl : C.ivory;
    const g = Math.max(
      1 - smoothstep(0.02, 0.34, u),
      (1 - smoothstep(0, 0.2, Math.abs(v))) * (1 - smoothstep(0.15, 0.6, u)) * 0.7,
    );
    c = mixC(c, C.paleGreen, g * 0.85);
    return vary(c, rng, 0.84, 1.0);
  };
}

/**
 * One lily: 6 tepals (3 outer sepals + 3 inner petals), 6 stamens
 * (filament + versatile anther), a pistil with stigma and a green ovary.
 * Built in flower-local space: base at origin, flower axis +Y.
 *
 * Life cycle (procedural deformation only, no object scaling):
 *   bud    — tepal tips emerge from the receptacle, the bud lengthens and swells
 *   pre    — just before opening the bud fattens slightly
 *   bloom  — each tepal opens on its own clock: outer three first, inner later;
 *            the throat opens before the tips recurve; each settles with a tiny overshoot
 *   alive  — slow layered "breathing" of the tepals and stamens
 */
export class Lily {
  constructor(field, picker, rng, cfg, stemLen = 0) {
    this.cfg = cfg;
    const F = stemLen; // data-path distance at the flower base
    const L = cfg.L;
    const pink = cfg.type === 'pink';
    this.pink = pink;
    this.phase = rng() * 6.28;

    this.ovary = new TubePart(field, {
      K: 10, strands: 5, h: 0.04, length: 0.22 * L, rng, picker, flow0: F - 0.2 * L, birth: 0.25, maxAspect: 0,
      radiusFn: (u) => (0.024 + 0.02 * Math.sin(Math.PI * u)) * (L / 0.9),
      colorFn: (u, k, r) => vary(mixC(C.stem, C.stemLight, u), r),
    });

    this.tepals = [];
    for (let i = 0; i < 6; i++) {
      const outer = i % 2 === 0;
      const phi = (i * Math.PI) / 3 + (rng() - 0.5) * 0.16;
      const Lt = L * (outer ? 1.0 : 0.96) * (0.95 + rng() * 0.1);
      const W = L * (pink ? (outer ? 0.16 : 0.2) : (outer ? 0.15 : 0.185)) * (0.94 + rng() * 0.12);
      const colorFn = pink ? pinkColor(makeSpots(rng, outer ? 9 : 13), Lt) : whiteColor();
      const part = new SurfacePart(field, {
        L: Lt, W, h: TEPAL_H, wa: 0.72, wb: 1.0, rng, picker, colorFn, flow0: F, rowGap: 1.02, colGap: 1.04,
        waveFreq: 20 + rng() * 10, wavePhase: rng() * 6.28,
      });
      part.Y = [0, 1, 0];
      part.R = [Math.cos(phi), 0, Math.sin(phi)];
      part.Bv = [-Math.sin(phi), 0, Math.cos(phi)];
      part.r0 = 0.03 * L;
      part.y0 = outer ? 0 : 0.012 * L;
      // opening order: the three outer tepals first, inner ones later, each on its own clock
      part.delay = outer ? rng() * 0.1 : 0.13 + rng() * 0.12;
      part.dur = 0.6 + rng() * 0.14;
      part.openBase = (pink ? 0.45 : 0.16) + (rng() - 0.5) * 0.08;
      part.openLin = pink ? 0 : 0.2;
      part.openGain = (pink ? 1.95 : 1.45) + (rng() - 0.5) * 0.3;
      part.openExp = pink ? 1.5 : 3.0;
      part.cupOpen = pink ? 0.2 : 0.36;
      part.twistBase = (rng() - 0.5) * 0.55;
      part.waveBase = pink ? (outer ? 0.12 : 0.24) : 0.06;
      part.wphase = rng() * 6.28;
      part.budLag = rng() * 0.12; // tepals don't emerge in perfect lockstep
      this.tepals.push(part);
    }

    const Lf = L * (pink ? 0.66 : 0.8);
    this.stamens = [];
    for (let i = 0; i < 6; i++) {
      const phi = (i * Math.PI) / 3 + Math.PI / 6 + (rng() - 0.5) * 0.25;
      const len = Lf * (0.92 + rng() * 0.12);
      const fil = new TubePart(field, {
        K: 14, strands: 2, h: FIL_H, length: len, rng, picker, flow0: F, birth: 0.08, maxAspect: 0,
        radiusFn: () => 0.006,
        colorFn: (u, k, r) => vary(pink ? C.filamentPink : C.filamentWhite, r),
      });
      const anther = new TubePart(field, {
        K: 8, strands: 4, h: ANTHER_H, length: 0.13 * L, rng, picker, flow0: F + len, birth: 0.3, maxAspect: 0, spacing: 0.95,
        radiusFn: (u) => 0.014 * L * Math.pow(Math.sin(Math.PI * clamp(u, 0.04, 0.96)), 0.7) + 0.003,
        colorFn: (u, k, r) => vary(pink ? C.goldDeep : C.gold, r, 0.85, 1.05),
      });
      this.stamens.push({
        fil, anther, phi, len,
        R: [Math.cos(phi), 0, Math.sin(phi)],
        Bv: [-Math.sin(phi), 0, Math.cos(phi)],
        openA: (pink ? 0.5 : 0.17) + (rng() - 0.5) * 0.1,
        openB: (pink ? 0.45 : 0.42) + (rng() - 0.5) * 0.12,
        tilt: (rng() - 0.5) * 0.6,
        lag: rng() * 0.1,
      });
    }

    const pphi = rng() * Math.PI * 2;
    const plen = Lf * 1.06;
    this.pistil = {
      part: new TubePart(field, {
        K: 14, strands: 2, h: FIL_H, length: plen, rng, picker, flow0: F, birth: 0.08, maxAspect: 0,
        radiusFn: (u) => 0.007 + 0.003 * u,
        colorFn: (u, k, r) => vary(C.pistil, r),
      }),
      stigma: new TubePart(field, {
        K: 6, strands: 4, h: ANTHER_H, length: 0.07 * L, rng, picker, flow0: F + plen, birth: 0.3, maxAspect: 0,
        radiusFn: (u) => 0.02 * L * Math.pow(Math.sin(Math.PI * clamp(u, 0.06, 0.94)), 0.5) + 0.004,
        colorFn: (u, k, r) => vary(pink ? [0.86, 0.5, 0.62] : [0.66, 0.82, 0.46], r),
      }),
      R: [Math.cos(pphi), 0, Math.sin(pphi)],
      len: plen,
    };
  }

  hideAll() {
    this.ovary.hideAll();
    for (const p of this.tepals) p.hideAll();
    for (const s of this.stamens) { s.fil.hideAll(); s.anther.hideAll(); }
    this.pistil.part.hideAll();
    this.pistil.stigma.hideAll();
  }

  /** M: flower-local → world. budG, bloomG: raw (linear) phase progress 0..1. */
  update(M, budG, bloomG, t) {
    if (budG <= 0) return this.hideAll();
    const L = this.cfg.L;
    const fph = this.phase;

    // Ovary / receptacle grows first
    const ov = this.ovary;
    const og = smootherstep(clamp(budG * 1.6));
    for (let k = 0; k < ov.K; k++) {
      const k3 = k * 3;
      ov.P[k3] = 0; ov.P[k3 + 1] = -0.2 * L + 0.21 * L * og * (k / (ov.K - 1)); ov.P[k3 + 2] = 0;
    }
    ov.computeFrames(1, 0, 0);
    ov.write(M, lerp(0.7, 1, og), og, 1);

    // Bud: swell, plus a small extra fattening right before the tepals part
    const pre = smoothstep(0, 0.1, bloomG) * (1 - smoothstep(0.08, 0.3, bloomG));
    const swell = lerp(0.5, 1, smoothstep(0.15, 1, budG)) + 0.14 * pre;
    // slow flower-wide breathing once open (two incommensurate rhythms)
    const breathe = 0.024 * Math.sin(0.62 * t + fph) + 0.01 * Math.sin(1.41 * t + 2.1 * fph);

    for (const p of this.tepals) {
      p.emerge = smootherstep(clamp((budG - p.budLag) / (0.85 - p.budLag)));
      if (p.emerge <= 0) { p.hideAll(); continue; }
      const x = clamp((bloomG - p.delay) / p.dur);
      const b1 = settleEase(clamp(x / 0.8)); // throat opens
      const b2 = settleEase(clamp((x - 0.22) / 0.78)); // tips recurve a moment later
      const alive = smoothstep(0.75, 1, x);
      const e = p.emerge, u0 = 1 - e;
      const wig = alive * (breathe + 0.014 * Math.sin(1.13 * t + p.wphase));
      const thetaFn = (s) => {
        const u = u0 + s * e;
        const c = swell * (0.33 - 0.78 * Math.pow(u, 1.5));
        const o = p.openBase + p.openLin * u;
        return c * (1 - b1) + o * b1 + p.openGain * Math.pow(u, p.openExp) * b2 + wig * u;
      };
      p.assemble = 0.55 * Math.sin(Math.PI * x);
      p.cup = lerp(0.85, p.cupOpen, b1);
      p.twist = p.twistBase * b2;
      p.wave = p.waveBase * b2;
      p.build(p.R[0] * p.r0, p.y0, p.R[2] * p.r0, p.Y, p.R, p.Bv, thetaFn);
      p.write(M, 1);
    }

    // Stamens grow out of the throat as it opens; anthers form at their tips.
    for (const s of this.stamens) {
      const sx = clamp((bloomG - 0.12 - s.lag) / 0.6);
      const sg = smootherstep(sx);
      const spread = settleEase(sx);
      const f = s.fil, K = f.K;
      if (sg <= 0) { f.hideAll(); s.anther.hideAll(); continue; }
      let x = s.R[0] * 0.02 * L, y = 0.01 * L, z = s.R[2] * 0.02 * L;
      const d = (s.len * sg) / (K - 1);
      const sway = 0.03 * smoothstep(0.8, 1, sx) * Math.sin(0.9 * t + s.phi * 3);
      for (let k = 0; k < K; k++) {
        const u = k / (K - 1);
        const k3 = k * 3;
        f.P[k3] = x; f.P[k3 + 1] = y; f.P[k3 + 2] = z;
        const th = lerp(0.04, s.openA + s.openB * u, spread) + sway * u;
        const sn = Math.sin(th), cs = Math.cos(th);
        x += d * sn * s.R[0]; y += d * cs; z += d * sn * s.R[2];
      }
      f.computeFrames(s.Bv[0], s.Bv[1], s.Bv[2]);
      f.write(M, 1, sg, 1);

      // anther: crosswise at the filament tip (versatile anther)
      const ag = smootherstep(clamp((sx - 0.55) / 0.45));
      if (ag <= 0) { s.anther.hideAll(); continue; }
      const e3 = (K - 1) * 3;
      const tx = f.T[e3], ty = f.T[e3 + 1], tz = f.T[e3 + 2];
      let dx = s.Bv[0] + tx * s.tilt, dy = s.Bv[1] + ty * s.tilt, dz = s.Bv[2] + tz * s.tilt;
      const dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx /= dl; dy /= dl; dz /= dl;
      const la = 0.13 * L;
      const cx = f.P[e3] + tx * 0.01, cy = f.P[e3 + 1] + ty * 0.01, cz = f.P[e3 + 2] + tz * 0.01;
      const an = s.anther;
      for (let k = 0; k < an.K; k++) {
        const q = k / (an.K - 1) - 0.5;
        const k3 = k * 3;
        an.P[k3] = cx + dx * la * q; an.P[k3 + 1] = cy + dy * la * q; an.P[k3 + 2] = cz + dz * la * q;
      }
      an.computeFrames(tx, ty, tz);
      an.write(M, lerp(0.5, 1, ag), ag, 1);
    }

    // Pistil + 3-lobed stigma
    const ps = this.pistil, pp = ps.part, K = pp.K;
    const px = clamp((bloomG - 0.18) / 0.62);
    const pg = smootherstep(px);
    if (pg <= 0) { pp.hideAll(); ps.stigma.hideAll(); return; }
    let x = 0, y = 0.01 * L, z = 0;
    const d = (ps.len * pg) / (K - 1);
    const pspread = settleEase(px);
    for (let k = 0; k < K; k++) {
      const u = k / (K - 1);
      const k3 = k * 3;
      pp.P[k3] = x; pp.P[k3 + 1] = y; pp.P[k3 + 2] = z;
      const th = lerp(0.0, 0.08 + 0.22 * u, pspread) + breathe * 0.5 * u;
      const sn = Math.sin(th), cs = Math.cos(th);
      x += d * sn * ps.R[0]; y += d * cs; z += d * sn * ps.R[2];
    }
    pp.computeFrames(ps.R[0], 0, ps.R[2]);
    pp.write(M, 1, pg, 1);
    const sgg = smootherstep(clamp((px - 0.6) / 0.4));
    if (sgg <= 0) { ps.stigma.hideAll(); return; }
    const e3 = (K - 1) * 3;
    const st = ps.stigma;
    const ls = 0.07 * L;
    for (let k = 0; k < st.K; k++) {
      const q = k / (st.K - 1) - 0.3;
      const k3 = k * 3;
      st.P[k3] = pp.P[e3] + pp.T[e3] * ls * q;
      st.P[k3 + 1] = pp.P[e3 + 1] + pp.T[e3 + 1] * ls * q;
      st.P[k3 + 2] = pp.P[e3 + 2] + pp.T[e3 + 2] * ls * q;
    }
    st.computeFrames(ps.R[0], 0, ps.R[2]);
    st.write(M, lerp(0.5, 1, sgg), sgg, 1);
  }
}
