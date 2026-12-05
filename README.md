# Binary Lily — a growing 3D bouquet made of code

Five lilies (three ivory-white, two white-and-pink Stargazers) that grow from a black
screen in ~18 s, built entirely from `0`, `1` and a sprinkling of real syntax
(`if`, `else`, `return`, `const`, `let`, `function`, `while`, `true`, `false`, `null`,
`()`, `{}`, `[]`, `=>`, `;`). About 87% of all characters are binary digits; every glyph is large enough (~12 px at 1080×1920)
to read on a phone.

## Run

```bash
cd binary-lily
npm install      # first time only
npm run dev      # → http://localhost:5199
```

Open the URL in Chrome or Safari. `npm run build` produces a static `dist/` folder.

## Controls

| Control | Key | What it does |
|---|---|---|
| Play / Pause | `Space` | toggle playback |
| Restart | `R` | back to t = 0 (black screen) |
| Speed slider | — | 0.25× – 2× |
| Auto-rotate | `A` | turntable rotation on/off (it ramps in from 10.5 s) |
| Live code | — | the running-code layer: computation waves, data streams, glitches, typing (on by default) |
| Timeline scrubber | `←` / `→` | seek ±0.5 s |
| Render | — | *Fit window* (sharp at screen resolution) or exactly *1080 × 1920* |
| Film mode | `F` (exit: `F`/`Esc`) | hides every UI element and the cursor, goes fullscreen, restarts with 1 s of black |
| Record 1080×1920 | — | records a 1080×1920 clip of the full animation in real time and downloads it (MP4 where the browser supports it, otherwise WebM) |

URL parameters: `?t=8` start at 8 s · `&paused=1` · `&res=1080` · `&film=1` · `&ui=0`.

**Filming tip:** set your Mac to "Do Not Disturb", open the page, choose the render mode, press `F`.
The bouquet sits centered in a 9:16 frame on pure black.

## Timeline

| Time | What happens |
|---|---|
| 0–3 s | black, then the first stem slowly elongates from the bottom centre, its young tip leaning upright and circling gently |
| 3–6 s | four more stems follow on their own schedules; leaves push out folded from the nodes, arch outward and unfurl; buds emerge tip-first and swell; stems relax into their final curve so the buds nod into place |
| 6–12 s | the lilies bloom one after another, overlapping: each tepal opens on its own clock (outer three first), the throat opens before the tips recurve, and each settles with a tiny overshoot; stamens and pistils grow out of the throat |
| 12–18 s | full bouquet: slow turntable rotation while petals, stamens, leaves and stems keep breathing |

All timings live in `src/config.js` (`stem`, `bud`, `bloom` per flower). Everything is a pure
function of time + a fixed seed, so every playback is identical.

## Live code

The bouquet never stops computing. All of this runs in the vertex shader as a pure function of
animation time, so it is deterministic, costs almost nothing, and keeps running through the 3D rotation:

- **Data path.** Every glyph knows its distance from the bouquet's root along the plant
  (up the stem, then out along its leaf or tepal) and its lane (stem strand / petal column).
- **Computation waves.** Every ~3 s a front sweeps up the data path from root to petal tips;
  each digit it passes briefly cycles through `0`, `1` and symbols (`{ } ( ) ; = < > / * + & | !`)
  and settles on a new value.
- **Data streams.** Short bright packets of binary flow up the stem strands into the flowers
  (strongest while the bouquet grows, calmer afterwards).
- **Background updates.** Every digit also recomputes on its own slow clock.
- **Glitches.** Small independent 3D regions occasionally scramble, slip sideways and flicker,
  then repair glyph by glyph (~3.5% of regions per slot, a few tenths of a second each).
- **Typing & assembly.** The growing tips of stems, leaves, buds and stamens are typed into
  existence: new glyphs jitter and cycle symbols before locking in place. While a tepal opens,
  part of its glyphs scramble and re-assemble as it reshapes.

Flower silhouettes stay stable: measured on rendered frames, ~12% of glyph ink changes every
0.1 s while the blurred silhouette overlap stays ≥ 0.96 over a full second.

## How it works

- **One draw call.** Every character is a quad in a single `InstancedBufferGeometry`
  (~7.6k instances). Glyphs come from a canvas-generated atlas (`src/atlas.js`).
  Alpha-to-coverage MSAA keeps the characters crisp without depth sorting.
- **Invisible procedural surfaces, visible code.** Each glyph is bound to fixed surface
  coordinates `(u, v)`. Every frame the surfaces are re-evaluated and each glyph is placed
  on the surface and oriented along it (its two edge vectors span the local tangent plane),
  so characters curve with the petals and stay attached while they move.
  - `SurfacePart` (`src/parts.js`) handles tepals and leaves. The spine is integrated from a
    bend-angle function θ(u), with a cupped, foldable and twisted cross-section and a pointed
    lanceolate width profile, filled with rows of upright code.
  - `TubePart` handles stems, filaments, anthers, pistil, stigma and ovary. Code runs in strands
    around a centreline with parallel-transport frames.
- **Growth is deformation, never object scaling.** Stems are re-integrated every frame at their
  current length (logistic growth curve); the young tip is biased upright and circumnutates, then
  matures into its rest curve over ~2 s. Leaves and buds *emerge* tip-first from their node
  (`SurfacePart.emerge`), leaves fold along the midrib and unfurl (`fold`), buds swell, then
  fatten slightly just before opening. New glyphs are born at the growing tip/base.
- **Blooming is deformation, not a crossfade.** Each tepal's θ(u) is interpolated from a
  closed, club-shaped bud to an open, recurved shape (trumpet for the white lilies, a flat
  recurved star for the Stargazers), with per-tepal delays and durations (outer tepals first), a two-stage opening (throat, then tip
  recurve), a small settle overshoot (`settleEase`), twist and edge ruffles. Afterwards several
  incommensurate slow sines keep everything breathing.
- **Lily anatomy** (`src/lily.js`): 3 outer and 3 inner tepals, 6 filaments with crosswise
  versatile anthers, a pistil with a 3-lobed stigma, a green ovary. Stargazers have white
  margins, deep pink centres and crimson speckles. White lilies are ivory/pearl with a pale
  green throat and gold anthers.
- **Readable glyphs** (`src/atlas.js`, `src/shaders.js`): a 2048 px atlas (132 px font) with the
  glyph in one channel and a dilated outline in alpha. The shader draws a crisp, `fwidth`-antialiased
  core in the glyph's colour and the outline as near-black, so glyphs in front cleanly occlude those
  behind. Digits stand upright along every organ (stems read as columns of code).
- **Shading** (`src/shaders.js`): two-sided lambert with gentle depth falloff, emissive colour,
  then a light `UnrealBloomPass` (kept low so characters stay sharp). Text is mirrored back when seen from behind, so it stays
  readable.

```
binary-lily/
├─ index.html          UI markup
├─ src/
│  ├─ main.js          renderer, camera, post-processing, timeline, UI, recording
│  ├─ config.js        bouquet layout, timings, colours
│  ├─ bouquet.js       stems, leaves, flower placement, growth logic
│  ├─ lily.js          one lily: tepals, stamens, pistil, bloom deformation
│  ├─ parts.js         SurfacePart / TubePart: glyph layout + per-frame surface evaluation
│  ├─ glyphField.js    the shared instanced glyph buffer + material
│  ├─ atlas.js         glyph atlas + deterministic token picker
│  ├─ shaders.js       GLSL
│  ├─ math.js          seeded RNG, easing
│  └─ style.css
└─ package.json
```

The stats line in the panel shows glyph count, binary percentage, FPS and CPU time per frame.
