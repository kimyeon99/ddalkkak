import { Camera, CanvasTexture, Scene, SRGBColorSpace, WebGLRenderer } from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/** 후처리: 키캡 사이·케이스 안쪽의 틈새 그림자(GTAO). 저사양에선 끈다. */
export class Post {
  readonly composer: EffectComposer;
  private readonly gtao: GTAOPass;
  ao = true;

  constructor(private readonly renderer: WebGLRenderer, scene: Scene, camera: Camera) {
    this.composer = new EffectComposer(renderer);
    this.composer.renderTarget1.samples = 4;
    this.composer.renderTarget2.samples = 4;
    this.composer.addPass(new RenderPass(scene, camera));
    this.gtao = new GTAOPass(scene, camera, 1, 1);
    this.gtao.updateGtaoMaterial({ radius: 1.2, distanceExponent: 1.6, thickness: 1.5, scale: 1.25, samples: 16 });
    this.gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
    this.gtao.blendIntensity = 1;
    this.composer.addPass(this.gtao);
    this.composer.addPass(new OutputPass());
  }

  setSize(w: number, h: number) {
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  setAO(on: boolean) {
    this.ao = on;
    this.gtao.enabled = on;
  }

  render() {
    this.composer.render();
  }
}

/** CSS 배경과 같은 그라데이션을 3D 배경으로도 깐다(후처리가 투명 배경을 다루지 못해서). */
export function backdrop(stops: [number, string][], dots?: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 640;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(512, 270, 40, 512, 320, 720);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, c.width, c.height);
  if (dots) {
    ctx.fillStyle = dots;
    for (let y = 8; y < c.height; y += 22) for (let x = 8; x < c.width; x += 22) { ctx.beginPath(); ctx.arc(x, y, 1.6, 0, Math.PI * 2); ctx.fill(); }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
