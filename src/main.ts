import './style.css';
import {
  Color, DirectionalLight, Fog, MathUtils, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Raycaster, Scene,
  SRGBColorSpace, Texture, Timer, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Keyboard, type Key } from './keyboard/keyboard';
import { CODE_ALIAS, LAYOUT_W } from './keyboard/layout';
import { buildContactShadow, buildDesk } from './scene/desk';
import { buildStudioEnv, KEY_LIGHT_DIR } from './scene/studio';
import { SoundEngine } from './audio/engine';
import { SWITCHES, type SizeClass } from './audio/synth';
import { FrameMonitor, initialTier, lower, settingsFor, type QualitySettings, type Tier } from './quality';
import { THEMES } from './keyboard/legends';

const BG = new Color('#E8DFD3');

const container = document.getElementById('stage')!;
const canvas = document.createElement('canvas');
container.appendChild(canvas);

const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.type = PCFShadowMap;

const scene = new Scene();
scene.background = BG;
scene.fog = new Fog(BG, 70, 150);

const camera = new PerspectiveCamera(26, 1, 1, 400);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.enablePan = false;
controls.minPolarAngle = MathUtils.degToRad(12);
controls.maxPolarAngle = MathUtils.degToRad(78);
controls.minAzimuthAngle = MathUtils.degToRad(-70);
controls.maxAzimuthAngle = MathUtils.degToRad(70);
controls.target.set(0, 1.5, 0.6);

const keyboard = new Keyboard(renderer);
scene.add(keyboard.group);

const contact = buildContactShadow(keyboard.width, keyboard.depth);
scene.add(contact);

const light = new DirectionalLight(new Color(1.0, 0.95, 0.88), 2.8);
light.position.copy(KEY_LIGHT_DIR).multiplyScalar(60);
light.shadow.camera.left = -26;
light.shadow.camera.right = 26;
light.shadow.camera.top = 18;
light.shadow.camera.bottom = -18;
light.shadow.camera.near = 20;
light.shadow.camera.far = 110;
light.shadow.bias = -0.0004;
light.shadow.normalBias = 0.02;
light.shadow.radius = 3;
scene.add(light);

// ---------- 화질 ----------
let quality: QualitySettings;
let envTex: Texture | null = null;
let desk: ReturnType<typeof buildDesk> | null = null;

function applyQuality(tier: Tier) {
  quality = settingsFor(tier);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxDpr));
  renderer.shadowMap.enabled = quality.shadows;
  light.castShadow = quality.shadows;
  if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null as never; }
  light.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  contact.material.opacity = quality.shadows ? 0.35 : 0.6;

  envTex?.dispose();
  envTex = buildStudioEnv(renderer, quality.envSize);
  scene.environment = envTex;
  scene.environmentIntensity = 0.7;

  if (!desk || (desk.material.map?.image as HTMLCanvasElement).width !== quality.woodSize) {
    if (desk) { scene.remove(desk); desk.geometry.dispose(); desk.material.map?.dispose(); desk.material.roughnessMap?.dispose(); desk.material.dispose(); }
    desk = buildDesk(renderer, quality.woodSize);
    scene.add(desk);
  }
  // 그림자 켜짐 여부가 바뀌면 셰이더를 다시 만들어야 한다
  scene.traverse((o) => { const m = (o as { material?: { needsUpdate: boolean } }).material; if (m) m.needsUpdate = true; });
  resize();
  updateQualityLabel();
  markDirty();
}

const monitor = new FrameMonitor(() => {
  const next = lower(quality.tier);
  if (next) applyQuality(next);
});

// ---------- 카메라 맞추기 ----------
const VIEW_DIR = new Vector3(-0.08, 0.66, 0.74).normalize();
const VIEW_DIR_PORTRAIT = new Vector3(0, 0.86, 0.5).normalize();
let viewDir = VIEW_DIR;
let fitDistance = 60;

function resize() {
  const w = container.clientWidth, h = container.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // 키보드 폭이 화면 가로에 들어오도록 거리 계산
  const vFov = MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
  const portrait = camera.aspect < 1;
  const margin = portrait ? 1.05 : 1.25;
  viewDir = portrait ? VIEW_DIR_PORTRAIT : VIEW_DIR;
  const needW = (keyboard.width * margin) / 2 / Math.tan(hFov / 2);
  const needH = (keyboard.depth * 2.4) / 2 / Math.tan(vFov / 2);
  fitDistance = Math.max(needW, needH);
  controls.minDistance = fitDistance * 0.45;
  controls.maxDistance = fitDistance * 1.6;
  camera.far = fitDistance * 4;
  scene.fog = new Fog(BG, fitDistance * 1.3, fitDistance * 3);
  camera.updateProjectionMatrix();
  markDirty();
}
window.addEventListener('resize', resize);

// 첫 화면: 조금 멀리서 다가오는 카메라
let intro = 0;
const INTRO_SEC = 1.8;
function placeIntroCamera(t: number) {
  const e = 1 - Math.pow(1 - t, 3);
  const dist = fitDistance * (1.35 - 0.35 * e);
  const az = MathUtils.degToRad(-28 * (1 - e));
  const dir = viewDir.clone().applyAxisAngle(new Vector3(0, 1, 0), az);
  camera.position.copy(controls.target).addScaledVector(dir, dist);
  camera.lookAt(controls.target);
}

// ---------- 소리 ----------
const sound = new SoundEngine();

function sizeOf(k: Key | undefined): SizeClass {
  if (!k) return 'normal';
  if (k.def.code === 'Space') return 'space';
  return k.def.w >= 2 ? 'wide' : 'normal';
}
function panOf(k: Key | undefined) {
  if (!k) return 0;
  return ((k.def.x + k.def.w / 2) / LAYOUT_W - 0.5) * 1.1;
}

// ---------- 입력 ----------
const held = new Set<string>();
let dirty = true;
function markDirty() { dirty = true; }

function down(code: string) {
  if (held.has(code)) return;
  held.add(code);
  sound.unlock();
  const k = keyboard.press(code);
  sound.play('down', sizeOf(k), panOf(k));
  hideHint();
  markDirty();
}
function up(code: string) {
  if (!held.delete(code)) return;
  const k = keyboard.release(code);
  sound.play('up', sizeOf(k), panOf(k));
  markDirty();
}

const PREVENT = new Set(['Tab', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Backspace', 'Quote', 'Slash',
  'Enter', 'AltLeft', 'AltRight', 'PageUp', 'PageDown', 'Home', 'End', 'Escape']);

window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement)?.closest?.('input, textarea, select')) return;
  const code = CODE_ALIAS[e.code] ?? e.code;
  if (PREVENT.has(code) && !e.ctrlKey && !e.metaKey) e.preventDefault();
  if (e.repeat) return;
  down(code);
});
window.addEventListener('keyup', (e) => up(CODE_ALIAS[e.code] ?? e.code));
window.addEventListener('blur', () => { for (const c of [...held]) up(c); });

// 화면의 키를 클릭/터치. 키를 맞히면 카메라 회전 대신 키를 누른다.
const ray = new Raycaster();
const ndc = new Vector2();
const pointerKeys = new Map<number, string>();
container.addEventListener('pointerdown', (e) => {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(keyboard.pickables, false)[0];
  if (!hit) return;
  e.stopPropagation();
  e.preventDefault();
  const code = hit.object.userData.code as string;
  pointerKeys.set(e.pointerId, code);
  container.setPointerCapture(e.pointerId);
  down(code);
}, { capture: true });
const endPointer = (e: PointerEvent) => {
  const code = pointerKeys.get(e.pointerId);
  if (code) { pointerKeys.delete(e.pointerId); up(code); }
};
container.addEventListener('pointerup', endPointer);
container.addEventListener('pointercancel', endPointer);
controls.addEventListener('change', markDirty);

// ---------- UI ----------
const hint = document.getElementById('hint')!;
let hintHidden = false;
function hideHint() { if (!hintHidden) { hintHidden = true; hint.classList.add('hidden'); } }

const switchBar = document.getElementById('switches')!;
const switchDesc = document.getElementById('switch-desc')!;
for (const s of SWITCHES) {
  const b = document.createElement('button');
  b.textContent = s.name;
  b.dataset.id = s.id;
  b.addEventListener('click', () => selectSwitch(s.id));
  switchBar.appendChild(b);
}
function selectSwitch(id: typeof SWITCHES[number]['id']) {
  sound.switchId = id;
  sound.unlock();
  sound.warm(id);
  for (const b of switchBar.querySelectorAll('button')) b.classList.toggle('on', b.dataset.id === id);
  switchDesc.textContent = SWITCHES.find((s) => s.id === id)!.desc;
}
selectSwitch('linear');

const themeBtn = document.getElementById('theme') as HTMLButtonElement;
const renderThemeLabel = () => { themeBtn.textContent = `키캡: ${THEMES[keyboard.themeIndex].name}`; };
themeBtn.addEventListener('click', () => { keyboard.setTheme(keyboard.themeIndex + 1); renderThemeLabel(); markDirty(); });
renderThemeLabel();

const muteBtn = document.getElementById('mute') as HTMLButtonElement;
muteBtn.addEventListener('click', () => {
  sound.muted = !sound.muted;
  muteBtn.textContent = sound.muted ? '소리 꺼짐' : '소리 켜짐';
  muteBtn.classList.toggle('off', sound.muted);
});

const qualityBtn = document.getElementById('quality') as HTMLButtonElement;
const TIER_NAME: Record<Tier, string> = { high: '높음', medium: '보통', low: '낮음' };
function updateQualityLabel() { qualityBtn.textContent = `화질: ${TIER_NAME[quality.tier]}`; }
qualityBtn.addEventListener('click', () => {
  applyQuality(quality.tier === 'high' ? 'medium' : quality.tier === 'medium' ? 'low' : 'high');
});

// ---------- 루프 ----------
applyQuality(initialTier());
placeIntroCamera(0);

const timer = new Timer();
timer.connect(document);
renderer.setAnimationLoop((now) => {
  timer.update(now);
  const dt = timer.getDelta();
  let rendering = false;
  if (intro < 1) {
    intro = Math.min(1, intro + dt / INTRO_SEC);
    placeIntroCamera(intro);
    dirty = true;
  } else if (controls.update(dt)) {
    dirty = true;
  }
  if (keyboard.update(dt)) dirty = true;
  if (dirty) {
    renderer.render(scene, camera);
    dirty = false;
    rendering = true;
  }
  monitor.frame(now, rendering);
});
