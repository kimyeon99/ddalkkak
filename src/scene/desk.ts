import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';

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
