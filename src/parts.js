import { smoothstep } from './math.js';

function lerpTaper(sv, e) {
  const k = smoothstep(0, 0.45, sv);
  return k + (1 - k) * e * e;
}

/**
 * A thin curved sheet (tepal or leaf), defined by a spine that bends in the
 * plane spanned by a radial direction R and an axis Y. The spine is integrated
 * from a bend-angle function θ(u): θ=0 points along Y, θ=π/2 along R.
 * Glyphs are bound to fixed (u, v) coordinates on the sheet, so they ride the
 * surface as it deforms (emergence → unfurl / bud → bloom → breathing).
 *
 * Code runs in rows across the sheet; each glyph stands upright, pointing toward
 * the tip, so 0 / 1 always read the right way up along the organ.
 *
 * Growth is never a uniform scale: `emerge` (0..1) pushes the sheet out
 * tip-first from its base — the visible part is the outer `emerge` fraction of
 * the organ, laid along a spine of the current length — and `fold` (radians)
 * folds the two halves up along the midrib, so leaves come out folded and open.
 */
export class SurfacePart {
  constructor(field, o) {
    this.field = field;
    this.K = o.K || 40;
    const K = this.K;
    this.P = new Float32Array(K * 3);
    this.T = new Float32Array(K * 3);
    this.N = new Float32Array(K * 3);
    this.B = new Float32Array(K * 3);
    this.L = o.L;
    this.W = o.W;
    this.h = o.h;
    this.wa = o.wa ?? 0.75;
    this.wb = o.wb ?? 1;
    this.cup = 0;
    this.twist = 0;
    this.wave = 0;
    this.fold = 0;
    this.assemble = 0; // 0..1: share of glyphs currently re-assembling (set by the owner)
    this.flow0 = o.flow0 || 0;
    this.emerge = 1;
    this.waveFreq = o.waveFreq || 26;
    this.wavePhase = o.wavePhase || 0;
    this.start = field.count;

    const rng = o.rng;
    const pick = o.picker;
    const atlas = field.atlas;
    const us = [], vs = [], tws = [], hws = [];
    const laneBase = Math.floor(rng() * 997);
    const rnds = [];
    const push = (e, u, v, hw, col) => {
      const c = o.colorFn(u, v, rng, hw);
      field.add(e, c[0], c[1], c[2], rng(), this.flow0 + u * this.L, laneBase + col, 1);
      rnds.push(rng());
      us.push(u);
      vs.push(v);
      tws.push(e.aspect * this.h);
      hws.push(hw);
    };

    const h = this.h;
    const L = this.L;
    const zW = atlas.zero.aspect * h;
    const step = h * (o.rowGap ?? 1.0);
    const colGap = o.colGap ?? 1.0;
    // rows from the tip down, so the pointed tip always ends in a single glyph
    for (let a = L - step * 0.55; a > step * 0.3; a -= step) {
      const u = a / L;
      const hw = this.halfWidth(u);
      const span = 2 * hw;
      const row = [];
      let used = 0;
      for (;;) {
        const rem = span - used;
        if (rem < zW * colGap && row.length) break;
        const e = pick(Math.max(rem / h, 0));
        row.push(e);
        used += e.aspect * h * colGap;
        if (used >= span) break;
      }
      let s = -used / 2;
      for (const e of row) {
        const w = e.aspect * h * colGap;
        push(e, u, hw > 1e-6 ? (s + w / 2) / hw : 0, hw, Math.round((s + w / 2) / zW));
        s += w;
      }
    }
    this.count = us.length;
    this.u = Float32Array.from(us);
    this.v = Float32Array.from(vs);
    this.tw = Float32Array.from(tws);
    this.hw = Float32Array.from(hws);
    this.rnd = Float32Array.from(rnds);
  }

  halfWidth(u) {
    if (u <= 0 || u >= 1) return 0;
    return this.W * Math.pow(Math.sin(Math.PI * Math.pow(u, this.wa)), this.wb);
  }

  /**
   * Integrate the spine of the currently emerged length.
   * (ox,oy,oz) origin; Y, R, B unit vectors (arrays). thetaFn(s) takes s∈[0,1]
   * along the *visible* spine.
   */
  build(ox, oy, oz, Y, R, B, thetaFn) {
    const K = this.K, P = this.P, T = this.T, N = this.N, Bt = this.B;
    const L = this.L * Math.max(this.emerge, 1e-4);
    const du = 1 / (K - 1);
    const tw = this.twist;
    let px = ox, py = oy, pz = oz;
    for (let k = 0; k < K; k++) {
      const u = k * du;
      const th = thetaFn(u);
      const s = Math.sin(th), c = Math.cos(th);
      const tx = s * R[0] + c * Y[0], ty = s * R[1] + c * Y[1], tz = s * R[2] + c * Y[2];
      const nx = -c * R[0] + s * Y[0], ny = -c * R[1] + s * Y[1], nz = -c * R[2] + s * Y[2];
      const ta = tw * u * u, ct = Math.cos(ta), st = Math.sin(ta);
      const k3 = k * 3;
      P[k3] = px; P[k3 + 1] = py; P[k3 + 2] = pz;
      T[k3] = tx; T[k3 + 1] = ty; T[k3 + 2] = tz;
      Bt[k3] = B[0] * ct + nx * st; Bt[k3 + 1] = B[1] * ct + ny * st; Bt[k3 + 2] = B[2] * ct + nz * st;
      N[k3] = nx * ct - B[0] * st; N[k3 + 1] = ny * ct - B[1] * st; N[k3 + 2] = nz * ct - B[2] * st;
      if (k < K - 1) {
        const tm = thetaFn(u + du * 0.5);
        const sm = Math.sin(tm), cm = Math.cos(tm);
        const d = L * du;
        px += d * (sm * R[0] + cm * Y[0]);
        py += d * (sm * R[1] + cm * Y[1]);
        pz += d * (sm * R[2] + cm * Y[2]);
      }
    }
  }

  hideAll() {
    for (let j = 0; j < this.count; j++) this.field.hide(this.start + j);
  }

  /** gb: global brightness */
  write(M, gb) {
    if (gb <= 0 || this.emerge <= 0) return this.hideAll();
    const f = this.field, K = this.K, P = this.P, T = this.T, N = this.N, B = this.B;
    const h = this.h, cup = this.cup, wave = this.wave;
    const wf = this.waveFreq, wp = this.wavePhase;
    const e = this.emerge, u0 = 1 - e, L = this.L;
    const cf = Math.cos(this.fold), sf = Math.sin(this.fold);
    const birth = 1.4 * h; // world distance over which a new glyph eases in at the base
    for (let j = 0; j < this.count; j++) {
      const idx = this.start + j;
      const u = this.u[j];
      const d = (u - u0) * L;
      if (d <= 0) {
        f.hide(idx);
        continue;
      }
      const lb = smoothstep(0, birth, d);
      const br = gb * lb;
      const sm = 0.55 + 0.45 * lb;
      // typing: a newly emerged glyph keeps computing for a moment; assembly:
      // while the organ reshapes, a share of glyphs scrambles and re-locks
      const fr = Math.max((1 - smoothstep(0, 5 * h, d)) * (1 - smoothstep(0.9, 1, e)), Math.min(Math.max(this.assemble * 1.6 - this.rnd[j], 0), 1));
      const v = this.v[j];
      const ff = ((u - u0) / e) * (K - 1);
      let i = ff | 0;
      if (i > K - 2) i = K - 2;
      const t = ff - i, a = i * 3, b = a + 3;
      const px = P[a] + (P[b] - P[a]) * t, py = P[a + 1] + (P[b + 1] - P[a + 1]) * t, pz = P[a + 2] + (P[b + 2] - P[a + 2]) * t;
      const tx = T[a] + (T[b] - T[a]) * t, ty = T[a + 1] + (T[b + 1] - T[a + 1]) * t, tz = T[a + 2] + (T[b + 2] - T[a + 2]) * t;
      const nx = N[a] + (N[b] - N[a]) * t, ny = N[a + 1] + (N[b + 1] - N[a + 1]) * t, nz = N[a + 2] + (N[b + 2] - N[a + 2]) * t;
      const bx = B[a] + (B[b] - B[a]) * t, by = B[a + 1] + (B[b + 1] - B[a + 1]) * t, bz = B[a + 2] + (B[b + 2] - B[a + 2]) * t;
      // while emerging, the visible base pinches into the receptacle/node
      const sv = (u - u0) / e;
      const w = this.hw[j] * (e < 1 ? lerpTaper(sv, e) : 1);
      const av = Math.abs(v), sg = v < 0 ? -1 : 1;
      // folded cross-section: each half hinges up around the midrib
      const lat = v * w * cf;
      const off = av * w * sf + cup * v * v * w + (wave ? wave * Math.sin(u * wf + wp) * av * av * av * w : 0);
      const lx = px + bx * lat + nx * off, ly = py + by * lat + ny * off, lz = pz + bz * lat + nz * off;
      const dn = sg * sf + 2 * cup * v;
      let cx = bx * cf + nx * dn, cy = by * cf + ny * dn, cz = bz * cf + nz * dn;
      const cl = 1 / Math.sqrt(cx * cx + cy * cy + cz * cz);
      cx *= cl; cy *= cl; cz *= cl;
      const tl = 1 / Math.sqrt(tx * tx + ty * ty + tz * tz);
      const gw = this.tw[j] * sm, gh = h * sm;
      f.write(idx, M, lx, ly, lz, cx * gw, cy * gw, cz * gw, tx * tl * gh, ty * tl * gh, tz * tl * gh, br, fr);
    }
  }
}

/**
 * A tube (stem, filament, anther, pistil…) around a centreline. Glyphs sit in
 * strands around the circumference, upright along the tube (digits stacked
 * like a column of code). The caller rebuilds the centreline every frame for
 * the *current* length; `grow` (0..1) says how much of the full-length layout
 * exists — new glyphs are born at the growing tip, nothing is scaled.
 */
export class TubePart {
  constructor(field, o) {
    this.field = field;
    this.K = o.K;
    const K = this.K;
    this.P = new Float32Array(K * 3);
    this.T = new Float32Array(K * 3);
    this.N = new Float32Array(K * 3);
    this.B = new Float32Array(K * 3);
    this.h = o.h;
    this.win = o.birth ?? 0.03; // fraction of length over which a new glyph eases in
    this.glow = o.glow || 0;
    this.start = field.count;
    this.L = o.length;
    const flow0 = o.flow0 || 0;
    const rng = o.rng, pick = o.picker, L = o.length;
    const maxAspect = o.maxAspect ?? 1.25;
    const step = o.h * (o.spacing ?? 1.05);
    const us = [], ca = [], sa = [], tws = [], rs = [];
    const laneBase = Math.floor(rng() * 997);
    for (let k = 0; k < o.strands; k++) {
      const ang = (o.angle0 || 0) + (k * 2 * Math.PI) / o.strands + (rng() - 0.5) * (o.jitter || 0);
      // alternate strands are offset half a glyph, like brickwork
      let a = (k % 2 ? 0.5 : 0) * step + rng() * 0.2 * step;
      for (;;) {
        const uc = (a + o.h / 2) / L;
        if (uc > 1) break;
        const e = pick(maxAspect);
        const c = o.colorFn(uc, k, rng);
        field.add(e, c[0], c[1], c[2], rng(), flow0 + uc * L, laneBase + k, 0);
        us.push(uc);
        ca.push(Math.cos(ang));
        sa.push(Math.sin(ang));
        tws.push(e.aspect * o.h);
        rs.push(o.radiusFn(uc));
        a += step;
      }
    }
    this.count = us.length;
    this.u = Float32Array.from(us);
    this.ca = Float32Array.from(ca);
    this.sa = Float32Array.from(sa);
    this.tw = Float32Array.from(tws);
    this.r = Float32Array.from(rs);
  }

  /** Parallel-transport frames along this.P, seeded by reference vector. */
  computeFrames(rx, ry, rz) {
    const K = this.K, P = this.P, T = this.T, N = this.N, B = this.B;
    for (let k = 0; k < K; k++) {
      const a = Math.max(k - 1, 0) * 3, b = Math.min(k + 1, K - 1) * 3, k3 = k * 3;
      const tx = P[b] - P[a], ty = P[b + 1] - P[a + 1], tz = P[b + 2] - P[a + 2];
      const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
      T[k3] = tx / l; T[k3 + 1] = ty / l; T[k3 + 2] = tz / l;
    }
    let nx = rx, ny = ry, nz = rz;
    for (let k = 0; k < K; k++) {
      const k3 = k * 3;
      const tx = T[k3], ty = T[k3 + 1], tz = T[k3 + 2];
      const d = nx * tx + ny * ty + nz * tz;
      nx -= tx * d; ny -= ty * d; nz -= tz * d;
      let l = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (l < 1e-6) {
        nx = -ty; ny = tx; nz = 0;
        l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      }
      nx /= l; ny /= l; nz /= l;
      N[k3] = nx; N[k3 + 1] = ny; N[k3 + 2] = nz;
      B[k3] = ty * nz - tz * ny; B[k3 + 1] = tz * nx - tx * nz; B[k3 + 2] = tx * ny - ty * nx;
    }
  }

  hideAll() {
    for (let j = 0; j < this.count; j++) this.field.hide(this.start + j);
  }

  /**
   * radiusScale: thickness (young tissue is thinner), grow: 0..1 of the full
   * length that currently exists, gb: global brightness.
   */
  write(M, radiusScale, grow, gb) {
    if (gb <= 0 || grow <= 0) return this.hideAll();
    const f = this.field, K = this.K, P = this.P, T = this.T, N = this.N, B = this.B;
    const win = this.win, glow = this.glow, h = this.h;
    const growing = grow < 0.999;
    const inv = 1 / grow;
    for (let j = 0; j < this.count; j++) {
      const idx = this.start + j;
      const u = this.u[j];
      const age = grow - u;
      if (age <= 0) {
        f.hide(idx);
        continue;
      }
      const lb = growing ? smoothstep(0, win, age) : 1;
      let br = gb * lb;
      if (glow && growing) br *= 1 + glow * Math.exp(-age / 0.03);
      const sm = 0.5 + 0.5 * lb;
      // the growing tip is "being typed": its newest glyphs are still computing
      const fr = growing ? Math.exp(-(age * this.L) / 0.22) : 0;
      const ff = Math.min(u * inv, 1) * (K - 1);
      let i = ff | 0;
      if (i > K - 2) i = K - 2;
      const t = ff - i, a = i * 3, b = a + 3;
      const px = P[a] + (P[b] - P[a]) * t, py = P[a + 1] + (P[b + 1] - P[a + 1]) * t, pz = P[a + 2] + (P[b + 2] - P[a + 2]) * t;
      const tx = T[a] + (T[b] - T[a]) * t, ty = T[a + 1] + (T[b + 1] - T[a + 1]) * t, tz = T[a + 2] + (T[b + 2] - T[a + 2]) * t;
      const nx = N[a] + (N[b] - N[a]) * t, ny = N[a + 1] + (N[b + 1] - N[a + 1]) * t, nz = N[a + 2] + (N[b + 2] - N[a + 2]) * t;
      const bx = B[a] + (B[b] - B[a]) * t, by = B[a + 1] + (B[b + 1] - B[a + 1]) * t, bz = B[a + 2] + (B[b + 2] - B[a + 2]) * t;
      const c = this.ca[j], s = this.sa[j];
      const r = this.r[j] * radiusScale;
      const rx = c * nx + s * bx, ry = c * ny + s * by, rz = c * nz + s * bz;
      const gx = -s * nx + c * bx, gy = -s * ny + c * by, gz = -s * nz + c * bz;
      const gw = this.tw[j] * sm, gh = h * sm;
      f.write(idx, M, px + rx * r, py + ry * r, pz + rz * r, gx * gw, gy * gw, gz * gw, tx * gh, ty * gh, tz * gh, br, fr);
    }
  }
}
