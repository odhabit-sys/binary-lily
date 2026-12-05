// Bouquet layout + timeline. All times in seconds of animation time.
//
//  stem  : [start, end]  the stem elongates from the bottom (tip nutates, then settles)
//  bud   : [start, end]  the bud emerges at the tip and swells
//  bloom : [start, end]  tepals unfold one by one, stamens grow outward

export const SEED = 20261202;
export const DURATION = 18;

export const BASE_Y = -3.05; // bottom of the bouquet
export const GATHER_Y = -1.85; // where the stems are gathered

export const FLOWERS = [
  // First white lily — top centre, opens first.
  { type: 'white', L: 1.12, head: [0.05, 1.9, 0.1], axis: [0.08, 0.82, 0.56], bend: 0.9, roll: 0.4,
    base: [0.0, 0.0], gather: [0.0, 0.0], stem: [0.2, 4.6], bud: [3.7, 6.0], bloom: [6.1, 9.4] },
  // Pink Stargazer — left, facing viewer
  { type: 'pink', L: 1.06, head: [-0.82, 0.95, 0.45], axis: [-0.62, 0.4, 0.68], bend: 0.8, roll: 1.2,
    base: [-0.05, 0.03], gather: [-0.08, 0.05], stem: [2.7, 5.5], bud: [4.6, 6.9], bloom: [7.0, 10.3] },
  // Pink Stargazer — right
  { type: 'pink', L: 1.04, head: [0.88, 1.35, -0.05], axis: [0.66, 0.52, 0.54], bend: 0.8, roll: 2.1,
    base: [0.05, -0.02], gather: [0.08, -0.03], stem: [3.05, 5.8], bud: [4.9, 7.2], bloom: [7.5, 10.8] },
  // White — low front, nodding toward the viewer
  { type: 'white', L: 1.02, head: [0.3, 0.1, 0.85], axis: [0.3, 0.06, 0.95], bend: 0.8, roll: 0.8,
    base: [0.03, 0.05], gather: [0.05, 0.08], stem: [3.35, 6.0], bud: [5.1, 7.5], bloom: [8.0, 11.3] },
  // White — high at the back left, angled outward
  { type: 'white', L: 1.02, head: [-0.45, 2.45, -0.45], axis: [-0.45, 0.82, 0.3], bend: 0.9, roll: 2.7,
    base: [-0.03, -0.05], gather: [-0.05, -0.08], stem: [3.7, 6.3], bud: [5.4, 7.8], bloom: [8.6, 11.9] },
];

// Colours (sRGB 0..1)
export const COLORS = {
  ivory: [1.0, 0.965, 0.9],
  pearl: [0.95, 0.955, 0.98],
  warm: [1.0, 0.91, 0.76],
  paleGreen: [0.72, 0.88, 0.52],
  pinkWhite: [1.0, 0.95, 0.97],
  rose: [1.0, 0.58, 0.74],
  deepPink: [0.96, 0.32, 0.56],
  speck: [0.5, 0.0, 0.14],
  stem: [0.34, 0.58, 0.3],
  stemLight: [0.46, 0.68, 0.38],
  leaf: [0.3, 0.55, 0.27],
  leafVein: [0.48, 0.7, 0.38],
  gold: [1.0, 0.8, 0.32],
  goldDeep: [0.95, 0.62, 0.24],
  filamentWhite: [0.84, 0.92, 0.72],
  filamentPink: [0.97, 0.82, 0.86],
  pistil: [0.72, 0.86, 0.56],
};
