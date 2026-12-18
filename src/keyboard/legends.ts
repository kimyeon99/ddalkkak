import { CanvasTexture, SRGBColorSpace, WebGLRenderer } from 'three';
import type { KeyDef, KeyKind } from './layout';
import { CHERRY, topAspect, type Profile } from './keycapGeometry';

export interface Theme {
  name: string;
  caps: Record<KeyKind, { bg: string; fg: string }>;
  case: string;
  plate: string;
}

export const THEMES: Theme[] = [
  {
    name: '크림',
    caps: {
      alpha: { bg: '#EDE6D6', fg: '#2E2B27' },
      mod: { bg: '#A8A296', fg: '#F4EFE4' },
      accent: { bg: '#E2683F', fg: '#FFF4EA' },
    },
    case: '#D9D4CB',
    plate: '#2A2A2C',
  },
  {
    name: '먹',
    caps: {
      alpha: { bg: '#2E2F33', fg: '#E9E6DF' },
      mod: { bg: '#1D1E21', fg: '#C9C4BA' },
      accent: { bg: '#C9A66B', fg: '#1D1E21' },
    },
    case: '#3A3B3F',
    plate: '#141416',
  },
];

const PX_PER_U = 160;
const ATLAS = 2048;

export interface Atlas {
  texture: CanvasTexture;
  cells: Map<string, [number, number, number, number]>; // code → u0,v0,u1,v1
  redraw(theme: Theme): void;
}

export function buildAtlas(keys: KeyDef[], renderer: WebGLRenderer, theme: Theme, profile: Profile = CHERRY): Atlas {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS;
  canvas.height = ATLAS;
  const ctx = canvas.getContext('2d')!;

  // 줄 단위 패킹
  const cells = new Map<string, [number, number, number, number]>();
  const rects = new Map<string, [number, number, number, number]>();
  let x = 0, y = 0;
  for (const k of keys) {
    const w = Math.round(topAspect(k.w, profile) * PX_PER_U);
    if (x + w + 8 > ATLAS) { x = 8; y += PX_PER_U + 8; }
    if (x === 0) { x = 8; y = 8; }
    rects.set(k.code, [x, y, w, PX_PER_U]);
    cells.set(k.code, [x / ATLAS, 1 - (y + PX_PER_U) / ATLAS, (x + w) / ATLAS, 1 - y / ATLAS]);
    x += w + 8;
  }

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  texture.flipY = true;

  const font = '"Pretendard Variable", Pretendard, "Apple SD Gothic Neo", "Noto Sans KR", system-ui, sans-serif';

  function redraw(t: Theme) {
    for (const k of keys) {
      const [rx, ry, rw, rh] = rects.get(k.code)!;
      const c = t.caps[k.kind];
      ctx.fillStyle = c.bg;
      ctx.fillRect(rx - 4, ry - 4, rw + 8, rh + 8);
      // 미세한 질감(PBT 느낌)
      const img = ctx.getImageData(rx, ry, rw, rh);
      for (let i = 0; i < img.data.length; i += 4) {
        const n = (Math.random() - 0.5) * 6;
        img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
      }
      ctx.putImageData(img, rx, ry);

      ctx.fillStyle = c.fg;
      ctx.textBaseline = 'middle';
      const pad = rh * 0.2;
      if (k.label.length === 1 && k.kind === 'alpha') {
        // 영문 왼쪽 위, 한글 또는 Shift 기호 오른쪽 아래
        ctx.font = `600 ${rh * 0.3}px ${font}`;
        ctx.textAlign = 'left';
        if (k.sub && /[!-~]/.test(k.sub)) {
          ctx.fillText(k.sub, rx + pad, ry + pad + rh * 0.06);
          ctx.fillText(k.label, rx + pad, ry + rh * 0.62);
        } else {
          ctx.fillText(k.label, rx + pad, ry + pad + rh * 0.06);
          if (k.sub) {
            ctx.globalAlpha = 0.85;
            ctx.font = `500 ${rh * 0.26}px ${font}`;
            ctx.textAlign = 'right';
            ctx.fillText(k.sub, rx + rw - pad, ry + rh * 0.66);
            ctx.globalAlpha = 1;
          }
        }
      } else if (k.label) {
        const size = k.label.length <= 2 ? 0.28 : 0.2;
        ctx.font = `600 ${rh * size}px ${font}`;
        ctx.textAlign = k.w >= 1.5 ? 'left' : 'center';
        ctx.fillText(k.label, k.w >= 1.5 ? rx + pad : rx + rw / 2, k.w >= 1.5 ? ry + rh * 0.62 : ry + rh * 0.45);
      }
    }
    texture.needsUpdate = true;
  }
  redraw(theme);
  return { texture, cells, redraw };
}
