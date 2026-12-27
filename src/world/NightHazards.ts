import { Container, Graphics, Sprite } from 'pixi.js';
import type { PixelBaker } from '../art/PixelBaker';
import type { EnemyInstance } from '../combat/EnemyManager';
import type { EnemyId } from '../config/enemies';

export type PlayerHit = (damage: number, sourceX: number, sourceY: number, cause: string) => void;
type Summon = (id: EnemyId, x: number, y: number) => void;
type Point = { x: number; y: number };
interface Base extends Point {
  timer: number;
  warning: number;
  duration: number;
  damage: number;
  source?: EnemyInstance;
  sourceId?: number;
}
interface Ambush extends Base {
  kind: 'ambush';
  spawn: Summon;
  enemyId: EnemyId;
  marks: Point[];
  summoned: boolean;
}
interface Leap extends Base {
  kind: 'leap';
  start: Point;
  source: EnemyInstance;
  radius: number;
}
interface Line extends Base {
  kind: 'ribbon' | 'charge' | 'fissure';
  dx: number;
  dy: number;
  width: number;
  halfLength: number;
  bodies: Sprite[];
  fired: boolean;
  // For a closing fissure this is the total distance swept perpendicular to the line.
  sweep: number;
}
type Threat = Ambush | Leap | Line;
const TAU = Math.PI * 2;
const HOT = 0xff5734;
const AMBER = 0xffcb83;

// The draw and damage paths consume the same world coordinates, including
// moving hooves, the closing flame walls and the footprint of a landing.
export class NightHazards {
  readonly container = new Container();
  private readonly ink = new Graphics();
  private readonly active: Threat[] = [];
  private signal = false;

  constructor(private readonly baker: PixelBaker) {
    this.container.addChild(this.ink);
  }

  clear(): void {
    this.ink.clear();
    for (const a of this.active) this.release(a);
    this.active.length = 0;
    this.signal = false;
  }

  private release(a: Threat): void {
    if ('bodies' in a) {
      for (const body of a.bodies) body.destroy();
    }
    if (a.kind === 'leap' && a.source.spawnId === a.sourceId) {
      a.source.airborne = false;
      a.source.animLift = 0;
    }
  }

  ambush(
    id: EnemyId,
    x: number,
    y: number,
    count: number,
    radius: number,
    spawn: Summon,
    owner?: EnemyInstance,
  ): void {
    const gap = Math.random() * TAU;
    const marks = Array.from({ length: count }, (_, i) => {
      const a = gap + 0.43 + ((TAU - 0.86) * i) / (count - 1);
      return { x: x + radius * Math.cos(a), y: y + radius * Math.sin(a) };
    });
    this.schedule({
      kind: 'ambush',
      enemyId: id,
      marks,
      timer: 0,
      warning: 1.15,
      duration: 0.4,
      damage: 0,
      x,
      y,
      source: owner,
      spawn,
      summoned: false,
    });
  }

  leap(source: EnemyInstance, x: number, y: number): void {
    const warning = 1.48;
    source.airborne = true;
    this.schedule({
      kind: 'leap',
      x,
      y,
      timer: 0,
      warning,
      duration: 0.46,
      damage: source.def.damage,
      radius: 114,
      source,
      start: { x: source.x, y: source.y },
    });
  }

  lanes(kind: Line['kind'], x: number, y: number, angle: number, damage: number, owner?: EnemyInstance): void {
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    const flame = kind === 'fissure',
      charge = kind === 'charge';
    const lanes = flame ? [-1, 1] : [-1, 0, 1];
    for (const lane of lanes) {
      const side = lane * (flame ? 257 : charge ? 145 : 164);
      const bodies: Sprite[] = [];
      if (!flame) {
        const ranks = charge ? 2 : 1;
        for (let i = 0; i < ranks; i++) {
          const body = new Sprite(this.baker.getTexture(charge ? 'enemy_headless_soldier' : 'scenery_palanquin'));
          body.anchor.set(0.5, 0.7);
          const s = (charge ? 68 : 96) / body.texture.height;
          body.scale.set(s * (dx > 0 ? -1 : 1), s);
          body.visible = false;
          this.container.addChild(body);
          bodies.push(body);
        }
      }
      // A closed 1,040px wall would be impossible to escape with the slowest
      // unupgraded character. Both fronts leave the same visible 140px opening.
      const segments = flame
        ? [
            [-520, 50],
            [190, 520],
          ]
        : [[-488, 488]];
      for (const [begin, end] of segments) {
        const center = (begin + end) / 2;
        this.schedule({
          kind,
          x: x - dy * side + dx * center,
          y: y + dx * side + dy * center,
          timer: 0,
          warning: flame ? 1.38 : charge ? 1.3 : 1.5,
          duration: flame ? 2.45 : charge ? 1.32 : 2.1,
          dx,
          dy,
          width: flame ? 32 : charge ? 54 : 48,
          halfLength: (end - begin) / 2,
          sweep: flame ? -lane * 278 : 0,
          source: owner,
          damage,
          bodies,
          fired: false,
        });
      }
    }
  }

  private schedule(attack: Threat): void {
    attack.sourceId = attack.source?.spawnId;
    this.active.push(attack);
    this.signal = true;
  }

  update(dt: number, px: number, py: number, radius: number, hit: PlayerHit, cue?: () => void): void {
    this.ink.clear();
    if (this.signal) {
      this.signal = false;
      cue?.();
    }
    for (let i = this.active.length - 1; i >= 0; i--) {
      const a = this.active[i];
      a.timer += dt;
      if (
        a.timer > a.warning + a.duration ||
        (a.source && (!a.source.active || a.source.spawnId !== a.sourceId))
      ) {
        this.release(a);
        this.active.splice(i, 1);
        continue;
      }
      const windup = Math.min(1, a.timer / a.warning);
      const progress = Math.max(0, (a.timer - a.warning) / a.duration);
      switch (a.kind) {
        case 'ambush':
          for (const mark of a.marks) {
            const { x, y } = mark;
            const alpha = (0.4 + windup * 0.5) * (1 - progress);
            const wind = Math.sin(x + a.timer * 7) * 2;
            this.ink
              .moveTo(x, y)
              .lineTo(x, y - 32)
              .stroke({ color: AMBER, width: 1.4, alpha })
              .moveTo(x, y - 29)
              .lineTo(x + 15, y - 31 + wind)
              .lineTo(x + 10, y - 23)
              .lineTo(x + 16, y - 16 + wind)
              .lineTo(x, y - 18)
              .fill({ color: 0x982d24, alpha })
              .stroke({ color: AMBER, width: 1.2, alpha })
              .moveTo(x + 5, y - 26)
              .lineTo(x + 8, y - 23)
              .lineTo(x + 5, y - 20)
              .lineTo(x + 2, y - 23)
              .fill({ color: AMBER, alpha })
              .ellipse(x, y, 6 + windup * 7, 5)
              .stroke({ color: HOT, width: 2, alpha });
            if (windup === 1 && !a.summoned) a.spawn(a.enemyId, x, y);
          }
          if (windup === 1) a.summoned = true;
          break;
        case 'leap': {
          const { x, y, source, start } = a;
          if (source.airborne) {
            const t = windup * windup * (3 - 2 * windup);
            source.x = start.x + (x - start.x) * t;
            source.y = start.y + (y - start.y) * t;
            source.animLift = Math.sin(Math.PI * windup) * 175;
            if (windup === 1) {
              source.airborne = false;
              source.animLift = 0;
              if (Math.hypot(px - x, py - y) <= radius + a.radius) hit(a.damage, x, y, '尸王震地');
            }
          }
          const opacity = 1 - progress;
          this.ink
            .circle(x, y, a.radius)
            .fill({ color: HOT, alpha: (0.08 + windup * 0.22) * opacity })
            .stroke({ color: HOT, width: 3, alpha: opacity })
            .circle(x, y, a.radius * (windup === 1 ? progress : windup))
            .stroke({ color: AMBER, width: 3, alpha: opacity });
          for (let j = 0; j < 8; j++) {
            const angle = (j * TAU) / 8 + windup,
              dx = Math.cos(angle),
              dy = Math.sin(angle);
            this.ink
              .moveTo(x + dx * 96, y + dy * 96)
              .lineTo(x + dx * 108, y + dy * 108)
              .stroke({ color: AMBER, width: 4, alpha: opacity });
          }
          break;
        }
        default:
          this.line(a, windup, progress, px, py, radius, hit);
      }
    }
  }

  private line(a: Line, windup: number, t: number, px: number, py: number, radius: number, hit: PlayerHit): void {
    const { dx, dy, halfLength: len, width, kind } = a;
    const cx = a.x - dy * a.sweep * t,
      cy = a.y + dx * a.sweep * t;
    const along = (px - cx) * dx + (py - cy) * dy;
    const across = (py - cy) * dx - (px - cx) * dy;
    const front = (2 * t - 1) * len;
    const active = windup === 1;
    const charging = kind === 'charge';
    const flame = kind === 'fissure';
    const sx = cx - dx * len,
      sy = cy - dy * len;
    const ex = cx + dx * len,
      ey = cy + dy * len;
    const opacity = Math.min(1, (1 - t) * 8);
    const red = kind === 'ribbon' ? 0xe02740 : HOT;
    this.ink
      .moveTo(sx, sy)
      .lineTo(ex, ey)
      .stroke({ color: red, width, alpha: (active ? (charging ? 0.12 : 0.43) : 0.14) * opacity });
    for (const side of [-1, 1]) {
      const ox = (-dy * side * width) / 2,
        oy = (dx * side * width) / 2;
      this.ink
        .moveTo(sx + ox, sy + oy)
        .lineTo(ex + ox, ey + oy)
        .stroke({ color: active ? AMBER : red, width: 1.8, alpha: opacity * 0.88 });
    }

    if (!active) {
      // Arrows indicate the actual travel direction, including lateral walls.
      const ax = flame ? -dy * Math.sign(a.sweep) : dx;
      const ay = flame ? dx * Math.sign(a.sweep) : dy;
      const count = Math.floor(len / 110);
      for (let n = -count; n <= count; n++) {
        const offset = n * 104 + (flame ? 0 : 58 * windup);
        const x = cx + dx * offset,
          y = cy + dy * offset;
        this.ink
          .moveTo(x - ax * 10 - ay * 8, y - ay * 10 + ax * 8)
          .lineTo(x, y)
          .lineTo(x - ax * 10 + ay * 8, y - ay * 10 - ax * 8)
          .stroke({ color: AMBER, width: 2, alpha: 0.35 + windup * 0.65 });
      }
    } else if (flame) {
      // Stationary fracture topology, with the heat pulsing along its edges.
      // Branches live within the marked width and never enlarge the hit area.
      this.ink.moveTo(sx, sy);
      const steps = Math.floor(len / 5.5);
      for (let n = 1; n < steps; n++) {
        const d = ((2 * n) / steps - 1) * len;
        const w = Math.sin(n * 1.04 + a.x) * 4 + Math.sin(n * n * 14.12 + a.y) * 5;
        const fx = cx + dx * d - dy * w;
        const fy = cy + dy * d + dx * w;
        this.ink.lineTo(fx, fy);
        if (n % 4 === 0) {
          const side = Math.sign(Math.sin(n * 5.16));
          const peak = 13 * side - w;
          this.ink
            .lineTo(fx + dx * 5 - dy * peak * 0.52, fy + dy * 5 + dx * peak * 0.52)
            .lineTo(fx + dx * 14 - dy * peak, fy + dy * 14 + dx * peak)
            .moveTo(fx, fy);
        }
      }
      this.ink.lineTo(ex, ey).stroke({ color: 0xffda86, width: 2.3 + Math.sin(t * 29) * 0.65, alpha: opacity });
    } else if (kind === 'ribbon') {
      for (const side of [-1, 1]) {
        this.ink.moveTo(sx, sy);
        for (let n = 1; n <= 42; n++) {
          const d = (n / 21 - 1) * len;
          const w = side * Math.sin(n * 0.45 - t * 12) * 12;
          this.ink.lineTo(cx + dx * d - dy * w, cy + dy * d + dx * w);
        }
        this.ink.stroke({ color: side > 0 ? 0xd41a30 : 0xf76c55, width: 7, alpha: opacity * 0.79 });
      }
    }
    for (let i = 0; i < a.bodies.length; i++) {
      const body = a.bodies[i];
      const distance = front - i * 42;
      body.visible = distance >= -len;
      body.alpha = opacity * (active ? 1 : 0.54);
      body.position.set(cx + dx * distance, cy + dy * distance);
    }
    if (
      active &&
      !a.fired &&
      Math.abs(across) <= radius + width / 2 &&
      Math.abs(along) <= len + radius &&
      (!charging || Math.abs(along - front + 21) <= 43 + radius)
    ) {
      a.fired = true;
      // Use the incoming side at the point of contact, even far along a long lane.
      const step = flame ? Math.sign(a.sweep) * 42 : 0;
      hit(
        a.damage,
        flame ? px + dy * step : px - dx * 42,
        flame ? py - dx * step : py - dy * 42,
        flame ? '旱魃地火' : charging ? '阴兵冲阵' : '冥婚红绫',
      );
    }
  }
}
