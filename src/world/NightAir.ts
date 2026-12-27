import { Container, Graphics, Sprite } from 'pixi.js';
import { softLight } from './lighting';

type Drift = {
  actor: Graphics | Sprite;
  region: number;
  x: number;
  y: number;
  scale: number;
  phase: number;
  speed: number;
  wisp: boolean;
};

const horizontal = 1920, vertical = 1240;
const TAU = Math.PI * 2;

// Wrap beyond the largest playable camera. World positions are stable as the
// player moves, and the animation clock is advanced only by combat time.
function wrap(x: number, span: number) {
  return x - span * Math.floor(x / span + 0.5);
}

function jossPaper(i: number): Graphics {
  const p = new Graphics();
  p.poly([-4, -7, 3, -8, 4, 6, -2, 8]).fill(i % 3 ? 0xe7c187 : 0xe4d5b7);
  p.poly([-4, -7, 0, -6, 1, 7, -2, 8]).fill({ color: 0x7f3c1f, alpha: 0.33 });
  p.moveTo(-2, -4).lineTo(1, -5).lineTo(-1, -1).lineTo(2, 2).lineTo(0, 5)
    .moveTo(-2, 1).lineTo(1, -1).stroke({ color: 0xa52b1c, width: 0.9 });
  return p;
}

function petal(i: number): Graphics {
  return new Graphics().moveTo(-5, 3).quadraticCurveTo(-3, -5, 6, -2)
    .quadraticCurveTo(2, 4, -5, 3).fill(i % 3 ? 0xec493a : 0xf6906c);
}

export class NightAir {
  readonly container = new Container();
  private time = 0;
  private readonly particles: Drift[] = [];
  private readonly mist: Sprite[] = [];

  constructor() {
    let state = 4328;
    const rng = () => ((state = Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
    for (let i = 0; i < 9; i++) {
      const fog = softLight(0x91b5bc, 485 + rng() * 430, 82 + rng() * 107, 0);
      fog.rotation = rng() * 0.36 - 0.18;
      this.container.addChild(fog);
      this.mist.push(fog);
    }
    for (let i = 0; i < 138; i++) {
      // The first two districts have scraps of ritual paper and red petals.
      // Small sparks are shared, with most of the cold lights near the tomb.
      const region = i < 32 ? 0 : i < 82 ? 1 : i < 114 ? 2 : -1;
      const wisp = region === 2 || region === -1;
      const actor = wisp ? softLight(region === 2 ? 0x81def9 : 0xffcb81, 8, 7, 1) :
        region === 0 ? jossPaper(i) : petal(i);
      this.container.addChild(actor);
      this.particles.push({
        actor, region, wisp, x: rng() * horizontal, y: rng() * vertical, phase: rng() * TAU,
        speed: 0.65 + rng() * 0.7, scale: (wisp ? 1 / 128 : 1) * (0.44 + rng() * 0.55),
      });
    }
  }

  reset(): void { this.time = 0; }

  update(dt: number, x: number, y: number, blend: number[]): void {
    this.time += dt;
    const t = this.time;
    const density = 0.1 * blend[0] + 0.05 * blend[1] + 0.13 * blend[2];
    for (const [i, fog] of this.mist.entries()) {
      const phase = i * 5.41 + t * 0.14;
      const dx = wrap(372 * i + t * (14 + i) - x, 2960);
      const dy = wrap(i * 528 + Math.sin(phase) * 48 - y, 1536);
      fog.position.set(x + dx, y + dy);
      fog.alpha = density * (0.68 + Math.sin(phase) * 0.26);
    }

    for (const p of this.particles) {
      const alpha = p.region < 0 ? 1 : blend[p.region];
      const actor = p.actor;
      if (!alpha) { actor.visible = false; continue; }
      const age = t * p.speed;
      const phase = age + p.phase;
      const drift = Math.sin(phase * 1.7);
      const dx = wrap(p.x - x + age * (p.wisp ? 15 : 31) + Math.sin(phase) * 18, horizontal);
      const dy = wrap(p.y - y + age * (p.wisp ? -9 : 11) + drift * 9, vertical);
      const distance = Math.sqrt(dx * dx + dy * dy);
      const visible = actor.visible = Math.abs(dx) < 815 && Math.abs(dy) < 515 && distance > 90;
      if (!visible) continue;
      actor.position.set(x + dx, y + dy);
      const fade = alpha * Math.min(1, (distance - 90) / 150);
      if (p.wisp) {
        actor.scale.set(p.scale * 7, p.scale * (7 + drift * 2));
        actor.alpha = fade * (0.46 + Math.sin(phase * 2.4) * 0.32);
      } else {
        actor.rotation = phase + drift * 0.6;
        actor.scale.set(p.scale * (0.63 + drift * 0.37), p.scale);
        actor.alpha = fade * (0.51 + Math.sin(phase * 0.67) * 0.15);
      }
    }
  }
}
