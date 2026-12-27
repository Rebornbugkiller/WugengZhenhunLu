import type { FolkAudioEngine } from '../audio/FolkAudioEngine';
import type { SpatialHash } from '../core/SpatialHash';
import type { EnemyInstance } from './EnemyManager';
import type { PlayerEntity } from './PlayerEntity';
import type { SpellPainter } from './SpellPainter';
import type { Shot, Spell } from './WeaponSystem';

const TAU = Math.PI * 2;
const clamp = (n: number, max = 1) => Math.max(-max, Math.min(max, n));
const dist = (x: number, y: number, e: EnemyInstance) => (x - e.x) ** 2 + (y - e.y) ** 2;

// The rhythm and the size of each burst grow separately. A burst is several
// interleaved volleys, so it can still follow a player changing direction.
export const STAGES = [
  { level: 1, shots: 3, period: 1.52, charge: 9, waves: 2, ring: 6, damage: 12 },
  { level: 10, shots: 5, period: 1.28, charge: 8.5, waves: 2, ring: 11, damage: 14 },
  { level: 25, shots: 9, period: 1.07, charge: 8, waves: 3, ring: 15, damage: 17 },
  { level: 45, shots: 14, period: 0.89, charge: 7.5, waves: 3, ring: 21, damage: 20 },
  { level: 60, shots: 19, period: 0.74, charge: 7, waves: 4, ring: 26, damage: 24 },
];

type Kind = 'sword' | 'talisman';
export interface Flight {
  kind: Kind;
  peak: boolean;
  born: number;
  originX: number;
  originY: number;
  curl: number;
  relay: boolean;
  seekAt: number;
}
interface Ignition {
  spell: Spell;
  x: number;
  y: number;
  target: EnemyInstance;
  serial: number;
  radius: number;
  time: number;
  fromX: number;
  fromY: number;
}
interface Flare {
  x: number;
  y: number;
  start: number;
  radius: number;
}
type Grid = SpatialHash<EnemyInstance>;
type Circle = (spell: Spell, x: number, y: number, radius: number, power: number) => void;

export class Barrage {
  status?: { name: string; charge: number; rank: number };
  private readonly nearby: EnemyInstance[] = [];
  private readonly lanes: (EnemyInstance | null)[] = [];
  private readonly ignitions: Ignition[] = [];
  private readonly flares: Flare[] = [];
  private next = 0.13;
  private burst = -10;
  private wave = 0;
  private spin = 0;
  private hand = 1;

  reset() {
    this.nearby.length = this.lanes.length = this.ignitions.length = this.flares.length = 0;
    this.status = undefined;
    this.next = 0.13;
    this.burst = -10;
    this.spin = this.wave = 0;
    this.hand = 1;
  }

  update(
    now: number,
    dt: number,
    p: PlayerEntity,
    spatial: Grid,
    shots: Shot[],
    draw: SpellPainter,
    ground: SpellPainter,
    audio: FolkAudioEngine,
    circle: Circle,
  ) {
    const id = p.charDef.id;
    if (id !== 'sword_immortal' && id !== 'talisman_master') return;
    const blade = id === 'sword_immortal';
    const kind: Kind = blade ? 'sword' : 'talisman';
    const state = (this.status ??= { name: blade ? '万剑归宗' : '万符天火', charge: 0, rank: 1 });
    while (state.rank < STAGES.length && p.level >= STAGES[state.rank].level) state.rank++;
    const stage = STAGES[state.rank - 1];
    state.charge += dt / stage.charge;
    if (state.charge >= 1) {
      state.charge -= 1;
      this.burst = now;
      this.wave = 0;
      this.hand *= -1;
      this.spin = Math.atan2(p.facingY, p.facingX);
      p.beginCast();
      audio.playBarrage(kind, true);
    }
    const elapsed = now - this.burst;
    if (this.burst >= 0 && this.wave < stage.waves && elapsed >= this.wave * 0.195 && elapsed < 1) {
      const step = TAU / stage.ring;
      this.launch(
        kind,
        stage.ring,
        this.spin + this.hand * this.wave * step * 0.37,
        true,
        now,
        p,
        spatial,
        shots,
      );
      this.wave++;
    }
    if (now >= this.next) {
      this.next += stage.period * Math.max(0.71, p.stats.cooldownMultiplier);
      if (elapsed > 0.82) {
        this.spin += 2.4;
        this.launch(
          kind,
          stage.shots + Math.min(3, p.stats.bonusAmount),
          this.spin,
          false,
          now,
          p,
          spatial,
          shots,
        );
        p.beginCast();
        audio.playBarrage(kind, false);
      }
    }
    // The charge-up grows just outside the player's silhouette. The casting
    // circle is painted on the floor, under pickups and all enemy telegraphs.
    const mark = blade ? 'jadeMandala' : 'emberMandala';
    const prep = Math.max(0, (state.charge - 0.85) / 0.15);
    if (prep > 0 || elapsed < 1.1) {
      const life = elapsed < 1.1 ? 1 - elapsed / 1.1 : prep;
      const r = elapsed < 1.1 ? 80 + 125 * (1 - life ** 3) : 108 - 28 * prep;
      ground.at(mark, p.x, p.y, r * 2.1, r * 1.65, 0, life * 0.6);
      if (prep) {
        const n = 4 + state.rank * 2;
        for (let i = 0; i < n; i++) {
          const a = now * this.hand * 1.6 + (TAU * i) / n;
          draw.at(
            blade ? 'jadeJian' : 'charm',
            p.x + Math.cos(a) * r,
            p.y - 24 + Math.sin(a) * r * 0.75,
            blade ? 45 : 29,
            blade ? 25 : 22,
            a,
            0.8 * prep,
          );
        }
      }
    }
    if (!blade) this.burn(now, draw, circle);
  }

  private launch(
    kind: Kind,
    count: number,
    axis: number,
    peak: boolean,
    now: number,
    p: PlayerEntity,
    spatial: Grid,
    shots: Shot[],
  ) {
    const blade = kind === 'sword';
    const rank = this.status!.rank;
    const ring = peak || rank >= 3;
    const stride = TAU / count;
    // One spatial query per volley. Divide the horizon into lanes instead of
    // letting an entire wreath of projectiles converge on the nearest ghost.
    const nearby = spatial.queryRadius(p.x, p.y, 730, this.nearby);
    let first: EnemyInstance | null = null;
    let nearest = Infinity;
    for (const e of nearby) {
      const d = dist(p.x, p.y, e) * (e.def.isBoss ? 0.4 : 1);
      if (d < nearest) {
        first = e;
        nearest = d;
      }
    }
    if (first && !peak) axis = Math.atan2(first.y - p.y, first.x - p.x);
    else if (!ring) axis = Math.atan2(p.facingY, p.facingX);
    this.lanes.length = count;
    this.lanes.fill(null);
    for (const e of nearby) {
      const lane = ((Math.round((Math.atan2(e.y - p.y, e.x - p.x) - axis) / stride) % count) + count) % count;
      const old = this.lanes[lane];
      if (
        !old ||
        (e.def.isBoss && !old.def.isBoss) ||
        (!old.def.isBoss && dist(p.x, p.y, e) < dist(p.x, p.y, old))
      )
        this.lanes[lane] = e;
    }
    const scale = Math.sqrt(p.stats.areaMultiplier);
    const damage = STAGES[rank - 1].damage * p.stats.damageMultiplier * (blade ? 1 : 1.23) * (peak ? 1.18 : 1);
    // Evolution replaces the starter in place, so its damage ledger includes
    // each innate hit without consuming a seventh equipment slot.
    const id = p.weaponOrder[0];
    const countBefore = shots.length;
    for (let i = 0; i < count && shots.length < 224; i++) {
      const offset = i % 2 ? (i + 1) / 2 : -i / 2;
      const target = !ring && i === 0 ? first : this.lanes[i];
      const curl = (peak ? this.hand : i % 2 ? 1 : -1) * (blade ? 0.29 : 0.79);
      let a = axis + (ring ? i * stride : offset * 0.235);
      if (target && !peak) a = Math.atan2(target.y - p.y, target.x - p.x);
      if (peak && !blade) a += this.hand * 0.32;
      const x = p.x + Math.cos(a) * 12 - (ring ? 0 : Math.sin(a) * offset * 11);
      const y = p.y - 23 + Math.sin(a) * 12 + (ring ? 0 : Math.cos(a) * offset * 11);
      const speed = (blade ? 622 : 424) + (peak ? 35 : 0) + (i % 3) * 13;
      const dir = a + curl;
      shots.push({
        id,
        damage,
        force: (peak ? 28 : 14) * p.stats.knockbackMultiplier,
        impact: blade ? 'pierce' : 'fire',
        x,
        y,
        vx: Math.cos(dir) * speed,
        vy: Math.sin(dir) * speed,
        speed,
        radius: (blade ? 7 : 9) * scale,
        end: now + (blade ? 1.32 : 1.87),
        returnAt: Infinity,
        returning: false,
        hits: new Set<number>(),
        pierce: blade ? 2 + rank + p.stats.bonusPierce : 1,
        target,
        serial: target?.spawnId ?? -1,
        blast: blade ? 0 : (peak ? 49 : 36) * scale,
        flight: {
          kind,
          peak,
          born: now,
          originX: p.x,
          originY: p.y,
          curl,
          seekAt: now + 0.24,
          relay: !blade && (peak || i % 3 === 0),
        },
      });
    }
    // In a sparse field, curve the outside papers back to the main target.
    if (!ring && !blade && first) {
      for (let i = countBefore; i < shots.length; i++)
        if (!shots[i].target) {
          shots[i].target = first;
          shots[i].serial = first.spawnId;
        }
    }
  }

  steer(s: Shot, now: number, dt: number, grid: Grid) {
    const f = s.flight!;
    const blade = f.kind === 'sword';
    const t = now - f.born;
    let angle = Math.atan2(s.vy, s.vx);
    if (!s.target && !blade && now >= f.seekAt) {
      f.seekAt = now + 0.21;
      s.target = grid.findNearest(s.x, s.y, 174);
      s.serial = s.target?.spawnId ?? -1;
    }
    const windup = blade ? 0.16 : 0.31;
    if (s.target) {
      const goal = Math.atan2(s.target.y - s.y, s.target.x - s.x);
      const diff = goal - angle;
      const bend = t < windup ? f.curl * (1 - t / windup) ** 2 : 0;
      const near = dist(s.x, s.y, s.target) < 96 ** 2;
      angle += clamp(
        Math.atan2(Math.sin(diff), Math.cos(diff)) + (near ? 0 : bend),
        dt * (near ? 23 : blade ? 9 : 6.8),
      );
    } else {
      if (!s.hits.size && t < windup) angle -= (f.curl * dt) / windup;
      if (!blade) angle += dt * (f.curl * 0.82 + Math.sin(t * 13) * 0.58);
    }
    const speed = s.speed * (0.42 + 0.58 * Math.min(1, t / windup));
    s.vx = Math.cos(angle) * speed;
    s.vy = Math.sin(angle) * speed;
  }

  // After homing, continue down the original line of enemies. The tangent
  // from the elevated casting hand would otherwise miss the back ranks.
  pierce(s: Shot, enemy: EnemyInstance) {
    const f = s.flight!;
    const dx = enemy.x - f.originX,
      dy = enemy.y - f.originY;
    const length = Math.hypot(dx, dy);
    if (length < 40 || s.vx * dx + s.vy * dy <= 0) return;
    s.vx = (s.speed * dx) / length;
    s.vy = (s.speed * dy) / length;
  }

  paint(s: Shot, now: number, draw: SpellPainter) {
    const f = s.flight!;
    const blade = f.kind === 'sword';
    const dir = Math.atan2(s.vy, s.vx);
    const age = now - f.born;
    const opacity = Math.min(1, (s.end - now) * 5, 0.28 + age * 6);
    const k = (f.peak ? 1.11 : 1) * (blade ? 1 : 0.96);
    const length = Math.min(age * s.speed * 0.8, blade ? 113 : 83) * k;
    const back = length * 0.5 + (blade ? 15 : 9);
    draw.at(
      blade ? 'jadeWake' : 'emberWake',
      s.x - Math.cos(dir) * back,
      s.y - Math.sin(dir) * back,
      length,
      (blade ? 19 : 26) * k,
      dir,
      opacity * (f.peak ? 0.72 : 0.87),
    );
    const flutter = Math.sin(age * 24 + f.curl * 4);
    draw.at(
      blade ? 'jadeJian' : 'charm',
      s.x,
      s.y,
      (blade ? 63 : 37) * k,
      (blade ? 36 : 25 + 5 * flutter) * k,
      dir + (blade ? 0 : 0.17 * flutter),
      opacity,
    );
  }

  relay(s: Shot, hit: EnemyInstance, now: number, grid: Grid) {
    if (!s.flight!.relay || this.ignitions.length >= 40) return;
    let next: EnemyInstance | undefined;
    let closest = Infinity;
    for (const e of grid.queryRadius(hit.x, hit.y, 128, this.nearby)) {
      if (e === hit || this.ignitions.some((q) => q.serial === e.spawnId)) continue;
      const d = dist(hit.x, hit.y, e);
      if (d < closest) {
        closest = d;
        next = e;
      }
    }
    if (!next) return;
    this.ignitions.push({
      spell: { id: s.id, damage: s.damage, force: s.force, impact: 'fire' },
      target: next,
      serial: next.spawnId,
      radius: s.blast * 1.17,
      time: now + 0.16,
      x: next.x,
      y: next.y,
      fromX: hit.x,
      fromY: hit.y,
    });
  }

  private burn(now: number, draw: SpellPainter, circle: Circle) {
    for (let i = this.ignitions.length - 1; i >= 0; i--) {
      const q = this.ignitions[i];
      if (q.target.active && q.target.spawnId === q.serial) {
        q.x = q.target.x;
        q.y = q.target.y;
      }
      const age = (q.time - now) / 0.16;
      if (age > 0) {
        draw.segment('emberWake', q.fromX, q.fromY, q.x, q.y, 16, 0.86 * age);
        draw.at('charm', q.x, q.y - 12, 33 + age * 11, 24, -Math.PI / 2 + age * 0.38, 0.93);
      } else {
        circle(q.spell, q.x, q.y, q.radius, 0.73);
        this.flares.push({ x: q.x, y: q.y, start: now, radius: q.radius });
        this.ignitions.splice(i, 1);
      }
    }
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i],
        life = 1 - (now - f.start) / 0.29;
      if (life <= 0) this.flares.splice(i, 1);
      else draw.round('emberMandala', f.x, f.y, f.radius * (1 - 0.54 * life ** 3), life * 0.35, 0.85 * life);
    }
  }
}
