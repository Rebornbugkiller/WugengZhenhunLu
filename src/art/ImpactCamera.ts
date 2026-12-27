/**
 * A kick starts along the force vector, returns past center, then settles.
 * Camera offsets live only in presentation time, never in world coordinates.
 */
export class ImpactCamera {
  private duration = 0;
  private age = 0;
  private amplitude = 0;
  private dx = 0;
  private dy = 0;

  reset() {
    this.duration = this.age = this.amplitude = 0;
  }

  kick(force: number, duration: number, dx = 0.48, dy = -1) {
    if (force <= 0 || duration <= 0) return;
    if (this.age < this.duration && force < this.amplitude * (1 - this.age / this.duration) ** 2) return;
    const length = Math.hypot(dx, dy);
    this.dx = length > 0 ? dx / length : 0;
    this.dy = length > 0 ? dy / length : -1;
    this.amplitude = Math.min(7, force);
    this.duration = duration;
    this.age = 0;
  }

  update(dt: number) {
    if (this.age >= this.duration) return { shakeOffsetX: 0, shakeOffsetY: 0 };
    const t = this.age / this.duration;
    const power = this.amplitude * (1 - t) ** 2;
    const phase = t * Math.PI * 3.1;
    const along = power * Math.cos(phase),
      across = power * 0.21 * Math.sin(phase);
    this.age += dt;
    return { shakeOffsetX: this.dx * along - this.dy * across, shakeOffsetY: this.dy * along + this.dx * across };
  }
}
