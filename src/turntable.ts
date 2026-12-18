import { Object3D } from 'three';

/** 드래그로 물체만 돌린다(가로 드래그 = 세로축 회전, 세로 드래그 = 가로축 회전). 카메라는 움직이지 않는다. */
export class Turntable {
  yaw = 0;
  pitch = 0;
  private vYaw = 0;
  private vPitch = 0;
  private dragging = false;
  private lastX = 0;
  private lastY = 0;
  private lastT = 0;
  enabled = true;
  private returning = false;

  constructor(public target: Object3D, private readonly maxPitch = 1.1) {}

  start(x: number, y: number) {
    if (!this.enabled) return;
    this.dragging = true;
    this.returning = false;
    this.lastX = x; this.lastY = y; this.lastT = performance.now();
    this.vYaw = this.vPitch = 0;
  }

  move(x: number, y: number, viewH: number) {
    if (!this.dragging) return;
    const k = 3.2 / viewH;
    const dx = (x - this.lastX) * k, dy = (y - this.lastY) * k;
    const now = performance.now(), dt = Math.max(1, now - this.lastT) / 1000;
    this.yaw += dx;
    this.pitch = Math.max(-this.maxPitch, Math.min(this.maxPitch, this.pitch + dy));
    this.vYaw = dx / dt; this.vPitch = dy / dt;
    this.lastX = x; this.lastY = y; this.lastT = now;
  }

  end() {
    this.dragging = false;
    // 멈췄다가 놓았으면 관성 없음
    if (performance.now() - this.lastT > 80) this.vYaw = this.vPitch = 0;
  }

  /** 정면 자세로 부드럽게 돌아간다. */
  reset() {
    this.returning = true;
    this.dragging = false;
    this.vYaw = this.vPitch = 0;
    // 가장 가까운 정면으로
    this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
  }

  /** 애니메이션 없이 바로 정면 자세로 고정한다. */
  snap() {
    this.yaw = this.pitch = 0;
    this.vYaw = this.vPitch = 0;
    this.dragging = false;
    this.returning = false;
    this.target.rotation.set(0, 0, 0);
  }

  get isTilted() {
    return Math.abs(this.pitch) + Math.abs(Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw))) * 0.5;
  }

  /** 움직였으면 true */
  update(dt: number): boolean {
    let moving = this.dragging;
    if (this.returning) {
      const f = 1 - Math.exp(-dt * 7);
      this.yaw += (0 - this.yaw) * f;
      this.pitch += (0 - this.pitch) * f;
      if (Math.abs(this.yaw) < 1e-3 && Math.abs(this.pitch) < 1e-3) { this.yaw = this.pitch = 0; this.returning = false; }
      moving = true;
    } else if (!this.dragging && (Math.abs(this.vYaw) > 1e-3 || Math.abs(this.vPitch) > 1e-3)) {
      // 손을 놓은 뒤 관성
      this.yaw += this.vYaw * dt;
      this.pitch = Math.max(-this.maxPitch, Math.min(this.maxPitch, this.pitch + this.vPitch * dt));
      const decay = Math.exp(-dt * 5);
      this.vYaw *= decay; this.vPitch *= decay;
      moving = true;
    }
    this.target.rotation.set(this.pitch, this.yaw, 0, 'XYZ');
    return moving;
  }
}
