import {
  CatmullRomCurve3, Color, CylinderGeometry, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, TubeGeometry,
  Vector3, BoxGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { SwitchId } from '../audio/synth';

// 기계식 스위치 한 개(단위 cm, 실제 크기). 장면에서는 크게 키워서 보여준다.
export const STEM_COLORS: Record<SwitchId, string> = {
  linear: '#D5313F',
  tactile: '#8A5A32',
  clicky: '#2F6BD8',
};

const TRAVEL = 0.4;
const BOTTOM_H = 0.5;
const TOP_H = 0.62;
const SPRING_BOTTOM = 0.12;
const SPRING_TOP = 0.58; // 스템 바닥(누르지 않았을 때)

function taperTop(geo: RoundedBoxGeometry, scale: number) {
  const p = geo.attributes.position;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < p.count; i++) { minY = Math.min(minY, p.getY(i)); maxY = Math.max(maxY, p.getY(i)); }
  for (let i = 0; i < p.count; i++) {
    const t = (p.getY(i) - minY) / (maxY - minY);
    const s = 1 + (scale - 1) * t;
    p.setX(i, p.getX(i) * s);
    p.setZ(i, p.getZ(i) * s);
  }
  geo.computeVertexNormals();
}

function springGeometry() {
  const pts: Vector3[] = [];
  const turns = 9, r = 0.27, steps = turns * 24;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = t * turns * Math.PI * 2;
    pts.push(new Vector3(Math.cos(a) * r, t, Math.sin(a) * r));
  }
  return new TubeGeometry(new CatmullRomCurve3(pts), steps, 0.022, 6, false);
}

export class SwitchModel {
  readonly group = new Group();
  private readonly stem = new Group();
  private readonly spring: Mesh;
  private readonly stemMat = new MeshPhysicalMaterial({ color: STEM_COLORS.linear, roughness: 0.32, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  private offset = 0;
  private vel = 0;
  private down = false;
  readonly height = BOTTOM_H + TOP_H + 0.4;

  constructor() {
    const dark = new MeshStandardMaterial({ color: '#1d1d20', roughness: 0.55 });
    const metal = new MeshStandardMaterial({ color: '#d8b46a', metalness: 1, roughness: 0.28 });
    const springMat = new MeshStandardMaterial({ color: '#d9dadf', metalness: 1, roughness: 0.22 });

    // 아래 하우징과 다리
    const bottom = new Mesh(new RoundedBoxGeometry(1.56, BOTTOM_H, 1.56, 3, 0.06), dark);
    bottom.position.y = BOTTOM_H / 2;
    this.group.add(bottom);
    const pole = new Mesh(new CylinderGeometry(0.2, 0.18, 0.33, 24), dark);
    pole.position.y = -0.16;
    this.group.add(pole);
    for (const [x, z] of [[-0.38, -0.25], [0.25, -0.51]]) {
      const pin = new Mesh(new CylinderGeometry(0.07, 0.06, 0.33, 12), metal);
      pin.position.set(x, -0.16, z);
      this.group.add(pin);
    }
    for (const x of [-0.5, 0.5]) {
      const peg = new Mesh(new CylinderGeometry(0.09, 0.08, 0.3, 12), dark);
      peg.position.set(x, -0.15, 0);
      this.group.add(peg);
    }

    // 스프링
    this.spring = new Mesh(springGeometry(), springMat);
    this.spring.position.y = SPRING_BOTTOM;
    this.spring.scale.y = SPRING_TOP - SPRING_BOTTOM;
    this.group.add(this.spring);

    // 스템: 몸통 + 위로 튀어나온 십자
    // 몸통은 위 하우징 안에, 십자는 하우징 위로 0.36cm 튀어나온다
    const bodyTop = BOTTOM_H + TOP_H - 0.08;
    const body = new Mesh(new RoundedBoxGeometry(0.62, bodyTop - SPRING_TOP, 0.78, 2, 0.04), this.stemMat);
    body.position.y = (SPRING_TOP + bodyTop) / 2;
    const crossH = BOTTOM_H + TOP_H + 0.36 - bodyTop;
    const crossA = new Mesh(new BoxGeometry(0.41, crossH, 0.13), this.stemMat);
    const crossB = new Mesh(new BoxGeometry(0.13, crossH, 0.41), this.stemMat);
    crossA.position.y = crossB.position.y = bodyTop + crossH / 2;
    this.stem.add(body, crossA, crossB);
    this.group.add(this.stem);

    // 위 하우징(반투명 스모키)
    const topGeo = new RoundedBoxGeometry(1.46, TOP_H, 1.46, 3, 0.08);
    taperTop(topGeo, 0.86);
    const top = new Mesh(topGeo, new MeshPhysicalMaterial({
      color: new Color('#c9ced6'), roughness: 0.12, transparent: true, opacity: 0.42, depthWrite: false, clearcoat: 1,
    }));
    top.position.y = BOTTOM_H + TOP_H / 2;
    top.renderOrder = 2;
    this.group.add(top);

    this.group.traverse((o) => { (o as Mesh).castShadow = true; });
  }

  get pickables(): Object3D[] {
    return [this.group];
  }

  setType(id: SwitchId) {
    this.stemMat.color.set(STEM_COLORS[id]);
  }

  press() { this.down = true; }
  release() { this.down = false; }

  update(dt: number): boolean {
    const target = this.down ? TRAVEL : 0;
    if (!this.down && this.offset === 0 && this.vel === 0) return false;
    const stiff = this.down ? 2600 : 1400;
    const damp = this.down ? 2 * Math.sqrt(stiff) : 2 * Math.sqrt(stiff) * 0.55;
    const step = Math.min(dt, 1 / 30) / 4;
    for (let i = 0; i < 4; i++) {
      this.vel += (stiff * (target - this.offset) - damp * this.vel) * step;
      this.offset += this.vel * step;
      if (this.offset > TRAVEL) { this.offset = TRAVEL; this.vel = 0; }
    }
    const done = !this.down && Math.abs(this.offset) < 1e-4 && Math.abs(this.vel) < 1e-3;
    if (done) { this.offset = 0; this.vel = 0; }
    this.stem.position.y = -this.offset;
    this.spring.scale.y = SPRING_TOP - SPRING_BOTTOM - this.offset;
    return !done;
  }
}
