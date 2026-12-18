// 녹음 파일 없이 스위치 소리를 합성한다(모달 합성 + 필터링한 잡음).
// 나중에 CC0 녹음 샘플이 생기면 engine.ts에서 이 버퍼 대신 샘플을 쓰면 된다.

export type SwitchId = 'linear' | 'tactile' | 'clicky';
export type KeyEvent = 'down' | 'up';
export type SizeClass = 'normal' | 'wide' | 'space';

export interface SwitchProfile {
  id: SwitchId;
  name: string;
  desc: string;
}

export const SWITCHES: SwitchProfile[] = [
  { id: 'linear', name: '리니어', desc: '걸림 없이 쭉, 바닥에서 묵직하게 도각' },
  { id: 'tactile', name: '택타일', desc: '중간에 톡 걸리고 토독 하고 끝나는 소리' },
  { id: 'clicky', name: '클릭', desc: '누를 때마다 또렷하게 찰칵' },
];

type Mode = [freq: number, tauMs: number, amp: number];
interface Tick { at: number; fc: number; q: number; tauMs: number; amp: number }
interface Hit { at: number; modes: Mode[]; tick?: Tick }

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}

const BOTTOM: Hit = { at: 0, tick: { at: 0, fc: 2900, q: 1.2, tauMs: 0.7, amp: 0.55 }, modes: [[185, 16, 0.5], [430, 17, 0.45], [1150, 8, 0.32], [2350, 4.5, 0.18], [3700, 2.6, 0.1]] };
const TOP_OUT: Hit = { at: 0, tick: { at: 0, fc: 3900, q: 1.4, tauMs: 0.45, amp: 0.32 }, modes: [[640, 9, 0.28], [1750, 5, 0.2], [3300, 2.8, 0.1]] };
const BUMP: Hit = { at: 0, tick: { at: 0, fc: 1700, q: 0.9, tauMs: 1.3, amp: 0.13 }, modes: [[900, 4, 0.08]] };
const CLICK: Hit = { at: 0, tick: { at: 0, fc: 5200, q: 3, tauMs: 0.35, amp: 0.95 }, modes: [[4300, 4.5, 0.5], [6200, 2.6, 0.35], [2950, 6, 0.25]] };

function scaleHit(h: Hit, at: number, gain: number): Hit {
  return { at, tick: h.tick && { ...h.tick, amp: h.tick.amp * gain }, modes: h.modes.map(([f, t, a]) => [f, t, a * gain] as Mode) };
}

function recipe(sw: SwitchId, ev: KeyEvent): Hit[] {
  if (ev === 'down') {
    if (sw === 'linear') return [BOTTOM];
    if (sw === 'tactile') return [BUMP, scaleHit(BOTTOM, 0.011, 0.95)];
    return [CLICK, scaleHit(BOTTOM, 0.013, 0.6)];
  }
  if (sw === 'clicky') return [scaleHit(CLICK, 0, 0.45), scaleHit(TOP_OUT, 0.007, 0.9)];
  if (sw === 'tactile') return [scaleHit(TOP_OUT, 0, 1.05)];
  return [TOP_OUT];
}

// RBJ 대역통과 필터
function bandpass(x: Float32Array, sr: number, fc: number, q: number) {
  const w = (2 * Math.PI * Math.min(fc, sr * 0.45)) / sr, alpha = Math.sin(w) / (2 * q), cw = Math.cos(w);
  const a0 = 1 + alpha, b0 = alpha / a0, b2 = -alpha / a0, a1 = (-2 * cw) / a0, a2 = (1 - alpha) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = b0 * x[i] + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y;
  }
}

export function synthesize(sr: number, sw: SwitchId, ev: KeyEvent, size: SizeClass, seed: number): Float32Array {
  const r = rng(seed * 9973 + (sw.length * 31) + (ev === 'down' ? 7 : 13));
  const len = Math.floor(sr * 0.16);
  const out = new Float32Array(len);
  const pitch = (size === 'space' ? 0.62 : size === 'wide' ? 0.8 : 1) * (0.95 + r() * 0.1);
  const gain = (ev === 'down' ? 1 : 0.6) * (0.88 + r() * 0.24) * (size === 'space' ? 1.15 : 1);

  const hits = recipe(sw, ev).slice();
  // 스태빌라이저 철심이 덜그럭거리는 소리
  if (size !== 'normal') {
    hits.push({ at: 0.0025 + r() * 0.002, tick: { at: 0, fc: 2400, q: 2, tauMs: 0.6, amp: size === 'space' ? 0.22 : 0.14 }, modes: [[2600, 10, 0.07], [5100, 5, 0.04]] });
  }

  for (const h of hits) {
    const start = Math.floor((h.at + r() * 0.0006) * sr);
    for (const [f0, tauMs, amp] of h.modes) {
      const f = f0 * pitch * (0.97 + r() * 0.06);
      const tau = (tauMs / 1000) * (0.85 + r() * 0.3);
      const ph = r() * Math.PI * 2;
      const a = amp * gain;
      const n = Math.min(len - start, Math.floor(tau * 8 * sr));
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        const att = Math.min(1, t / 0.0004);
        out[start + i] += a * att * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * t + ph);
      }
    }
    if (h.tick) {
      const tk = h.tick;
      const tau = tk.tauMs / 1000;
      const n = Math.min(len - start, Math.floor(tau * 10 * sr) + 64);
      const buf = new Float32Array(n);
      for (let i = 0; i < n; i++) buf[i] = (r() * 2 - 1) * Math.exp(-(i / sr) / tau);
      bandpass(buf, sr, tk.fc * pitch * (0.95 + r() * 0.1), tk.q);
      for (let i = 0; i < n; i++) out[start + i] += buf[i] * tk.amp * gain * 3;
    }
  }
  // 끝부분 페이드아웃, 전체 음량은 여유 있게
  const fade = Math.floor(sr * 0.01);
  for (let i = 0; i < fade; i++) out[len - 1 - i] *= i / fade;
  for (let i = 0; i < len; i++) out[i] *= 0.6;
  return out;
}
