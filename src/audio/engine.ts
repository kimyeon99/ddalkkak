import { synthesize, type KeyEvent, type SizeClass, type SwitchId } from './synth';

const VARIANTS = 6;

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private send!: GainNode;
  private bank = new Map<string, AudioBuffer[]>();
  private last = new Map<string, number>();
  switchId: SwitchId = 'linear';
  muted = false;
  volume = 0.9;

  /** 사용자 입력(키, 터치) 안에서 불러야 브라우저가 소리를 허용한다. */
  unlock() {
    if (!this.ctx) {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 4;
      comp.attack.value = 0.002;
      comp.release.value = 0.08;
      this.master = ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(comp).connect(ctx.destination);
      // 책상 위 작은 방 울림
      const verb = ctx.createConvolver();
      verb.buffer = this.impulse(ctx, 0.22);
      this.send = ctx.createGain();
      this.send.gain.value = 0.12;
      this.send.connect(verb).connect(comp);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  private impulse(ctx: AudioContext, seconds: number) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return buf;
  }

  private buffers(sw: SwitchId, ev: KeyEvent, size: SizeClass): AudioBuffer[] {
    const id = `${sw}:${ev}:${size}`;
    let list = this.bank.get(id);
    if (!list && this.ctx) {
      list = [];
      for (let i = 0; i < VARIANTS; i++) {
        const data = synthesize(this.ctx.sampleRate, sw, ev, size, i + 1);
        const b = this.ctx.createBuffer(1, data.length, this.ctx.sampleRate);
        b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
        list.push(b);
      }
      this.bank.set(id, list);
    }
    return list ?? [];
  }

  /** 첫 재생이 끊기지 않게 현재 스위치의 버퍼를 미리 만든다. */
  warm(sw = this.switchId) {
    if (!this.ctx) return;
    for (const ev of ['down', 'up'] as const) for (const s of ['normal', 'wide', 'space'] as const) this.buffers(sw, ev, s);
  }

  play(ev: KeyEvent, size: SizeClass, pan: number) {
    if (this.muted || !this.ctx) return;
    const list = this.buffers(this.switchId, ev, size);
    if (!list.length) return;
    const id = `${ev}:${size}`;
    let i = Math.floor(Math.random() * list.length);
    if (i === this.last.get(id)) i = (i + 1) % list.length;
    this.last.set(id, i);

    const src = this.ctx.createBufferSource();
    src.buffer = list[i];
    src.playbackRate.value = 0.98 + Math.random() * 0.04;
    const p = this.ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(p);
    p.connect(this.master);
    p.connect(this.send);
    src.start();
  }

  setVolume(v: number) {
    this.volume = v;
    if (this.ctx) this.master.gain.value = v;
  }
}
