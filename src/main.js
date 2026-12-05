import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildAtlas } from './atlas.js';
import { GlyphField } from './glyphField.js';
import { Bouquet } from './bouquet.js';
import { DURATION } from './config.js';
import { lerp, smoothstep, progress, easeInOutSine } from './math.js';

// ---------------------------------------------------------------- scene
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setClearColor(0x000000, 1);
renderer.setPixelRatio(1);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
const camera = new THREE.PerspectiveCamera(33, 9 / 16, 0.1, 100);

const atlas = buildAtlas();
const field = new GlyphField(80000, atlas);
const bouquet = new Bouquet(field, atlas);
const mesh = field.build();
const group = new THREE.Group();
group.add(mesh);
scene.add(group);

const rt = new THREE.WebGLRenderTarget(1080, 1920, { samples: 4, type: THREE.HalfFloatType });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(540, 960), 0.2, 0.22, 0.78);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// ---------------------------------------------------------------- state
const params = new URLSearchParams(location.search);
const state = {
  t: parseFloat(params.get('t') ?? '0') || 0,
  playing: params.get('paused') !== '1',
  speed: 1,
  autoRotate: true,
  rotOffset: 0,
  frozenAngle: 0,
  res: params.get('res') === '1080' ? '1080' : 'fit',
  film: false,
  recording: null,
};

// Turntable: speed ramps in during the final blooms, then a slow constant spin.
const ROT_SPEED = 0.3; // rad/s
const ROT_T0 = 10.5, ROT_T1 = 13;
function turntable(t) {
  if (t <= ROT_T0) return 0;
  const ramp = ROT_T1 - ROT_T0;
  if (t < ROT_T1) return (ROT_SPEED * (t - ROT_T0) ** 2) / (2 * ramp);
  return ROT_SPEED * (ramp / 2 + (t - ROT_T1));
}
function rotationAngle(t) {
  return state.autoRotate ? turntable(t) + state.rotOffset : state.frozenAngle;
}

function placeCamera(t) {
  const push = easeInOutSine(progress(t, 5.5, 13.5));
  const sway = smoothstep(12, 14.5, t) * Math.sin((t - 12) * 0.35) * 0.35;
  camera.position.set(sway, lerp(0.35, 0.6, push), lerp(14.0, 13.3, push));
  camera.lookAt(0, lerp(0.15, 0.25, push), 0);
}

// ---------------------------------------------------------------- sizing
function resize() {
  const ww = window.innerWidth, wh = window.innerHeight;
  let ch = wh, cw = (wh * 9) / 16;
  if (cw > ww) { cw = ww; ch = (ww * 16) / 9; }
  let bw, bh;
  if (state.res === '1080') { bw = 1080; bh = 1920; }
  else {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    bw = Math.round(cw * dpr); bh = Math.round(ch * dpr);
  }
  renderer.setSize(bw, bh, false);
  composer.setSize(bw, bh);
  bloom.resolution.set(bw / 2, bh / 2);
  canvas.style.width = `${Math.round(cw)}px`;
  canvas.style.height = `${Math.round(ch)}px`;
  camera.aspect = 9 / 16;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- UI
const $ = (id) => document.getElementById(id);
const ui = {
  play: $('play'), restart: $('restart'), film: $('film'), speed: $('speed'), speedv: $('speedv'),
  rotate: $('rotate'), flip: $('flip'), res: $('res'), record: $('record'), scrub: $('scrub'),
  clock: $('clock'), stats: $('stats'), toast: $('toast'),
};
ui.res.value = state.res;

let toastTimer;
function toast(msg) {
  ui.toast.textContent = msg;
  ui.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ui.toast.classList.remove('show'), 1600);
}

function setPlaying(p) {
  state.playing = p;
  ui.play.textContent = p ? 'Pause' : 'Play';
}
function restart(hold = 0) {
  state.t = -hold;
  state.rotOffset = 0;
  state.frozenAngle = 0;
  setPlaying(true);
}
function seek(t) {
  state.t = t;
}
function setAutoRotate(on) {
  if (on === state.autoRotate) return;
  if (on) {
    state.autoRotate = true;
    state.rotOffset = state.frozenAngle - turntable(state.t);
  } else {
    state.frozenAngle = rotationAngle(state.t);
    state.autoRotate = false;
  }
  ui.rotate.checked = on;
}
function setFilm(on) {
  state.film = on;
  document.body.classList.toggle('film', on);
  if (on) {
    restart(1.0); // one second of pure black before the first digit appears
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else if (document.fullscreenElement) {
    document.exitFullscreen?.();
  }
}
function setRes(r) {
  state.res = r;
  ui.res.value = r;
  resize();
}

ui.play.onclick = () => setPlaying(!state.playing);
ui.restart.onclick = () => restart();
ui.film.onclick = () => setFilm(true);
ui.speed.oninput = () => {
  state.speed = parseFloat(ui.speed.value);
  ui.speedv.textContent = `${state.speed.toFixed(2)}×`;
};
ui.rotate.onchange = () => setAutoRotate(ui.rotate.checked);
ui.flip.onchange = () => (field.material.uniforms.uFlip.value = ui.flip.checked ? 1 : 0);
ui.res.onchange = () => setRes(ui.res.value);
ui.scrub.oninput = () => seek(parseFloat(ui.scrub.value));
ui.record.onclick = () => (state.recording ? stopRecording() : startRecording());

window.addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
  switch (e.key) {
    case ' ': e.preventDefault(); setPlaying(!state.playing); break;
    case 'r': case 'R': restart(state.film ? 1.0 : 0); break;
    case 'f': case 'F': setFilm(!state.film); break;
    case 'Escape': if (state.film) setFilm(false); break;
    case 'a': case 'A': setAutoRotate(!state.autoRotate); toast(`auto-rotate ${state.autoRotate ? 'on' : 'off'}`); break;
    case 'ArrowRight': seek(state.t + 0.5); break;
    case 'ArrowLeft': seek(Math.max(-1, state.t - 0.5)); break;
    default: return;
  }
});

// ---------------------------------------------------------------- recording
function startRecording() {
  if (!window.MediaRecorder) return toast('MediaRecorder not supported');
  setRes('1080');
  state.speed = 1;
  ui.speed.value = '1';
  ui.speedv.textContent = '1.00×';
  const mime = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
    .find((m) => MediaRecorder.isTypeSupported(m));
  const stream = canvas.captureStream(60);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 24_000_000 });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    const blob = new Blob(chunks, { type: mime });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `binary-lily-1080x1920.${mime.includes('mp4') ? 'mp4' : 'webm'}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    toast('recording saved');
  };
  restart(0.6);
  rec.start(250);
  state.recording = { rec, stopAt: DURATION + 0.5 };
  ui.record.textContent = 'Stop recording';
  ui.record.classList.add('rec');
}
function stopRecording() {
  if (!state.recording) return;
  state.recording.rec.stop();
  state.recording = null;
  ui.record.textContent = 'Record 1080×1920';
  ui.record.classList.remove('rec');
}

// ---------------------------------------------------------------- loop
const binPct = ((field.binChars / field.chars) * 100).toFixed(1);
let last = performance.now();
let fpsAcc = 0, fpsFrames = 0, fps = 0, cpuMs = 0;

function renderAt(t) {
  const c0 = performance.now();
  bouquet.update(t);
  field.flush();
  cpuMs = cpuMs * 0.9 + (performance.now() - c0) * 0.1;
  group.rotation.y = rotationAngle(t);
  placeCamera(t);
  field.material.uniforms.uTime.value = t;
  // data streams feed the growth hardest, then keep running more calmly
  field.material.uniforms.uStream.value = lerp(1.0, 0.6, smoothstep(9, 12.5, t));
  composer.render();
}

function frame(now) {
  const dt = Math.min((now - last) / 1000, 1 / 20);
  last = now;
  if (state.playing) state.t += dt * state.speed;
  if (state.recording && state.t >= state.recording.stopAt) stopRecording();

  renderAt(state.t);

  fpsAcc += dt; fpsFrames++;
  if (fpsAcc > 0.5) {
    fps = fpsFrames / fpsAcc; fpsAcc = 0; fpsFrames = 0;
    ui.stats.textContent = `${field.count.toLocaleString()} glyphs · ${binPct}% binary · ${fps.toFixed(0)} fps · cpu ${cpuMs.toFixed(1)}ms · ${renderer.domElement.width}×${renderer.domElement.height}`;
  }
  ui.clock.textContent = `${state.t.toFixed(2)}s`;
  if (document.activeElement !== ui.scrub) ui.scrub.value = String(state.t);
  requestAnimationFrame(frame);
}
setPlaying(state.playing);
requestAnimationFrame(frame);

// Debug / testing hook (deterministic seek + single-frame render)
window.__lily = {
  seek: (t) => { state.t = t; renderAt(t); },
  pause: () => setPlaying(false),
  play: () => setPlaying(true),
  stats: () => ({ glyphs: field.count, binPct, fps, cpuMs }),
  zoom: (fov = 33) => { camera.fov = fov; camera.updateProjectionMatrix(); renderAt(state.t); },
};
if (params.get('film') === '1') setFilm(true);
if (params.get('ui') === '0') document.body.classList.add('film');
