// Live-code layer. Everything here is a pure function of the animation time
// (uTime) and static per-glyph data, so playback stays deterministic and
// the CPU never has to touch characters.
//
//   iFlow.x  distance from the bouquet's root along the organ path
//            (up the stem, then out along a leaf or tepal) — the "data path"
//   iFlow.y  lane id (stem strand / petal column)
//   iFlow.z  organ kind: 0 = tube (stem, stamen…), 1 = sheet (tepal, leaf)
//   iFresh   0..1, set by the growth code while a glyph is being typed /
//            assembled into place
//
// Effects, all subtle and local:
//   • computation waves  — fronts that sweep up the data path every few
//                          seconds; each digit scrambles as a front passes and
//                          settles on a new value (code re-executing)
//   • data streams       — short packets of bright binary flowing up stem
//                          strands into the flowers, Matrix-like heads
//   • background updates — every digit occasionally recomputes on its own clock
//   • glitches           — small independent 3D cells briefly scramble,
//                          shift and flicker, then repair glyph by glyph
//   • typing / assembly  — fresh glyphs cycle through symbols and jitter in,
//                          then lock into their final position

export const vertexShader = /* glsl */ `
attribute vec3 iOffset;
attribute vec3 iAxU;
attribute vec3 iAxV;
attribute float iBright;
attribute float iFresh;
attribute vec3 iColor;
attribute vec4 iRect;
attribute vec2 iMeta; // x: is binary digit, y: random seed
attribute vec3 iFlow;

uniform float uTime;
uniform float uFlip;   // live-code layer on/off
uniform float uStream; // strength of the data streams
uniform vec4 uRect0;
uniform vec4 uRect1;
uniform vec4 uScramble[16];

varying vec2 vUv;
varying vec4 vRect;
varying vec3 vColor;
varying vec3 vNormal;
varying float vDepth;
varying float vHot;

float h11(float x) { return fract(sin(x * 12.9898) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec4 scrambleRect(float r) {
  if (r < 0.3) return uRect0;
  if (r < 0.6) return uRect1;
  int k = int(clamp(floor((r - 0.6) / 0.4 * 16.0), 0.0, 15.0));
  return uScramble[k];
}

void main() {
  if (iBright <= 0.002) {
    gl_Position = vec4(0.0, 0.0, -2.0, 1.0); // outside clip volume
    return;
  }
  float t = uTime;
  float seed = iMeta.y;
  float isBin = iMeta.x;
  float live = uFlip;
  float flow = iFlow.x, lane = iFlow.y, kind = iFlow.z;

  vec3 n = cross(iAxU, iAxV);
  float nl = length(n);
  n = nl > 1e-9 ? n / nl : vec3(0.0, 0.0, 1.0);

  // --- computation waves: fronts travel up the data path ------------------
  const float WSPEED = 1.8;  // world units / s
  const float WGAP = 5.6;    // distance between successive fronts (~3.1 s apart)
  float wpos = (t * WSPEED - flow - h11(lane * 0.731) * 0.35) / WGAP;
  float waveIdx = floor(wpos);
  float since = fract(wpos) * WGAP / WSPEED; // seconds since the last front passed
  float wave = wpos > 0.0 ? exp(-since / 0.32) : 0.0;
  float waveScr = (wpos > 0.0 && since < 0.2 + 0.12 * h11(seed * 5.3)) ? 1.0 : 0.0;

  // --- data streams: packets of binary flowing upward in lanes -------------
  const float SSPEED = 2.3, SP = 1.7, SLEN = 0.5;
  float sp = (flow - t * SSPEED) / SP + h11(lane * 1.713 + 0.3);
  float cyc = floor(sp);
  float s = fract(sp) * SP;
  float on = step(h21(vec2(lane * 0.37, cyc)), kind < 0.5 ? 0.42 : 0.22);
  float stream = s < SLEN ? on * (s / SLEN) : 0.0;
  stream *= uStream * (kind < 0.5 ? 1.0 : 0.6);
  float streamScr = stream > 0.8 ? 1.0 : 0.0;

  // --- glitches: independent cells scramble and repair ---------------------
  vec3 cell = floor(iOffset / 0.3);
  float ch = h21(cell.xy * 1.31 + cell.z * 7.13);
  float gr = 0.8 + ch * 0.7;
  float gt = t * gr + ch * 11.0;
  float gOn = step(h21(vec2(ch * 91.7, floor(gt))), 0.035);
  float repairAt = 0.16 + 0.24 * h11(seed * 3.1); // glyphs repair one by one
  float glitch = gOn * step(fract(gt), repairAt);
  float gFrame = floor(t * 15.0);

  // --- typing / assembly (from the growth code) ---------------------------
  float fr = iFresh;

  vec3 p = iOffset + position.x * iAxU + position.y * iAxV;
  vec4 rect = iRect;
  float hot = 0.0;
  float boost = 1.0;

  if (live > 0.5) {
    // glitch: sideways character slips and tiny bursts off the surface
    float gj = h21(vec2(seed * 17.0, gFrame)) - 0.5;
    p += glitch * (iAxU * gj * 0.9 + n * length(iAxV) * 0.45 * h21(vec2(seed, gFrame + 3.0)));
    // assembly: fresh glyphs jitter in toward their final place
    float f2 = fr * fr;
    vec2 jr = vec2(h21(vec2(seed, floor(t * 12.0))), h21(vec2(seed * 3.7, floor(t * 12.0)))) - 0.5;
    p += f2 * (iAxU * jr.x * 2.2 + iAxV * jr.y * 2.2 + n * length(iAxV) * jr.x * 1.5);

    if (isBin > 0.5) {
      // background recomputation + a new value every time a wave passes
      float rate = 0.1 + fract(seed * 7.31) * 0.3;
      float slot = floor(t * rate + seed * 17.0) + waveIdx * 13.0;
      rect = h11(slot * 1.37 + seed * 78.2) > 0.5 ? uRect1 : uRect0;
      // rapid cycling through 0 / 1 / symbols while computing
      float scr = max(max(waveScr, streamScr), max(glitch, step(0.12, fr)));
      if (scr > 0.5) rect = scrambleRect(h21(vec2(seed * 13.1, floor(t * 20.0))));
    }

    hot = max(max(wave * 0.5, stream * 0.85), max(fr * 0.85, glitch * 0.45));
    boost = 1.0 + 0.8 * hot;
    boost *= mix(1.0, 0.6 + 0.75 * h21(vec2(seed * 5.0, gFrame)), glitch);
  }

  vRect = rect;
  vUv = uv;
  vColor = iColor * iBright * boost;
  vHot = 0.4 * hot;
  vNormal = normalize(mat3(modelMatrix) * n);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

export const fragmentShader = /* glsl */ `
uniform sampler2D uAtlas;
uniform vec3 uLightDir;
uniform float uDepthNear;
uniform float uDepthFar;
uniform float uGlow;

varying vec2 vUv;
varying vec4 vRect;
varying vec3 vColor;
varying vec3 vNormal;
varying float vDepth;
varying float vHot;

void main() {
  vec2 uv = vUv;
  if (!gl_FrontFacing) uv.x = 1.0 - uv.x; // keep text readable from behind
  vec2 tuv = mix(vRect.xy, vRect.zw, uv);
  vec4 tex = texture2D(uAtlas, tuv);
  // halo (alpha) = dilated glyph, core (green) = the glyph itself.
  float hw = max(fwidth(tex.a), 1e-3) * 0.7;
  float halo = smoothstep(0.5 - hw, 0.5 + hw, tex.a);
  if (halo < 0.02) discard;
  float core = tex.a > 0.0 ? tex.g / max(tex.a, 1e-3) : 0.0;
  float cw = max(fwidth(core), 1e-3) * 0.6;
  float ink = smoothstep(0.5 - cw, 0.5 + cw, core);

  vec3 n = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
  float diff = max(dot(n, uLightDir), 0.0);
  float shade = 0.55 + 0.6 * diff;
  float depthF = 1.0 - 0.38 * smoothstep(uDepthNear, uDepthFar, vDepth);

  // active code runs "hot": lifted toward white, keeping its own brightness
  vec3 base = vColor;
  base = mix(base, vec3(max(base.r, max(base.g, base.b))), vHot);
  vec3 col = base * shade * depthF * uGlow;
  // near-black halo separates each glyph from whatever lies behind it
  col *= mix(0.035, 1.0, ink);
  gl_FragColor = vec4(col, halo);
}
`;
