import {
  BackSide, Color, CylinderGeometry, DataTexture, ExtrudeGeometry, Group, InstancedMesh, Material, Matrix4, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, MeshToonMaterial, NearestFilter, Object3D, RedFormat, Shape, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { KEYS, LAYOUT_H, LAYOUT_W, type KeyDef } from './layout';
import { buildKeycap, U } from './keycapGeometry';
import { buildAtlas, THEMES, type Theme } from './legends';
import { LOOKS, type Look } from './looks';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { BufferGeometry, Float32BufferAttribute } from 'three';

// Blender로 만든 모델(tools/blender/build_keyboard.py). '지금 디자인'(크림/먹)에서만 쓴다.
let MODEL: Map<string, BufferGeometry> | null = null;

export async function loadKeyboardModel(url: string) {
  try {
    const gltf = await new GLTFLoader().loadAsync(url);
    const map = new Map<string, BufferGeometry>();
    gltf.scene.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.updateMatrixWorld(true);
      const g = m.geometry.clone();
      g.applyMatrix4(m.matrixWorld);
      map.set(o.name, g);
    });
    MODEL = map;
  } catch (e) {
    console.warn('키보드 모델을 못 불러와 코드로 만든 모양을 씁니다', e);
  }
}

/** 모델 키캡에 글자 아틀라스 UV를 입힌다. 위를 향한 면은 셀에 투영, 옆면은 셀 배경색 한 점. */
function capFromModel(src: BufferGeometry, cell: [number, number, number, number]) {
  const g = src.clone();
  const p = g.attributes.position, n = g.attributes.normal;
  // 위를 향한 면 전체(둥근 모서리 포함)의 크기에 글자 셀을 맞춘다. 가장자리에서 글자가 늘어나지 않게.
  let maxX = 0, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < p.count; i++) {
    if (n.getY(i) <= 0.55) continue;
    maxX = Math.max(maxX, Math.abs(p.getX(i)));
    minZ = Math.min(minZ, p.getZ(i)); maxZ = Math.max(maxZ, p.getZ(i));
  }
  const wTop = maxX * 2, dTop = maxZ - minZ, zMid = (maxZ + minZ) / 2;
  const [u0, v0, u1, v1] = cell;
  const uv = new Float32Array(p.count * 2);
  // 옆면도 같은 투영을 쓴다: 셀 가장자리(배경색)로 모여서 글자가 번지지 않는다
  const pad = 0.01;
  for (let i = 0; i < p.count; i++) {
    const fx = Math.min(1 - pad, Math.max(pad, p.getX(i) / wTop + 0.5));
    const fz = Math.min(1 - pad, Math.max(pad, (p.getZ(i) - zMid) / dTop + 0.5));
    uv[i * 2] = u0 + (u1 - u0) * fx;
    uv[i * 2 + 1] = v1 - (v1 - v0) * fz;
  }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}

// 만화풍: 3단계 명암
function toonGradient() {
  const t = new DataTexture(new Uint8Array([90, 175, 255]), 3, 1, RedFormat);
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}

// 만화풍 외곽선: 뒷면을 법선 방향으로 조금 부풀려 검게 그린다
function outlineMaterial(thickness: number, color: string) {
  const m = new MeshBasicMaterial({ color, side: BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n transformed += normalize(normal) * ${thickness.toFixed(3)};`);
  };
  return m;
}

// 노브: 표면에 가는 홈(널링)을 낸 원기둥
function knobGeometry(r: number, h: number) {
  const g = new CylinderGeometry(r, r, h, 120, 1, false);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), y = p.getY(i);
    const rr = Math.hypot(x, z);
    if (rr < r * 0.99 || Math.abs(Math.abs(y) - h / 2) < 1e-4 && rr < r * 0.999) continue;
    const a = Math.atan2(z, x);
    const k = 1 + 0.035 * (Math.sin(a * 60) > 0 ? 1 : -1);
    p.setX(i, x * k); p.setZ(i, z * k);
  }
  g.computeVertexNormals();
  return g;
}

export interface Key {
  def: KeyDef;
  mesh: Mesh;
  restY: number;
  offset: number; // 현재 눌린 깊이(0..TRAVEL)
  vel: number;
  down: boolean;
}

function roundedRectShape(w: number, d: number, r: number) {
  const s = new Shape();
  const x = -w / 2, y = -d / 2;
  const path = s;
  path.moveTo(x + r, y);
  path.lineTo(x + w - r, y);
  path.quadraticCurveTo(x + w, y, x + w, y + r);
  path.lineTo(x + w, y + d - r);
  path.quadraticCurveTo(x + w, y + d, x + w - r, y + d);
  path.lineTo(x + r, y + d);
  path.quadraticCurveTo(x, y + d, x, y + d - r);
  path.lineTo(x, y + r);
  path.quadraticCurveTo(x, y, x + r, y);
  return s;
}

export class Keyboard {
  readonly group = new Group();
  readonly keys: Key[] = [];
  readonly byCode = new Map<string, Key>();
  readonly width: number;
  readonly depth: number;
  readonly height: number;
  private readonly capMat: MeshPhysicalMaterial | MeshToonMaterial;
  private readonly caseMat: MeshPhysicalMaterial | MeshToonMaterial;
  private readonly plateMat: MeshStandardMaterial | MeshToonMaterial;
  private caseBottomMat: MeshPhysicalMaterial | null = null;
  private chamferMat: MeshPhysicalMaterial | null = null;
  private readonly housingMat: MeshStandardMaterial | MeshToonMaterial;
  private readonly outlineMat: MeshBasicMaterial | null;
  private readonly atlas;
  private readonly keyDefs: KeyDef[];
  private readonly plateY: number;
  private readonly travel: number;
  themeIndex = 0;

  constructor(renderer: WebGLRenderer, readonly look: Look = LOOKS[0]) {
    const theme = look.theme;
    this.width = LAYOUT_W * U + look.bezel * 2;
    this.depth = LAYOUT_H * U + look.bezel * 2;
    this.height = look.caseH;
    this.plateY = look.caseH - 0.15 - look.capLift - 0.05; // 케이스 바닥에서 보강판까지
    this.travel = Math.min(0.4, look.capLift - 0.04);
    this.keyDefs = look.knob ? KEYS.filter((k) => k.code !== 'Delete') : KEYS;
    this.atlas = buildAtlas(this.keyDefs, renderer, theme, look.profile);

    if (look.toon) {
      const grad = toonGradient();
      this.capMat = new MeshToonMaterial({ map: this.atlas.texture, gradientMap: grad });
      this.caseMat = new MeshToonMaterial({ color: theme.case, gradientMap: grad });
      this.plateMat = new MeshToonMaterial({ color: theme.plate, gradientMap: grad });
      this.housingMat = new MeshToonMaterial({ color: theme.plate, gradientMap: grad });
      this.outlineMat = outlineMaterial(0.045, '#3a2e44');
    } else {
      this.capMat = new MeshPhysicalMaterial({
        map: this.atlas.texture,
        roughness: look.capRough,
        metalness: 0,
        sheen: 0.25,
        sheenRoughness: 0.8,
        sheenColor: new Color('#ffffff'),
      });
      this.caseMat = new MeshPhysicalMaterial({
        color: theme.case,
        roughness: look.caseRough,
        metalness: look.caseMetal,
        clearcoat: 0.15,
        clearcoatRoughness: 0.5,
      });
      this.plateMat = new MeshStandardMaterial({ color: theme.plate, roughness: 0.55, metalness: 0.6 });
      this.housingMat = new MeshStandardMaterial({ color: '#3b3b3f', roughness: 0.45, metalness: 0 });
      this.outlineMat = null;
    }

    this.buildCase();
    this.buildKeys();
    if (look.knob) this.buildKnob();
  }

  private outline(mesh: Mesh) {
    if (!this.outlineMat) return;
    const o = new Mesh(mesh.geometry, this.outlineMat);
    o.castShadow = false;
    mesh.add(o);
  }

  private buildKnob() {
    const del = KEYS.find((k) => k.code === 'Delete')!;
    const x0 = -(LAYOUT_W * U) / 2, z0 = -(LAYOUT_H * U) / 2;
    const top = this.plateY + 0.15 + this.look.capLift + 1.25;
    const bottom = this.plateY + 0.6;
    const knob = new Mesh(knobGeometry(0.82, top - bottom), new MeshPhysicalMaterial({
      color: this.look.theme.caps.accent.bg, metalness: 0.9, roughness: 0.32, clearcoat: 0.3,
    }));
    knob.position.set(x0 + (del.x + 0.5) * U, (top + bottom) / 2, z0 + (del.y + 0.5) * U);
    knob.castShadow = true;
    this.group.add(knob);
  }

  dispose() {
    const mats = new Set<Material>();
    this.group.traverse((o) => {
      const m = o as Mesh;
      if (!m.isMesh) return;
      m.geometry.dispose();
      (Array.isArray(m.material) ? m.material : [m.material]).forEach((x) => mats.add(x));
    });
    mats.forEach((m) => m.dispose());
    this.atlas.texture.dispose();
  }

  private get useModel() {
    return !!MODEL && this.look.id === 'classic';
  }

  private buildCaseFromModel() {
    const bottomMat = (this.caseMat as MeshPhysicalMaterial).clone();
    bottomMat.color.multiplyScalar(0.78);
    this.caseBottomMat = bottomMat;
    const rubber = new MeshStandardMaterial({ color: '#2a2a2c', roughness: 0.9 });
    // 다이아몬드 컷 모서리: 케이스 색을 밝게 한 거울 같은 금속
    const chamferMat = new MeshPhysicalMaterial({ color: (this.caseMat as MeshPhysicalMaterial).color.clone().lerp(new Color('#ffffff'), 0.45), metalness: 1, roughness: 0.1 });
    this.chamferMat = chamferMat;
    // case_top 은 재질이 둘이라 두 조각으로 온다. 꼭짓점이 적은 쪽이 깎인 모서리 띠.
    const topParts = [...MODEL!.keys()].filter((k) => k.startsWith('case_top'))
      .sort((x, y) => MODEL!.get(y)!.attributes.position.count - MODEL!.get(x)!.attributes.position.count);
    const parts: [string, Material][] = [['case_bottom', bottomMat], ['plate', this.plateMat]];
    topParts.forEach((k, i) => parts.push([k, i === 0 ? this.caseMat : chamferMat]));
    for (let i = 0; i < 4; i++) parts.push([`foot_${i}`, rubber]);
    for (const [name, mat] of parts) {
      const g = MODEL!.get(name);
      if (!g) continue;
      const mesh = new Mesh(g.clone(), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  private buildCase() {
    if (this.useModel) { this.buildCaseFromModel(); this.buildHousings(); return; }
    const w = this.width, d = this.depth;
    // 케이스 벽: 바깥 둥근 사각형에서 안쪽을 뚫어 압출
    const CASE_H = this.look.caseH, PLATE_Y = this.plateY;
    const outer = roundedRectShape(w, d, this.look.caseRadius);
    const innerW = LAYOUT_W * U + 0.3, innerD = LAYOUT_H * U + 0.3;
    outer.holes.push(roundedRectShape(innerW, innerD, 0.25));
    const wallGeo = new ExtrudeGeometry(outer, {
      depth: CASE_H - 0.3, bevelEnabled: true, bevelThickness: 0.15, bevelSize: 0.15, bevelSegments: 6, curveSegments: 12,
    });
    wallGeo.rotateX(-Math.PI / 2);
    wallGeo.translate(0, 0.15, 0);
    const walls = new Mesh(wallGeo, this.caseMat);
    walls.castShadow = true;
    walls.receiveShadow = true;
    this.group.add(walls);
    this.outline(walls);

    // 케이스 바닥 안쪽(보강판 아래가 비어 보이지 않게)
    const floorGeo = new ExtrudeGeometry(roundedRectShape(innerW + 0.2, innerD + 0.2, 0.3), { depth: PLATE_Y, bevelEnabled: false });
    floorGeo.rotateX(-Math.PI / 2);
    const floor = new Mesh(floorGeo, this.caseMat);
    floor.receiveShadow = true;
    this.group.add(floor);

    // 보강판
    const plateGeo = new ExtrudeGeometry(roundedRectShape(innerW - 0.05, innerD - 0.05, 0.2), { depth: 0.15, bevelEnabled: false });
    plateGeo.rotateX(-Math.PI / 2);
    const plate = new Mesh(plateGeo, this.plateMat);
    plate.position.y = PLATE_Y;
    plate.receiveShadow = true;
    this.group.add(plate);

    this.buildHousings();
  }

  private buildHousings() {
    const PLATE_Y = this.plateY;
    // 스위치 하우징(키캡 아래 틈으로 보이는 부분)
    const housingH = Math.min(0.55, this.look.capLift - 0.02);
    const housingGeo = new RoundedBoxGeometry(1.4, housingH, 1.4, 2, Math.min(0.08, housingH / 2 - 0.01));
    const housings = new InstancedMesh(housingGeo, this.housingMat, this.keyDefs.length);
    const m = new Matrix4();
    const x0 = -(LAYOUT_W * U) / 2, z0 = -(LAYOUT_H * U) / 2;
    this.keyDefs.forEach((def, i) => {
      m.makeTranslation(x0 + (def.x + def.w / 2) * U, PLATE_Y + 0.15 + housingH / 2, z0 + (def.y + 0.5) * U);
      housings.setMatrixAt(i, m);
    });
    housings.receiveShadow = true;
    this.group.add(housings);
  }

  private buildKeys() {
    const x0 = -(LAYOUT_W * U) / 2, z0 = -(LAYOUT_H * U) / 2;
    for (const def of this.keyDefs) {
      const cell = this.atlas.cells.get(def.code)!;
      const built = buildKeycap(def.w, def.row, cell, this.look.profile);
      const { shape } = built;
      const modelCap = this.useModel ? MODEL!.get(`cap_${String(def.w).replace('.', 'p')}_${def.row}`) : undefined;
      const geo = modelCap ? capFromModel(modelCap, cell) : built.geo;
      if (modelCap) built.geo.dispose();
      const mesh = new Mesh(geo, this.capMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const restY = this.plateY + 0.15 + this.look.capLift + shape.hCenter;
      mesh.position.set(x0 + (def.x + def.w / 2) * U, restY, z0 + (def.y + 0.5) * U);
      mesh.userData.code = def.code;
      this.group.add(mesh);
      this.outline(mesh);
      const key: Key = { def, mesh, restY, offset: 0, vel: 0, down: false };
      this.keys.push(key);
      this.byCode.set(def.code, key);
    }
  }

  get pickables(): Object3D[] {
    return this.keys.map((k) => k.mesh);
  }

  setTheme(i: number) {
    this.themeIndex = i % THEMES.length;
    const t: Theme = THEMES[this.themeIndex];
    this.atlas.redraw(t);
    this.caseMat.color.set(t.case);
    this.caseBottomMat?.color.set(t.case).multiplyScalar(0.78);
    this.chamferMat?.color.set(t.case).lerp(new Color('#ffffff'), 0.45);
    this.plateMat.color.set(t.plate);
  }

  press(code: string) {
    const k = this.byCode.get(code);
    if (k) k.down = true;
    return k;
  }

  release(code: string) {
    const k = this.byCode.get(code);
    if (k) k.down = false;
    return k;
  }

  /** 스프링으로 키 위치를 갱신한다. 움직이는 키가 있으면 true. */
  update(dt: number): boolean {
    let moving = false;
    const step = Math.min(dt, 1 / 30);
    for (const k of this.keys) {
      const target = k.down ? this.travel : 0;
      if (!k.down && k.offset === 0 && k.vel === 0) continue;
      // 누를 땐 빠르고 단단하게, 뗄 땐 스프링이 약간 튕기게
      const stiff = k.down ? 2600 : 1400;
      const damp = k.down ? 2 * Math.sqrt(stiff) : 2 * Math.sqrt(stiff) * 0.55;
      const sub = 4;
      for (let i = 0; i < sub; i++) {
        const h = step / sub;
        const acc = stiff * (target - k.offset) - damp * k.vel;
        k.vel += acc * h;
        k.offset += k.vel * h;
        if (k.offset > this.travel) { k.offset = this.travel; k.vel = 0; }
      }
      if (!k.down && Math.abs(k.offset) < 1e-4 && Math.abs(k.vel) < 1e-3) { k.offset = 0; k.vel = 0; }
      else moving = true;
      k.mesh.position.y = k.restY - k.offset;
    }
    return moving;
  }
}
