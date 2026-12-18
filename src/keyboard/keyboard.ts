import {
  Color, ExtrudeGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Shape, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { KEYS, LAYOUT_H, LAYOUT_W, type KeyDef } from './layout';
import { buildKeycap, U } from './keycapGeometry';
import { buildAtlas, THEMES, type Theme } from './legends';

const TRAVEL = 0.4; // 4mm
const BEZEL = 1.1;
const CASE_H = 2.0;
const PLATE_Y = 1.05; // 케이스 바닥에서 보강판까지
const CAP_LIFT = 0.75; // 보강판에서 키캡 윗면까지(누르지 않았을 때) - 줄별 높이는 따로 더한다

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
  readonly width = LAYOUT_W * U + BEZEL * 2;
  readonly depth = LAYOUT_H * U + BEZEL * 2;
  readonly height = CASE_H;
  private readonly capMat: MeshPhysicalMaterial;
  private readonly caseMat: MeshPhysicalMaterial;
  private readonly plateMat: MeshStandardMaterial;
  private readonly housingMat = new MeshStandardMaterial({ color: '#3b3b3f', roughness: 0.45, metalness: 0 });
  private readonly atlas;
  themeIndex = 0;

  constructor(renderer: WebGLRenderer) {
    const theme = THEMES[0];
    this.atlas = buildAtlas(KEYS, renderer, theme);

    this.capMat = new MeshPhysicalMaterial({
      map: this.atlas.texture,
      roughness: 0.62,
      metalness: 0,
      sheen: 0.25,
      sheenRoughness: 0.8,
      sheenColor: new Color('#ffffff'),
    });
    this.caseMat = new MeshPhysicalMaterial({
      color: theme.case,
      roughness: 0.38,
      metalness: 0.85,
      clearcoat: 0.15,
      clearcoatRoughness: 0.5,
    });
    this.plateMat = new MeshStandardMaterial({ color: theme.plate, roughness: 0.55, metalness: 0.6 });

    this.buildCase();
    this.buildKeys();
  }

  private buildCase() {
    const w = this.width, d = this.depth;
    // 케이스 벽: 바깥 둥근 사각형에서 안쪽을 뚫어 압출
    const outer = roundedRectShape(w, d, 0.9);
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

    // 스위치 하우징(키캡 아래 틈으로 보이는 부분)
    const housingGeo = new RoundedBoxGeometry(1.4, 0.55, 1.4, 2, 0.08);
    const housings = new InstancedMesh(housingGeo, this.housingMat, KEYS.length);
    const m = new Matrix4();
    const x0 = -(LAYOUT_W * U) / 2, z0 = -(LAYOUT_H * U) / 2;
    KEYS.forEach((def, i) => {
      m.makeTranslation(x0 + (def.x + def.w / 2) * U, PLATE_Y + 0.15 + 0.275, z0 + (def.y + 0.5) * U);
      housings.setMatrixAt(i, m);
    });
    housings.receiveShadow = true;
    this.group.add(housings);
  }

  private buildKeys() {
    const x0 = -(LAYOUT_W * U) / 2, z0 = -(LAYOUT_H * U) / 2;
    for (const def of KEYS) {
      const cell = this.atlas.cells.get(def.code)!;
      const { geo, shape } = buildKeycap(def.w, def.row, cell);
      const mesh = new Mesh(geo, this.capMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const restY = PLATE_Y + 0.15 + CAP_LIFT + shape.hCenter;
      mesh.position.set(x0 + (def.x + def.w / 2) * U, restY, z0 + (def.y + 0.5) * U);
      mesh.userData.code = def.code;
      this.group.add(mesh);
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
      const target = k.down ? TRAVEL : 0;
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
        if (k.offset > TRAVEL) { k.offset = TRAVEL; k.vel = 0; }
      }
      if (!k.down && Math.abs(k.offset) < 1e-4 && Math.abs(k.vel) < 1e-3) { k.offset = 0; k.vel = 0; }
      else moving = true;
      k.mesh.position.y = k.restY - k.offset;
    }
    return moving;
  }
}
