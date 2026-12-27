import { Container, Sprite, Texture } from 'pixi.js';
import type { WeaponId } from '../config/weapons';
import type { AtmosphereRenderer } from '../art/AtmosphereRenderer';
import type { FolkAudioEngine } from '../audio/FolkAudioEngine';
import type { EnemyInstance } from './EnemyManager';

type ImpactKind = 'slash' | 'pierce' | 'lightning' | 'fire' | 'spirit' | 'bell';

export const HIT_KIND: Record<WeaponId, ImpactKind> = {
  peach_sword: 'slash',
  crimson_sword: 'slash',
  sword_rain: 'pierce',
  fire_talisman: 'fire',
  thunder_law: 'lightning',
  ember_seal: 'fire',
  soul_bell: 'bell',
  nine_palace_bell: 'bell',
  echo_bell: 'bell',
  bagua_mirror: 'spirit',
  heaven_mirror: 'spirit',
  solar_mirror: 'fire',
  ink_line: 'spirit',
  sky_net: 'spirit',
  fuse_wire: 'fire',
  coin_sword: 'pierce',
  myriad_coin_sword: 'pierce',
  returning_coins: 'pierce',
  rice_jar: 'fire',
  samadhi_lotus: 'spirit',
  hearth_ward: 'bell',
  soul_chain: 'pierce',
  reaper_chain: 'slash',
  vortex_chain: 'spirit',
};

const colors = {
  slash: 0xffc272,
  pierce: 0xffe29b,
  lightning: 0xc2aeff,
  fire: 0xff7034,
  spirit: 0x78e8e1,
  bell: 0xf9cc72,
};
type Brush = 'cut' | 'wave' | 'flash' | 'shard' | 'scorch';
const TAU = Math.PI * 2;

// Irregular edges and tiny broken bristles stay sharp at high DPI. All strokes
// are baked once, so a large cleave never uploads a frame's worth of Graphics.
function brush(name: Brush): Texture {
  if (typeof document === 'undefined') return Texture.WHITE;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 192;
  const g = canvas.getContext('2d')!;
  g.translate(96, 96);
  g.strokeStyle = g.fillStyle = '#fff';
  if (name === 'cut' || name === 'shard') {
    g.beginPath();
    if (name === 'cut') {
      g.moveTo(-96, 16);
      g.bezierCurveTo(-47, 4, -34, -26, 95, -12);
      g.bezierCurveTo(35, -14, 26, 4, 0, 9);
      g.lineTo(-28, 10);
      g.lineTo(-20, 8);
    } else {
      g.moveTo(-91, 7);
      g.lineTo(-45, -12);
      g.lineTo(95, -4);
      g.lineTo(4, 9);
    }
    g.closePath();
    g.fill();
    if (name === 'cut') {
      for (let i = 0; i < 9; i++) {
        const side = i % 2 ? 1 : -1;
        g.beginPath();
        g.moveTo(-76 + i * 4, 12 + side * (12 + i));
        g.quadraticCurveTo(-16, side * (26 + i), 88 - i * 5, -9 + side * 5);
        g.lineWidth = 1.3 + (i % 3) * 0.7;
        g.globalAlpha = 0.82 - i * 0.071;
        g.stroke();
      }
    }
  } else if (name === 'wave') {
    for (let i = 0; i < 6; i++) {
      g.globalAlpha = 1 - i * 0.13;
      g.beginPath();
      g.arc(0, 0, 89 - i * 4.2, i * 1.7, i * 1.7 + (i === 0 ? TAU : 1.65));
      g.lineWidth = i === 0 ? 3.7 : 1.8;
      g.stroke();
    }
  } else {
    const gradient = g.createRadialGradient(0, 0, 0, 0, 0, 96);
    gradient.addColorStop(0, '#ffffffff');
    gradient.addColorStop(0.18, '#ffffffaa');
    gradient.addColorStop(0.52, '#ffffff36');
    gradient.addColorStop(1, '#ffffff00');
    g.fillStyle = gradient;
    g.fillRect(-96, -96, 192, 192);
    g.fillStyle = '#fff';
    for (let i = 0; i < 13; i++) {
      g.rotate(2.4);
      g.globalAlpha = 0.55 + 0.41 * Math.sin(i * 6.9);
      g.beginPath();
      if (name === 'flash') {
        g.moveTo(0, -4);
        g.lineTo(i % 4 ? 24 + i * 2.5 : 89, 0);
        g.lineTo(0, 4);
      } else {
        g.ellipse(26 + 18 * Math.cos(i * 11), 0, 12 + (i % 3) * 6, 4 + Math.sin(i) * 3, 0, 0, TAU);
        g.moveTo(74, 0);
        g.arc(74, 0, 1.2 + (i % 4), 0, TAU);
      }
      g.fill();
    }
  }
  return Texture.from(canvas);
}

interface Stroke {
  sprite: Sprite;
  life: number;
  age: number;
  x: number;
  y: number;
  reachX: number;
  reachY: number;
  size: number;
  growth: number;
  opacity: number;
  aspect: number;
  spin: number;
  gravity: number;
}

/** Contact marks sit above the player's spells, underneath incoming hazards and feet. */
export class ImpactPainter {
  readonly container = new Container();
  private readonly textures = new Map<Brush, Texture>();
  private readonly live: Stroke[] = [];
  private readonly spare: Stroke[] = [];
  private budget = 0;
  private pushDelay = 0;
  private force = 0;
  private pushX = 0;
  private pushY = 0;
  private reduced = false;

  reset() {
    for (const mark of this.live) {
      mark.sprite.visible = false;
      this.spare.push(mark);
    }
    this.live.length = 0;
    this.force = this.pushDelay = 0;
  }

  begin(dt: number, reduced: boolean) {
    this.reduced = reduced;
    this.pushDelay = Math.max(0, this.pushDelay - dt);
    this.force = 0;
    this.budget = reduced ? 4 : 9;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const p = this.live[i],
        s = p.sprite;
      p.age += dt;
      if (p.age >= p.life) {
        s.visible = false;
        this.spare.push(p);
        this.live[i] = this.live[this.live.length - 1];
        this.live.pop();
        continue;
      }
      const u = p.age / p.life,
        t = 1 - (1 - u) ** 3;
      s.position.set(p.x + p.reachX * t, p.y + p.reachY * t + p.gravity * u * u);
      s.rotation += p.spin * dt;
      const size = p.size * (1 + p.growth * t);
      s.scale.set(size / s.texture.width, (size * p.aspect) / s.texture.height);
      s.alpha = p.opacity * (1 - u) * Math.min(1, (1 - u) * 2);
    }
  }

  private stroke(
    name: Brush,
    x: number,
    y: number,
    angle: number,
    size: number,
    aspect: number,
    color: number,
    opacity: number,
    life: number,
    growth: number,
    reach = 0,
    spin = 0,
    gravity = 0,
  ) {
    let p = this.spare.pop();
    if (!p) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5);
      this.container.addChild(sprite);
      p = { sprite, life, age: 0, x, y, reachX: 0, reachY: 0, size, growth, opacity, aspect, spin, gravity };
    }
    let texture = this.textures.get(name);
    if (!texture) {
      texture = brush(name);
      this.textures.set(name, texture);
    }
    const s = p.sprite;
    s.texture = texture;
    s.visible = true;
    s.tint = color;
    s.position.set(x, y);
    s.rotation = angle;
    s.scale.set(size / texture.width, (size * aspect) / texture.height);
    s.alpha = p.opacity = opacity * (this.reduced ? 0.52 : 1);
    p.x = x;
    p.y = y;
    p.life = life;
    p.size = size;
    p.aspect = aspect;
    p.age = 0;
    p.growth = growth;
    p.spin = spin;
    p.gravity = gravity;
    p.reachX = reach * Math.cos(angle);
    p.reachY = reach * Math.sin(angle);
    this.live.push(p);
  }

  contact(
    enemy: EnemyInstance,
    id: WeaponId,
    critical: boolean,
    dx: number,
    dy: number,
    playerX: number,
    playerY: number,
    audio: FolkAudioEngine,
    kind = HIT_KIND[id],
    barrage?: { kind: 'sword' | 'talisman'; peak: boolean },
  ) {
    const major = enemy.def.isBoss || enemy.isEliteSteleGuardian;
    const finisher = major && !enemy.active;
    const relX = enemy.x - playerX,
      relY = enemy.y - playerY;
    if (Math.abs(relX) > 810 || Math.abs(relY) > 545) return;
    if (Math.abs(dx) + Math.abs(dy) < 0.01) {
      dx = relX;
      dy = relY;
    }
    const direction = Math.atan2(dy, dx);
    const kill = !enemy.active;
    const close = relX * relX + relY * relY < 205 * 205;
    // Camera selection is independent of draw order and particle budget. Only
    // the strongest nearby impact in a flurry gets to drive the camera.
    if (!this.pushDelay || finisher) {
      const weight = finisher
        ? 4.8
        : barrage?.peak && (major || close || (kill && relX * relX + relY * relY < 380 ** 2))
          ? major
            ? 2.6
            : 1.85
          : !close
            ? 0
            : kind === 'slash'
              ? critical
                ? 2.7
                : kill
                  ? 1.95
                  : 1.45
              : critical && (major || kill)
                ? 1.7
                : kind === 'lightning'
                  ? 1.35
                  : 0;
      if (weight > this.force) {
        this.force = weight;
        this.pushX = Math.cos(direction);
        this.pushY = Math.sin(direction);
      }
    }
    if (!major && this.budget <= 0) return;
    audio.playEnemyHit(critical, kind, kill, major, Math.max(-1, Math.min(1, relX / 520)));
    if (!finisher && (this.live.length >= (major ? 132 : critical ? 110 : 82) || this.budget <= -2)) return;
    this.budget--;
    const x = enemy.x,
      y = enemy.sprite.y - enemy.radius * 0.43;
    const tint = barrage?.kind === 'sword' ? 0x67ffe3 : id === 'crimson_sword' ? 0xff6535 : colors[kind];
    const size = (major ? 51 : 34) * (critical ? 1.26 : kill ? 1.12 : 1) * (barrage?.peak ? 1.18 : 1);
    const az = direction + (enemy.spawnId % 2 ? 0.85 : -0.85);
    const blade = kind === 'slash' || kind === 'pierce';
    if (!this.reduced && (kill || critical)) {
      this.stroke('scorch', x, y, az, size * 1.45, 1, 0x180e1b, 0.58, 0.13, 0.5);
    }
    if (blade) {
      const cut = kind === 'slash' ? az : direction;
      this.stroke('cut', x, y, cut, size * 1.7, 0.9, tint, 0.96, 0.12, 0.36);
      this.stroke('cut', x, y, cut, size * 1.49, 0.42, 0xfff9d7, 1, 0.099, 0.3);
      if (critical) this.stroke('cut', x, y, cut + 1.7, size * 1.12, 0.76, 0xfff1be, 0.98, 0.135, 0.4);
      if (barrage?.peak) this.stroke('cut', x, y, cut - 0.54, size * 1.23, 0.5, 0x9fffea, 0.94, 0.152, 0.6);
    } else if (barrage?.kind === 'talisman') {
      this.stroke('wave', x, y, direction, size * 0.4, 0.88, 0xffbb46, 0.92, 0.19, 2.65);
    } else if (kind === 'bell' || kind === 'spirit') {
      this.stroke('wave', x, y, az, size * 0.42, 1, tint, 0.93, 0.24, 1.86);
    } else if (kind === 'lightning') {
      this.stroke('cut', x, y, 1.94, size * 1.5, 0.65, 0xeee5ff, 0.99, 0.148, 0.2);
    }
    if (!this.reduced) {
      this.stroke('flash', x, y, az, size * 1.22, 1, tint, 0.88, 0.104, 0.26);
      this.stroke('flash', x, y, direction, size * 0.68, 0.91, 0xfff9d5, 1, 0.072, 0.15);
    }
    if (finisher) this.stroke('wave', x, y, 0, 54, 0.87, tint, 0.96, 0.43, 2.8);
    const n = this.reduced ? 2 : finisher ? 15 : critical || kill ? 6 : 3;
    const a = kind === 'fire' ? -Math.PI * 0.5 : direction;
    for (let i = 0; i < n; i++) {
      const r = (i * 7.37 + enemy.spawnId * 0.17) % 1;
      const turn = finisher || kind === 'bell' || kind === 'spirit' ? (i * TAU) / n : (r - 0.5) * 2.52;
      this.stroke(
        'shard',
        x,
        y,
        a + turn,
        8 + 13 * r,
        kind === 'fire' ? 1.75 : 1,
        i % 2 ? tint : 0xffe7ad,
        0.97,
        0.18 + r * 0.13,
        -0.72,
        size * (0.33 + r * 0.75),
        kind === 'fire' ? 4 : 1.45,
        kind === 'fire' ? -9 : 12,
      );
    }
  }

  breakProp(x: number, y: number, angle: number) {
    if (this.live.length > 96 || this.budget <= 0) return;
    this.budget--;
    this.stroke('scorch', x, y, angle, 54, 1, 0x25100b, 0.85, 0.28, 0.4);
    for (let i = 0; i < 7; i++)
      this.stroke(
        'shard',
        x,
        y,
        angle + 2.4 * i,
        12 + 2 * i,
        1.9,
        i % 2 ? 0xffc180 : 0x995835,
        1,
        0.29 + i * 0.02,
        -0.65,
        22 + 4 * i,
        i - 3,
        29,
      );
  }

  finish(atmos: AtmosphereRenderer) {
    if (!this.force) return;
    atmos.triggerShake(this.force, this.force >= 4 ? 0.23 : 0.112, this.pushX, this.pushY);
    this.pushDelay = this.force >= 4 ? 0.5 : 0.29;
  }
}
