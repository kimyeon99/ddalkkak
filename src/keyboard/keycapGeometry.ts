import { BufferGeometry, Float32BufferAttribute } from 'three';

// 단위: cm. 키캡을 둥근 사각형 단면을 위로 쌓아 만든다(체리 프로파일 근사).
export const U = 1.905;
const GAP = 0.09; // 키캡 사이 틈의 절반

/** 키캡 프로파일. 줄마다 높이(cm)와 윗면 기울기(도, 양수면 뒤쪽이 높다). */
export interface Profile {
  topInset: number; // 윗면이 아랫면보다 안쪽으로 들어간 정도
  dish: number; // 윗면 오목한 깊이
  rows: { h: number; tilt: number }[];
}

export const CHERRY: Profile = {
  topInset: 0.24,
  dish: 0.055,
  rows: [
    { h: 1.0, tilt: 7 },
    { h: 1.0, tilt: 7 },
    { h: 0.86, tilt: 3 },
    { h: 0.8, tilt: -1 },
    { h: 0.84, tilt: -6 },
    { h: 0.84, tilt: -6 },
  ],
};

// SA 프로파일 근사: 높고 둥근 키캡. tools/blender/build_keyboard.py 와 같은 값.
export const SA: Profile = {
  topInset: 0.27,
  dish: 0.075,
  rows: [
    { h: 1.3, tilt: 9 },
    { h: 1.3, tilt: 9 },
    { h: 1.15, tilt: 4 },
    { h: 1.1, tilt: 0 },
    { h: 1.15, tilt: -6 },
    { h: 1.15, tilt: -6 },
  ],
};

// 노트북 키보드처럼 낮고 평평한 키캡
export const LOW: Profile = {
  topInset: 0.07,
  dish: 0.012,
  rows: Array.from({ length: 6 }, () => ({ h: 0.42, tilt: 0 })),
};

/** 윗면 가로/세로 비율. 아틀라스 셀이 같은 비율이어야 글자가 늘어나지 않는다. */
export function topAspect(widthU: number, profile: Profile = CHERRY) {
  return (widthU * U - GAP * 2 - profile.topInset * 2) / (U - GAP * 2 - profile.topInset * 2 - 0.06);
}

export interface CapShape {
  wTop: number;
  dTop: number;
  hCenter: number; // 윗면 가운데(오목한 바닥) 높이
  tilt: number; // 라디안
}

function roundedRect(w: number, d: number, r: number, seg: number): [number, number][] {
  const pts: [number, number][] = [];
  const hx = w / 2 - r, hz = d / 2 - r;
  const corners: [number, number, number][] = [[hx, hz, 0], [-hx, hz, Math.PI / 2], [-hx, -hz, Math.PI], [hx, -hz, Math.PI * 1.5]];
  for (const [cx, cz, a0] of corners) {
    for (let i = 0; i <= seg; i++) {
      const a = a0 + (i / seg) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
  }
  return pts;
}

/**
 * uv: 윗면을 아틀라스의 셀(u0,v0)-(u1,v1)에 투영한다. 옆면은 셀 안쪽 모서리 한 점(배경색)을 쓴다.
 */
export function buildKeycap(widthU: number, row: number, cell: [number, number, number, number], profile: Profile = CHERRY, seg = 5): { geo: BufferGeometry; shape: CapShape } {
  const TOP_INSET = profile.topInset, DISH = profile.dish;
  const sculpt = profile.rows[row] ?? profile.rows[3];
  const wBot = widthU * U - GAP * 2, dBot = U - GAP * 2;
  const wTop = wBot - TOP_INSET * 2, dTop = dBot - TOP_INSET * 2 - 0.06;
  const H = sculpt.h;
  const tilt = (sculpt.tilt * Math.PI) / 180;
  const tanT = Math.tan(tilt);
  const zShift = -0.06; // 윗면이 살짝 뒤로 치우침

  const base = roundedRect(1, 1, 0.1, seg); // 단위 사각형, 실제 크기로 스케일
  const n = base.length;

  const [u0, v0, u1, v1] = cell;
  const sideUV: [number, number] = [u0 + (u1 - u0) * 0.02, v0 + (v1 - v0) * 0.04];

  // 각 링: 폭, 깊이, 모서리 반경, y 오프셋(윗면 높이 기준), 윗면 여부
  type Ring = { w: number; d: number; r: number; y: number; top: boolean; zOff: number };
  const rings: Ring[] = [];
  const SIDE = 6;
  const bevel = 0.07;
  for (let i = 0; i <= SIDE; i++) {
    const t = i / SIDE;
    const e = t; // 옆면은 직선 테이퍼
    rings.push({
      w: wBot + (wTop + bevel * 2 - wBot) * e,
      d: dBot + (dTop + bevel * 2 - dBot) * e,
      r: 0.12 + 0.06 * e,
      y: -H + (H - bevel) * t,
      top: false,
      zOff: zShift * e,
    });
  }
  // 윗면 가장자리 둥근 모서리
  const BEV = 4;
  for (let i = 1; i <= BEV; i++) {
    const a = (i / BEV) * (Math.PI / 2);
    rings.push({
      w: wTop + bevel * 2 * Math.cos(a),
      d: dTop + bevel * 2 * Math.cos(a),
      r: 0.18 - 0.04 * (1 - Math.cos(a)),
      y: -bevel * (1 - Math.sin(a)),
      top: true,
      zOff: zShift,
    });
  }
  // 윗면 안쪽으로 줄어드는 동심 링
  const CAP = 7;
  for (let i = 1; i <= CAP; i++) {
    const s = 1 - i / CAP;
    rings.push({ w: wTop * s, d: dTop * s, r: 0.14 * s, y: 0, top: true, zOff: zShift });
  }

  const pos: number[] = [], uv: number[] = [];
  const outerW = wTop, outerD = dTop;
  for (const ring of rings) {
    const sx = ring.w, sz = ring.d;
    const local = roundedRect(Math.max(sx, 1e-4), Math.max(sz, 1e-4), Math.min(ring.r, sx / 2, sz / 2) || 1e-5, seg);
    for (let j = 0; j < n; j++) {
      const [x, zz] = local[j] ?? base[j];
      const z = zz + ring.zOff;
      let y = ring.y;
      if (ring.top) {
        const xn = Math.min(1, Math.abs(x) / (wTop / 2 + bevel));
        const zn = Math.min(1, Math.abs(z - zShift) / (dTop / 2 + bevel));
        y -= DISH * Math.min(1, widthU > 2 ? 1.2 / widthU + 0.3 : 1) * (1 - xn * xn) * (1 - Math.pow(zn, 6));
        y -= tanT * (z - zShift);
        pos.push(x, y, z);
        uv.push(u0 + (u1 - u0) * Math.min(1, Math.max(0, x / outerW + 0.5)), v1 - (v1 - v0) * Math.min(1, Math.max(0, (z - zShift) / outerD + 0.5)));
      } else {
        // 옆면은 윗면 기울기를 따라 위쪽만 기운다
        const t = (ring.y + H) / (H - bevel);
        y -= tanT * (z - zShift) * t;
        pos.push(x, y, z);
        uv.push(sideUV[0], sideUV[1]);
      }
    }
  }
  // 가운데 점
  pos.push(0, -DISH * Math.min(1, widthU > 2 ? 1.2 / widthU + 0.3 : 1), zShift);
  uv.push((u0 + u1) / 2, (v0 + v1) / 2);
  const centerIdx = rings.length * n;

  const idx: number[] = [];
  for (let r = 0; r < rings.length - 1; r++) {
    for (let j = 0; j < n; j++) {
      const a = r * n + j, b = r * n + ((j + 1) % n), c = (r + 1) * n + j, d = (r + 1) * n + ((j + 1) % n);
      idx.push(a, d, b, a, c, d);
    }
  }
  const last = (rings.length - 1) * n;
  for (let j = 0; j < n; j++) idx.push(last + j, centerIdx, last + ((j + 1) % n));

  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { geo, shape: { wTop, dTop, hCenter: H, tilt } };
}
