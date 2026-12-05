import * as THREE from 'three';

// Single characters a digit cycles through while it is being (re)computed.
export const SCRAMBLE = ['{', '}', '(', ')', '[', ']', ';', '=', '<', '>', '/', '*', '+', '&', '|', '!'];

// Programming syntax mixed in with the binary digits.
export const SYNTAX = [
  'if', 'else', 'return', 'const', 'let', 'function', 'while',
  'true', 'false', 'null', '()', '{}', '[]', '=>', ';',
];

/**
 * Renders every token once into a high-resolution canvas texture.
 *  - green channel: the glyph itself (crisp core)
 *  - alpha channel: the glyph dilated by a soft outline ("halo")
 * The shader draws the core in the glyph's colour and the halo as near-black,
 * so a glyph in front cleanly occludes glyphs behind it instead of merging
 * into them — that is what keeps each 0 / 1 readable.
 * Each entry knows its UV rect and its aspect ratio (width / height).
 */
export function buildAtlas() {
  const fontPx = 132;
  const cellH = 152;
  const pad = 12;
  const halo = Math.round(fontPx * 0.2);
  const W = 2048;
  const font = `700 ${fontPx}px "SF Mono", ui-monospace, Menlo, Monaco, Consolas, monospace`;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  ctx.font = font;

  const texts = ['0', '1', ...SYNTAX, ...SCRAMBLE];
  const binW = Math.ceil(Math.max(ctx.measureText('0').width, ctx.measureText('1').width)) + pad * 2;
  const entries = [];
  let x = 0;
  let y = 0;
  for (const text of texts) {
    const isBin = text === '0' || text === '1';
    const single = isBin || SCRAMBLE.includes(text);
    const w = single ? binW : Math.ceil(ctx.measureText(text).width) + pad * 2;
    if (x + w > W) {
      x = 0;
      y += cellH + 8;
    }
    entries.push({ text, isBin, px: x, py: y, pw: w });
    x += w + 8; // gutter against mip bleeding
  }
  let H = 64;
  while (H < y + cellH) H *= 2;
  canvas.width = W;
  canvas.height = H;

  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  for (const e of entries) {
    const cx = e.px + e.pw / 2, cy = e.py + cellH / 2 + 5;
    ctx.strokeStyle = 'rgb(255,0,0)';
    ctx.lineWidth = halo;
    ctx.strokeText(e.text, cx, cy);
    ctx.fillStyle = '#fff';
    ctx.fillText(e.text, cx, cy);
    e.aspect = e.pw / cellH;
    e.rect = [e.px / W, 1 - (e.py + cellH) / H, (e.px + e.pw) / W, 1 - e.py / H];
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.anisotropy = 16;
  texture.premultiplyAlpha = false;
  texture.needsUpdate = true;

  return {
    texture,
    entries,
    zero: entries[0],
    one: entries[1],
    syntax: entries.slice(2, 2 + SYNTAX.length),
    scramble: entries.slice(2 + SYNTAX.length),
  };
}

/**
 * Deterministic token picker. Most picks are a single binary digit; the rest
 * are syntax tokens that fit the available width. Because syntax tokens are
 * multi-character, this lands at roughly 85–90% binary *characters* overall.
 */
export function makePicker(atlas, rng, syntaxProb = 0.14) {
  return function pick(maxAspect = Infinity) {
    if (rng() < syntaxProb) {
      const e = atlas.syntax[Math.floor(rng() * atlas.syntax.length)];
      if (e.aspect <= maxAspect) return e;
    }
    return rng() < 0.5 ? atlas.zero : atlas.one;
  };
}
