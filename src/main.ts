import './style.css';
import {
  Color, DirectionalLight, Fog, Group, Mesh, MeshToonMaterial, PlaneGeometry, MathUtils, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, Raycaster, Scene,
  SRGBColorSpace, Texture, Timer, Vector2, Vector3, WebGLRenderer,
} from 'three';
import { Keyboard, loadKeyboardModel, type Key } from './keyboard/keyboard';
import { CODE_ALIAS, LAYOUT_W } from './keyboard/layout';
import { buildContactShadow, buildDesk } from './scene/desk';
import { buildStudioEnv, KEY_LIGHT_DIR } from './scene/studio';
import { SwitchModel } from './scene/switchModel';
import { Turntable } from './turntable';
import { SoundEngine } from './audio/engine';
import { SWITCHES, type SizeClass, type SwitchId } from './audio/synth';
import { FrameMonitor, initialTier, lower, settingsFor, type QualitySettings, type Tier } from './quality';
import { THEMES } from './keyboard/legends';
import { LOOKS } from './keyboard/looks';
import { backdrop, Post } from './scene/post';

// 배경은 CSS(2D)로 그리고, 3D 캔버스는 투명하게 겹친다.
const container = document.getElementById('stage')!;
const canvas = document.createElement('canvas');
container.appendChild(canvas);

const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setClearColor(0x000000, 0);
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = NeutralToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.type = PCFShadowMap;

const scene = new Scene();
const BACKDROPS: Record<string, Texture> = {
  'bg-paper': backdrop([[0, '#f6f0e8'], [0.55, '#ece3d7'], [1, '#dccfbf']]),
  'bg-studio': backdrop([[0, '#3b5578'], [0.55, '#1d2b40'], [1, '#0f1622']]),
  'bg-toon': backdrop([[0, '#f3e6ff'], [1, '#f3e6ff']], '#e2cdf7'),
  'bg-slim': backdrop([[0, '#e9ebef'], [1, '#d5d8de']]),
};

// 카메라는 고정. 물체만 돌린다.
const camera = new PerspectiveCamera(26, 1, 1, 400);
const LOOK_AT = new Vector3(0, 1.5, 0.6);
const VIEW_DIR = new Vector3(0, 0.66, 0.74).normalize(); // x = 0: 키보드가 화면에서 수평으로 보이게
const VIEW_DIR_PORTRAIT = new Vector3(0, 0.86, 0.5).normalize();

// ---------- 키보드 ----------
// 2단계 선택지: 디자인 시안(LOOKS) + 지금 디자인의 색 테마
const DESIGNS = [
  { look: 0, theme: 0, name: '크림' },
  { look: 0, theme: 1, name: '먹' },
  { look: 1, theme: -1, name: LOOKS[1].name },
  { look: 2, theme: -1, name: LOOKS[2].name },
  { look: 3, theme: -1, name: LOOKS[3].name },
];
const startDesign = Math.max(0, DESIGNS.findIndex((d) => LOOKS[d.look].id === new URLSearchParams(location.search).get('look')));

await loadKeyboardModel(`${import.meta.env.BASE_URL}models/keyboard.glb`);
let keyboard = new Keyboard(renderer, LOOKS[DESIGNS[startDesign].look]);
const kbPivot = new Group(); // 회전 중심을 키보드 가운데로
kbPivot.position.copy(LOOK_AT);
keyboard.group.position.set(-LOOK_AT.x, -LOOK_AT.y, -LOOK_AT.z);
kbPivot.add(keyboard.group);
const kbStage = new Group();
kbStage.add(kbPivot);
let kbShadow = buildContactShadow(keyboard.width, keyboard.depth);
kbStage.add(kbShadow);
scene.add(kbStage);

// 카툰 시안용 단색 책상
const toonDesk = new Mesh(new PlaneGeometry(240, 240), new MeshToonMaterial({ color: '#F6DDBE' }));
toonDesk.rotation.x = -Math.PI / 2;
toonDesk.receiveShadow = false; // 셀 셰이딩에선 그림자가 새까맣게 나와서 접지 그림자만 쓴다
toonDesk.visible = false;
scene.add(toonDesk);

// ---------- 스위치 ----------
const SWITCH_SCALE = 7;
const sw = new SwitchModel();
const swPivot = new Group();
swPivot.position.copy(LOOK_AT);
sw.group.scale.setScalar(SWITCH_SCALE);
sw.group.position.y = -(sw.height * SWITCH_SCALE) / 2;
swPivot.add(sw.group);
const swStage = new Group();
swStage.add(swPivot);
const swShadow = buildContactShadow(1.56 * SWITCH_SCALE * 1.4, 1.56 * SWITCH_SCALE * 1.4);
swShadow.position.y = LOOK_AT.y - (sw.height * SWITCH_SCALE) / 2 - 2.6;
swShadow.position.z = LOOK_AT.z;
swStage.add(swShadow);
scene.add(swStage);

const kbTurn = new Turntable(kbPivot);
const swTurn = new Turntable(swPivot, 1.3);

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
let desk: ReturnType<typeof buildDesk> | null = null; // 타이핑 단계에서만 보이는 책상
const DESK_FOG = new Color('#ece3d7');

function applyQuality(tier: Tier) {
  quality = settingsFor(tier);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.maxDpr));
  renderer.shadowMap.enabled = quality.shadows;
  post ??= new Post(renderer, scene, camera);
  post.setAO(quality.ao);
  light.castShadow = quality.shadows;
  if (light.shadow.map) { light.shadow.map.dispose(); light.shadow.map = null as never; }
  light.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);

  envTex?.dispose();
  envTex = buildStudioEnv(renderer, quality.envSize);
  scene.environment = envTex;
  scene.environmentIntensity = keyboard.look.envIntensity;

  if (!desk || (desk.material.map?.image as HTMLCanvasElement).width !== quality.woodSize) {
    if (desk) { scene.remove(desk); desk.geometry.dispose(); desk.material.map?.dispose(); desk.material.roughnessMap?.dispose(); desk.material.dispose(); }
    desk = buildDesk(renderer, quality.woodSize);
    scene.add(desk);
    updateDesk();
  }

  scene.traverse((o) => { const m = (o as { material?: { needsUpdate: boolean } }).material; if (m) m.needsUpdate = true; });
  resize();
  updateQualityLabel();
  markDirty();
}

let post: Post;

const monitor = new FrameMonitor(() => {
  const next = lower(quality.tier);
  if (next) applyQuality(next);
});

// ---------- 카메라 맞추기 ----------
let fogRange: [number, number] = [80, 180];
function resize() {
  const w = container.clientWidth, h = container.clientHeight;
  renderer.setSize(w, h, false);
  post?.setSize(w, h);
  camera.aspect = w / h;
  const portrait = camera.aspect < 1;
  const vFov = MathUtils.degToRad(camera.fov);
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
  const margin = portrait ? 1.05 : step === 'type' ? 1.25 : 1.02; // 고르는 단계에선 키캡이 크게 보이게 더 가까이
  const needW = (keyboard.width * margin) / 2 / Math.tan(hFov / 2);
  const needH = (keyboard.depth * 2.4) / 2 / Math.tan(vFov / 2);
  const dist = Math.max(needW, needH);
  camera.far = dist * 4;
  scene.fog = step === 'type' ? new Fog(DESK_FOG, dist * 1.3, dist * 3) : null;
  fogRange = [dist * 1.3, dist * 3];
  camera.position.copy(LOOK_AT).addScaledVector(portrait ? VIEW_DIR_PORTRAIT : VIEW_DIR, dist);
  camera.lookAt(LOOK_AT);
  camera.updateProjectionMatrix();
  markDirty();
}
window.addEventListener('resize', resize);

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

// ---------- 단계 ----------
type Step = 'switch' | 'design' | 'type';
let step: Step = 'switch';
let switchId: SwitchId = 'linear';
let designIndex = startDesign;
let stageAnim = 1; // 0 → 1 등장 애니메이션

function setStep(next: Step) {
  step = next;
  for (const k of [...held]) up(k);
  swStage.visible = step === 'switch';
  kbStage.visible = step !== 'switch';
  kbTurn.enabled = step === 'design';
  swTurn.enabled = step === 'switch';
  if (step === 'type') kbTurn.snap(); // 타이핑은 바로 정면·수평으로 고정
  updateDesk();
  resize();
  scene.fog = step === 'type' ? new Fog(DESK_FOG, fogRange[0], fogRange[1]) : null;
  if (step === 'design' || step === 'switch') stageAnim = step === 'design' && prevStep === 'type' ? 1 : 0;
  prevStep = step;
  renderUI();
  markDirty();
}
let prevStep: Step = 'switch';

// ---------- 입력 ----------
const held = new Set<string>();
let dirty = true;
function markDirty() { dirty = true; }

function down(code: string) {
  if (held.has(code)) return;
  held.add(code);
  sound.unlock();
  if (step === 'switch') {
    sw.press();
    sound.play('down', 'normal', 0);
  } else {
    const k = keyboard.press(code);
    sound.play('down', sizeOf(k), panOf(k));
  }
  hideHint();
  markDirty();
}
function up(code: string) {
  if (!held.delete(code)) return;
  if (step === 'switch') {
    if (held.size === 0) sw.release();
    sound.play('up', 'normal', 0);
  } else {
    const k = keyboard.release(code);
    sound.play('up', sizeOf(k), panOf(k));
  }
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

// 포인터: 타이핑 단계에선 화면의 키를 누르고, 고르는 단계에선 물체를 돌린다.
const ray = new Raycaster();
const ndc = new Vector2();
const pointerKeys = new Map<number, string>();
let dragId: number | null = null;
let tap: { x: number; y: number; t: number; onSwitch: boolean } | null = null;

function pick(e: PointerEvent, objects: import('three').Object3D[]) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  return ray.intersectObjects(objects, true)[0];
}

container.addEventListener('pointerdown', (e) => {
  container.setPointerCapture(e.pointerId);
  if (step === 'type') {
    const hit = pick(e, keyboard.pickables);
    if (!hit) return;
    const code = hit.object.userData.code as string;
    pointerKeys.set(e.pointerId, `ptr:${e.pointerId}:${code}`);
    downPointerKey(code, e.pointerId);
    return;
  }
  if (dragId !== null) return;
  dragId = e.pointerId;
  const turn = step === 'switch' ? swTurn : kbTurn;
  turn.start(e.clientX, e.clientY);
  tap = { x: e.clientX, y: e.clientY, t: performance.now(), onSwitch: step === 'switch' && !!pick(e, sw.pickables) };
});
container.addEventListener('pointermove', (e) => {
  if (e.pointerId !== dragId) return;
  (step === 'switch' ? swTurn : kbTurn).move(e.clientX, e.clientY, container.clientHeight);
  markDirty();
});
const endPointer = (e: PointerEvent) => {
  const code = pointerKeys.get(e.pointerId);
  if (code) { pointerKeys.delete(e.pointerId); upPointerKey(code); }
  if (e.pointerId === dragId) {
    (step === 'switch' ? swTurn : kbTurn).end();
    dragId = null;
    // 스위치를 움직이지 않고 톡 누르면 눌러서 소리를 낸다
    if (tap?.onSwitch && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) < 6 && performance.now() - tap.t < 400) {
      down('ptr-tap');
      setTimeout(() => up('ptr-tap'), 90);
    }
    tap = null;
  }
};
container.addEventListener('pointerup', endPointer);
container.addEventListener('pointercancel', endPointer);

// 화면 키는 실제 키와 구분해서 held에 넣는다(같은 키를 키보드와 손가락이 동시에 눌러도 꼬이지 않게)
function downPointerKey(code: string, id: number) {
  const tag = `ptr:${id}:${code}`;
  if (held.has(tag)) return;
  held.add(tag);
  sound.unlock();
  const k = keyboard.press(code);
  sound.play('down', sizeOf(k), panOf(k));
  hideHint();
  markDirty();
}
function upPointerKey(tag: string) {
  if (!held.delete(tag)) return;
  const code = tag.split(':').slice(2).join(':');
  const k = keyboard.release(code);
  sound.play('up', sizeOf(k), panOf(k));
  markDirty();
}

// ---------- UI ----------
const hint = document.getElementById('hint')!;
function hideHint() { hint.classList.add('hidden'); }
function showHint(text: string) { hint.textContent = text; hint.classList.remove('hidden'); }

const stepsEl = document.getElementById('steps')!;
const options = document.getElementById('options')!;
const desc = document.getElementById('desc')!;
const backBtn = document.getElementById('back') as HTMLButtonElement;
const nextBtn = document.getElementById('next') as HTMLButtonElement;

const STEP_ORDER: Step[] = ['switch', 'design', 'type'];
const HINTS: Record<Step, string> = {
  switch: '끌어서 돌려보고, 스위치를 누르거나 아무 키나 쳐서 소리를 들어보세요.',
  design: '끌어서 키보드를 돌려보세요.',
  type: '아무 키나 눌러보세요. 화면의 키를 눌러도 돼요.',
};

function renderUI() {
  for (const el of stepsEl.querySelectorAll<HTMLElement>('[data-step]')) {
    const i = STEP_ORDER.indexOf(el.dataset.step as Step), cur = STEP_ORDER.indexOf(step);
    el.classList.toggle('on', i === cur);
    el.classList.toggle('done', i < cur);
  }
  options.replaceChildren();
  if (step === 'switch') {
    for (const s of SWITCHES) options.appendChild(optionButton(s.name, s.id === switchId, () => selectSwitch(s.id)));
    desc.textContent = SWITCHES.find((s) => s.id === switchId)!.desc;
  } else if (step === 'design') {
    DESIGNS.forEach((d, i) => options.appendChild(optionButton(d.name, i === designIndex, () => selectDesign(i))));
    const d = DESIGNS[designIndex];
    desc.textContent = d.theme >= 0 ? `${THEMES[d.theme].name} 키캡 · 75% 배열` : LOOKS[d.look].desc;
  } else {
    desc.textContent = `${SWITCHES.find((s) => s.id === switchId)!.name} · ${DESIGNS[designIndex].name}`;
  }
  options.hidden = step === 'type';
  backBtn.hidden = step === 'switch';
  backBtn.textContent = step === 'type' ? '다시 고르기' : '이전';
  nextBtn.hidden = step === 'type';
  nextBtn.textContent = step === 'design' ? '이걸로 타이핑하기' : '다음';
  showHint(HINTS[step]);
}

function optionButton(label: string, on: boolean, onClick: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.classList.toggle('on', on);
  b.addEventListener('click', onClick);
  return b;
}

function selectSwitch(id: SwitchId, fromUser = true) {
  switchId = id;
  sound.switchId = id;
  sw.setType(id);
  if (fromUser) sound.unlock();
  sound.warm(id);
  renderUI();
  markDirty();
}
function selectDesign(i: number) {
  const d = DESIGNS[i];
  designIndex = i;
  if (keyboard.look !== LOOKS[d.look]) {
    for (const c of [...held]) up(c);
    kbPivot.remove(keyboard.group);
    keyboard.dispose();
    keyboard = new Keyboard(renderer, LOOKS[d.look]);
    keyboard.group.position.set(-LOOK_AT.x, -LOOK_AT.y, -LOOK_AT.z);
    kbPivot.add(keyboard.group);
    kbStage.remove(kbShadow);
    kbShadow.geometry.dispose(); kbShadow.material.dispose();
    kbShadow = buildContactShadow(keyboard.width, keyboard.depth);
    kbStage.add(kbShadow);
    applyLook();
  }
  if (d.theme >= 0) keyboard.setTheme(d.theme);
  renderUI();
  markDirty();
}

// 시안마다 배경, 조명 세기, 책상이 다르다
function applyLook() {
  const look = keyboard.look;
  document.body.className = look.bodyClass;
  scene.background = BACKDROPS[look.bodyClass] ?? null;
  scene.environmentIntensity = look.envIntensity;
  light.intensity = look.lightIntensity;
  updateDesk();
  resize();
}
function updateDesk() {
  const toon = keyboard.look.toon;
  if (desk) desk.visible = step === 'type' && !toon;
  toonDesk.visible = step === 'type' && toon;
  document.body.classList.toggle('on-desk', step === 'type'); // 책상 위에서는 어두운 글자
}

nextBtn.addEventListener('click', () => setStep(step === 'switch' ? 'design' : 'type'));
backBtn.addEventListener('click', () => setStep('switch'));
// 버튼 위에서 Space/Enter가 버튼을 누르지 않게(타이핑과 겹침)
for (const b of [nextBtn, backBtn]) b.addEventListener('keydown', (e) => e.preventDefault());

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
applyLook();
if (DESIGNS[startDesign].theme > 0) keyboard.setTheme(DESIGNS[startDesign].theme);
selectSwitch('linear', false);
setStep('switch');

const timer = new Timer();
timer.connect(document);
renderer.setAnimationLoop((now) => {
  timer.update(now);
  const dt = timer.getDelta();
  let rendering = false;

  // 단계가 바뀌면 물체가 아래에서 살짝 떠오르며 나타난다
  if (stageAnim < 1) {
    stageAnim = Math.min(1, stageAnim + dt / 0.6);
    const e = 1 - Math.pow(1 - stageAnim, 3);
    const stage = step === 'switch' ? swPivot : kbPivot;
    stage.position.y = LOOK_AT.y - 2.5 * (1 - e);
    stage.scale.setScalar(0.92 + 0.08 * e);
    dirty = true;
  }
  if (swStage.visible && swTurn.update(dt)) dirty = true;
  if (kbStage.visible && kbTurn.update(dt)) dirty = true;
  // 돌려 놓으면 바닥 그림자가 어색하니 흐리게
  kbShadow.material.opacity = (quality.shadows ? 0.35 : 0.6) * Math.max(0, 1 - kbTurn.isTilted * 2.5);
  swShadow.material.opacity = 0.3 * Math.max(0, 1 - Math.abs(swTurn.pitch) * 1.5);
  if (sw.update(dt)) dirty = true;
  if (keyboard.update(dt)) dirty = true;
  if (dirty) {
    if (post.ao) post.render(); else renderer.render(scene, camera);
    dirty = false;
    rendering = true;
  }
  monitor.frame(now, rendering);
});
