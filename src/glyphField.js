import * as THREE from 'three';
import { vertexShader, fragmentShader } from './shaders.js';

/** Transform: world = o + s * (lx*X + ly*Y + lz*Z) */
export const IDENTITY = { ox: 0, oy: 0, oz: 0, xx: 1, xy: 0, xz: 0, yx: 0, yy: 1, yz: 0, zx: 0, zy: 0, zz: 1, s: 1 };

/**
 * All glyphs in the scene live in one instanced buffer → one draw call.
 * Static per-glyph data: atlas rect, colour, meta. Dynamic per frame:
 * centre, two edge vectors (width / height directions on the surface) and brightness.
 */
export class GlyphField {
  constructor(capacity, atlas) {
    this.capacity = capacity;
    this.count = 0;
    this.atlas = atlas;
    this.offset = new Float32Array(capacity * 3);
    this.axU = new Float32Array(capacity * 3);
    this.axV = new Float32Array(capacity * 3);
    this.bright = new Float32Array(capacity);
    this.color = new Float32Array(capacity * 3);
    this.rect = new Float32Array(capacity * 4);
    this.meta = new Float32Array(capacity * 2);
    // static data-flow coordinate: x = distance from the bouquet's root along the
    // organ path (stem → leaf / tepal), y = lane id (strand / column), z = organ kind
    this.flow = new Float32Array(capacity * 3);
    // dynamic "in flux" amount: 1 while a glyph is being typed / assembled, 0 when settled
    this.fresh = new Float32Array(capacity);
    this.chars = 0;
    this.binChars = 0;
  }

  /** colour given in sRGB 0..1, stored linear */
  add(entry, r, g, b, seed, flow = 0, lane = 0, kind = 0) {
    if (this.count >= this.capacity) throw new Error('GlyphField capacity exceeded');
    const i = this.count++;
    this.color[i * 3] = Math.pow(Math.max(r, 0), 2.2);
    this.color[i * 3 + 1] = Math.pow(Math.max(g, 0), 2.2);
    this.color[i * 3 + 2] = Math.pow(Math.max(b, 0), 2.2);
    this.rect.set(entry.rect, i * 4);
    this.meta[i * 2] = entry.isBin ? 1 : 0;
    this.meta[i * 2 + 1] = seed;
    this.flow[i * 3] = flow;
    this.flow[i * 3 + 1] = lane;
    this.flow[i * 3 + 2] = kind;
    this.chars += entry.text.length;
    if (entry.isBin) this.binChars++;
    return i;
  }

  write(i, M, lx, ly, lz, ux, uy, uz, vx, vy, vz, br, fr = 0) {
    const s = M.s;
    const i3 = i * 3;
    const o = this.offset;
    const U = this.axU;
    const V = this.axV;
    o[i3] = M.ox + s * (lx * M.xx + ly * M.yx + lz * M.zx);
    o[i3 + 1] = M.oy + s * (lx * M.xy + ly * M.yy + lz * M.zy);
    o[i3 + 2] = M.oz + s * (lx * M.xz + ly * M.yz + lz * M.zz);
    U[i3] = s * (ux * M.xx + uy * M.yx + uz * M.zx);
    U[i3 + 1] = s * (ux * M.xy + uy * M.yy + uz * M.zy);
    U[i3 + 2] = s * (ux * M.xz + uy * M.yz + uz * M.zz);
    V[i3] = s * (vx * M.xx + vy * M.yx + vz * M.zx);
    V[i3 + 1] = s * (vx * M.xy + vy * M.yy + vz * M.zy);
    V[i3 + 2] = s * (vx * M.xz + vy * M.yz + vz * M.zz);
    this.bright[i] = br;
    this.fresh[i] = fr;
  }

  hide(i) {
    this.bright[i] = 0;
    this.fresh[i] = 0;
  }

  build() {
    const n = this.count;
    const base = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('uv', base.getAttribute('uv'));

    const dyn = (arr, size) => {
      const a = new THREE.InstancedBufferAttribute(arr.subarray(0, n * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    this.dynamic = [
      (this.aOffset = dyn(this.offset, 3)),
      (this.aAxU = dyn(this.axU, 3)),
      (this.aAxV = dyn(this.axV, 3)),
      (this.aBright = dyn(this.bright, 1)),
      (this.aFresh = dyn(this.fresh, 1)),
    ];
    g.setAttribute('iFresh', this.aFresh);
    g.setAttribute('iFlow', new THREE.InstancedBufferAttribute(this.flow.subarray(0, n * 3), 3));
    g.setAttribute('iOffset', this.aOffset);
    g.setAttribute('iAxU', this.aAxU);
    g.setAttribute('iAxV', this.aAxV);
    g.setAttribute('iBright', this.aBright);
    g.setAttribute('iColor', new THREE.InstancedBufferAttribute(this.color.subarray(0, n * 3), 3));
    g.setAttribute('iRect', new THREE.InstancedBufferAttribute(this.rect.subarray(0, n * 4), 4));
    g.setAttribute('iMeta', new THREE.InstancedBufferAttribute(this.meta.subarray(0, n * 2), 2));
    g.instanceCount = n;

    const a = this.atlas;
    this.material = new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: {
        uAtlas: { value: a.texture },
        uTime: { value: 0 },
        uFlip: { value: 1 },
        uGlow: { value: 1.4 },
        uRect0: { value: new THREE.Vector4(...a.zero.rect) },
        uRect1: { value: new THREE.Vector4(...a.one.rect) },
        uScramble: { value: a.scramble.map((e) => new THREE.Vector4(...e.rect)) },
        uStream: { value: 1 }, // strength of the binary streams flowing up the stems

        uLightDir: { value: new THREE.Vector3(-0.35, 0.6, 0.72).normalize() },
        uDepthNear: { value: 11.0 },
        uDepthFar: { value: 15.5 },
      },
      side: THREE.DoubleSide,
      transparent: false,
      depthWrite: true,
      depthTest: true,
    });
    this.material.alphaToCoverage = true;

    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    return this.mesh;
  }

  flush() {
    for (const a of this.dynamic) a.needsUpdate = true;
  }
}
