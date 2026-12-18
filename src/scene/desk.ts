import {
  CanvasTexture, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace, WebGLRenderer,
} from 'three';

// 간단한 값 노이즈
function makeNoise(seed = 7) {
  const p = new Uint8Array(512);
  let s = seed;
  for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { s = (s * 16807) % 2147483647; const j = s % (i + 1); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 256; i++) p[i + 256] = p[i];
  const fade = (t: number) => t * t * (3 - 2 * t);
  // px, py: 반복 주기(격자 칸 수). 텍스처를 이어 붙여도 경계가 안 보이게 한다.
  return (x: number, y: number, px: number, py: number) => {
    const fx0 = Math.floor(x), fy0 = Math.floor(y);
    const x0 = ((fx0 % px) + px) % px, y0 = ((fy0 % py) + py) % py, x1 = (x0 + 1) % px, y1 = (y0 + 1) % py;
    const xf = x - fx0, yf = y - fy0;
    const a = p[p[x0] + y0] / 255, b = p[p[x1] + y0] / 255, c = p[p[x0] + y1] / 255, d = p[p[x1] + y1] / 255;
    const u = fade(xf), v = fade(yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}

function woodCanvas(size: number) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const n = makeNoise();
  const base = [214, 186, 150], dark = [176, 140, 102];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fx = x / size, fy = y / size;
      // 결은 가로 방향. 저주파 노이즈로 휘게 만든다.
      const warp = n(fx * 3, fy * 6, 3, 6) * 3 + n(fx * 9, fy * 18, 9, 18) * 0.6 + n(fx * 2, fy * 3, 2, 3) * 4;
      const ring = Math.sin((fy * 22 + warp) * Math.PI);
      let t = Math.pow(Math.abs(ring), 10) * 0.2;
      t += n(fx * 160, fy * 3, 160, 3) * 0.22; // 가는 섬유
      t += (n(fx * 4, fy * 2, 4, 2) - 0.5) * 0.35;
      t = Math.min(1, Math.max(0, t));
      const i = (y * size + x) * 4;
      for (let k = 0; k < 3; k++) img.data[i + k] = base[k] + (dark[k] - base[k]) * t;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function shadowBlob(size: number) {
  // 가장자리로 갈수록 부드럽게 옅어지는 둥근 사각형 그림자
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const inner = 0.3, feather = 0.2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = Math.max(0, Math.abs(x / size - 0.5) - inner) / feather;
      const dy = Math.max(0, Math.abs(y / size - 0.5) - inner) / feather;
      const d = Math.min(1, Math.hypot(dx, dy));
      const v = Math.pow(1 - d, 2.2) * 255;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export function buildDesk(renderer: WebGLRenderer, texSize: number) {
  const tex = new CanvasTexture(woodCanvas(texSize));
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const rough = new CanvasTexture(tex.image as HTMLCanvasElement);
  rough.wrapS = rough.wrapT = RepeatWrapping;
  rough.repeat.copy(tex.repeat);

  const desk = new Mesh(
    new PlaneGeometry(240, 240),
    new MeshStandardMaterial({ map: tex, roughness: 0.55, roughnessMap: rough, metalness: 0, envMapIntensity: 0.6 }),
  );
  desk.rotation.x = -Math.PI / 2;
  desk.receiveShadow = true;
  return desk;
}

/** 그림자맵을 끈 저사양에서도 바닥에 닿는 느낌을 주는 부드러운 그림자 */
export function buildContactShadow(w: number, d: number) {
  const tex = new CanvasTexture(shadowBlob(256));
  const mesh = new Mesh(
    new PlaneGeometry(w * 1.25, d * 1.45),
    new MeshBasicMaterial({ color: '#000', alphaMap: tex, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.02;
  mesh.renderOrder = 1;
  return mesh;
}
