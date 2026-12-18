// 기기 성능에 맞춰 화질 단계를 고르고, 실제로 느리면 한 단계씩 내린다.
export type Tier = 'high' | 'medium' | 'low';

export interface QualitySettings {
  tier: Tier;
  maxDpr: number;
  shadows: boolean;
  shadowMapSize: number;
  envSize: number;
  woodSize: number;
  ao: boolean; // 틈새 그림자 후처리
}

const PRESETS: Record<Tier, Omit<QualitySettings, 'tier'>> = {
  high: { maxDpr: 2, shadows: true, shadowMapSize: 2048, envSize: 512, woodSize: 1024, ao: true },
  medium: { maxDpr: 1.5, shadows: true, shadowMapSize: 1024, envSize: 256, woodSize: 1024, ao: true },
  low: { maxDpr: 1, shadows: false, shadowMapSize: 512, envSize: 256, woodSize: 512, ao: false },
};

export function settingsFor(tier: Tier): QualitySettings {
  return { tier, ...PRESETS[tier] };
}

export function initialTier(): Tier {
  const q = new URLSearchParams(location.search).get('q');
  if (q === 'high' || q === 'medium' || q === 'low') return q;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  if (coarse && (cores <= 4 || mem <= 3)) return 'low';
  if (coarse) return 'medium';
  return 'high';
}

export const lower = (t: Tier): Tier | null => (t === 'high' ? 'medium' : t === 'medium' ? 'low' : null);

/** 연속으로 그린 프레임의 평균 시간을 재서 너무 느리면 콜백을 부른다. */
export class FrameMonitor {
  private samples: number[] = [];
  private lastT = 0;
  private cooldown = 0;

  constructor(private readonly onSlow: () => void, private readonly budgetMs = 24) {}

  frame(now: number, rendering: boolean) {
    if (!rendering) { this.lastT = 0; return; }
    if (this.lastT) {
      const dt = now - this.lastT;
      if (dt < 250) this.samples.push(dt); // 탭 전환 등 큰 공백은 버린다
    }
    this.lastT = now;
    if (this.cooldown > 0) { this.cooldown--; this.samples.length = 0; return; }
    if (this.samples.length >= 90) {
      const sorted = [...this.samples].sort((a, b) => a - b);
      const median = sorted[Math.floor(sorted.length / 2)];
      this.samples.length = 0;
      if (median > this.budgetMs) { this.cooldown = 60; this.onSlow(); }
    }
  }
}
