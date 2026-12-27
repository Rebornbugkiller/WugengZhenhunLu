import { Container, Sprite } from 'pixi.js';
import type { PixelBaker } from '../art/PixelBaker';
import { ObjectPool } from '../core/ObjectPool';
import type { CompassTarget } from '../world/LandmarkManager';
import { softLight } from '../world/lighting';

export type PickupKind =
  'soul_small' | 'soul_mid' | 'soul_high' | 'coin' | 'rice' | 'banner' | 'bell' | 'wine' | 'chest';

export interface PickupItem {
  kind: PickupKind;
  x: number;
  y: number;
  value: number;
  magnetized: boolean;
  speed: number;
  bobPhase: number;
  bornAt: number;
  flightLength: number;
  sprite: Sprite;
  glow: Sprite;
  active: boolean;
  cell?: number;
  coinKey?: string;
  count: number;
}

const ART: Record<PickupKind, [string, number, number]> = {
  soul_small: ['soul_gem_small', 12, 0x42d5af],
  soul_mid: ['soul_gem_mid', 15, 0x5bbeee],
  soul_high: ['soul_gem_high', 19, 0xd8a3fc],
  coin: ['pickup_coin', 18, 0xffb65b],
  rice: ['pickup_rice', 30, 0xd8d2ad],
  banner: ['pickup_banner', 36, 0xadcae8],
  bell: ['pickup_bell', 32, 0xffce63],
  wine: ['pickup_wine', 32, 0xe96243],
  chest: ['pickup_chest', 54, 0xffb242],
};

function gemKind(value: number): PickupKind {
  return value >= 12 ? 'soul_high' : value >= 5 ? 'soul_mid' : 'soul_small';
}

// Within a 40px cell even the farthest two gems are closer than the base
// pickup radius. A kill can never teleport its experience to another region.
function cellKey(x: number, y: number): number {
  return Math.floor(x / 40) * 1048576 + Math.floor(y / 40);
}

export class PickupManager {
  readonly container = new Container();
  reduceShake = false;
  reduceFlash = false;
  private time = 0;
  private absorbAt = -1;
  private absorbPriority = 0;
  private absorbDirection = 0;
  private readonly light = softLight(0xffffff, 105, 60, 0);
  private readonly sparks = Array.from({ length: 6 }, () => softLight(0xffffff, 1, 1, 0));
  private readonly pool: ObjectPool<PickupItem>;
  private readonly cells = new Map<number, PickupItem>();
  private readonly coinCells = new Map<string, PickupItem>();
  private readonly chestMarkers = new Set<PickupItem>();
  private readonly glows = new Container();
  private readonly jewels = new Container();
  private readonly supplies = new Container();
  readonly activePickups: PickupItem[] = [];

  constructor(private readonly baker: PixelBaker) {
    this.container.addChild(this.glows, this.jewels, this.supplies);
    this.glows.addChild(this.light);
    this.light.visible = false;
    for (const s of this.sparks) {
      this.glows.addChild(s);
      s.visible = false;
    }
    this.pool = new ObjectPool<PickupItem>(() => {
      const sprite = new Sprite(this.baker.getTexture('soul_gem_small'));
      sprite.anchor.set(0.5);
      const glow = softLight(0xffffff, 32, 26, 0.36);
      sprite.visible = glow.visible = false;
      this.glows.addChild(glow);
      return {
        kind: 'soul_small',
        x: 0,
        y: 0,
        value: 1,
        magnetized: false,
        speed: 0,
        bobPhase: 0,
        bornAt: 0,
        flightLength: 0,
        sprite,
        glow,
        active: false,
        count: 1,
      };
    }, 220);
  }

  reset(): void {
    this.time = 0;
    this.absorbAt = -1;
    this.absorbPriority = 0;
    this.light.visible = false;
    for (const s of this.sparks) s.visible = false;
    for (const p of this.activePickups) {
      p.active = p.sprite.visible = p.glow.visible = false;
      this.pool.release(p);
    }
    this.cells.clear();
    this.coinCells.clear();
    this.chestMarkers.clear();
    this.activePickups.length = 0;
  }

  private updateArt(item: PickupItem): void {
    const [key, size, color] = ART[item.kind];
    const texture = this.baker.getTexture(key);
    item.sprite.texture = texture;
    item.sprite.rotation = item.glow.rotation = 0;
    item.sprite.scale.set(size / Math.max(texture.width, texture.height));
    item.glow.tint = color;
    item.glow.width = size * 2.5;
    item.glow.height = size * 1.9;
    item.glow.alpha = item.kind === 'chest' ? 0.65 : 0.32;
  }

  spawnSoulGem(x: number, y: number, xpValue: number): void {
    if (!(xpValue > 0)) return;
    const key = cellKey(x, y);
    const existing = this.cells.get(key);
    if (existing) {
      existing.value += xpValue;
      if (gemKind(existing.value) !== existing.kind) {
        existing.kind = gemKind(existing.value);
        this.updateArt(existing);
      }
      return;
    }
    const item = this.spawn(gemKind(xpValue), x, y, xpValue);
    item.cell = key;
    this.cells.set(key, item);
  }

  spawn(kind: PickupKind, x: number, y: number, value = 1): PickupItem {
    // Keep coin denominations separate. Payout bonuses are rounded per
    // original drop, so one large merged value would change the player's gold.
    const coinKey = kind === 'coin' ? Math.floor(x / 52) + ',' + Math.floor(y / 52) + ':' + value : undefined;
    const pile = coinKey && this.coinCells.get(coinKey);
    if (pile) {
      pile.value += value;
      pile.count++;
      return pile;
    }
    const item = this.pool.acquire();
    item.kind = kind;
    item.x = x;
    item.y = y;
    item.value = value;
    item.cell = undefined;
    item.count = 1;
    item.coinKey = coinKey;
    if (coinKey) this.coinCells.set(coinKey, item);
    item.magnetized = false;
    item.flightLength = 0;
    item.bornAt = this.time;
    item.speed = 240;
    item.bobPhase = Math.random() * Math.PI * 2;
    item.active = true;
    this.updateArt(item);
    const layer = kind.startsWith('soul_') || kind === 'coin' ? this.jewels : this.supplies;
    if (item.sprite.parent !== layer) layer.addChild(item.sprite);
    if (kind === 'chest') this.chestMarkers.add(item);
    item.glow.position.set(x, y);
    item.sprite.position.set(x, y);
    item.sprite.visible = item.glow.visible = true;
    this.activePickups.push(item);
    return item;
  }

  private unindex(item: PickupItem): void {
    if (item.cell !== undefined) {
      this.cells.delete(item.cell);
      item.cell = undefined;
    }
    if (item.coinKey !== undefined) {
      this.coinCells.delete(item.coinKey);
      item.coinKey = undefined;
    }
  }

  private magnetize(item: PickupItem, speed: number): void {
    this.unindex(item);
    item.magnetized = true;
    item.speed = Math.max(speed, item.speed);
  }

  magnetizeAllSouls(): void {
    for (const item of this.activePickups) {
      if (item.active && (item.kind.startsWith('soul_') || item.kind === 'coin')) this.magnetize(item, 540);
    }
  }

  private drawDrop(p: PickupItem, dx: number, dy: number, dist: number) {
    // The collection path and timing stay authoritative. Only the sprites
    // bank along the curve, and the existing floor glow becomes the tail.
    const ux = dx / dist,
      uy = dy / dist;
    const t = Math.max(0, 1 - (dist - 20) / Math.max(1, p.flightLength - 20));
    const turn = this.reduceShake ? 0 : Math.min(1, t * (1 - t) * 4);
    const offset = turn * Math.min(13, p.flightLength * 0.14) * (p.bobPhase > Math.PI ? 1 : -1);
    const x = p.x - uy * offset;
    const y = p.y + ux * offset - turn * 5 + t * 5;
    const angle = Math.atan2(dy, dx);
    const length = Math.min(48, p.speed * 0.078);
    p.sprite.position.set(x, y);
    if (p.kind.startsWith('soul_')) p.sprite.rotation = angle - Math.PI * 0.5;
    p.glow.position.set(x - ux * length * 0.41, y - uy * length * 0.41);
    p.glow.rotation = angle;
    p.glow.width = length * 1.54;
    p.glow.height = this.reduceFlash ? 5 : 9;
    p.glow.alpha = this.reduceFlash ? 0.23 : 0.58;
  }

  private absorb(kind: PickupKind, dx: number, dy: number) {
    // A banner can pull hundreds of drops into the same frame. Coalesce
    // them into one local pulse and let higher-value rewards take priority.
    const priority = kind === 'coin' ? 2 : kind.startsWith('soul_') ? 1 : 3;
    if (this.time - this.absorbAt < 0.15 && priority <= this.absorbPriority) return;
    this.absorbAt = this.time;
    this.absorbPriority = priority;
    this.absorbDirection = Math.atan2(-dy, -dx);
    this.light.tint = ART[kind][2];
    this.light.visible = true;
    for (const s of this.sparks) {
      s.tint = this.light.tint;
      s.visible = !this.reduceShake;
    }
  }

  private drawAbsorption(x: number, y: number) {
    if (!this.light.visible) return;
    const t = (this.time - this.absorbAt) / 0.25;
    if (t >= 1) {
      this.light.visible = false;
      for (const s of this.sparks) s.visible = false;
      return;
    }
    this.light.position.set(x, y + 12);
    this.light.alpha = (1 - t) * (this.reduceFlash ? 0.16 : 0.46);
    if (this.reduceShake) return;
    const r = 17 + 42 * (1 - t) ** 2;
    for (let i = 0; i < this.sparks.length; i++) {
      const s = this.sparks[i];
      const a = this.absorbDirection + (i * Math.PI) / 3 + t * 0.53;
      s.position.set(x + Math.cos(a) * r, y + 12 + Math.sin(a) * r * 0.47);
      s.rotation = a;
      s.width = 18 - 13 * t;
      s.height = 5;
      s.alpha = (1 - t) * (this.reduceFlash ? 0.28 : 0.93);
    }
  }

  update(
    dt: number,
    playerX: number,
    playerY: number,
    pickupRadius: number,
    callbacks: {
      onXp: (amount: number) => void;
      onCoin: (amount: number) => void;
      onHealRice: () => void;
      onMagnetBanner: () => void;
      onShockwaveBell: () => void;
      onFireWine: () => void;
      onChest: () => void;
    },
  ): void {
    this.time += dt;
    let xp = 0,
      chests = 0;
    for (let i = this.activePickups.length - 1; i >= 0; i--) {
      const p = this.activePickups[i];
      const dx = playerX - p.x,
        dy = playerY - p.y;
      const visible = Math.abs(dx) < 1380 && Math.abs(dy) < 840;
      if (p.sprite.visible !== visible) p.sprite.visible = p.glow.visible = visible;
      if (!visible && !p.magnetized) continue;
      let dist = Math.sqrt(dx * dx + dy * dy);
      if (!p.magnetized && p.kind !== 'chest' && dist <= pickupRadius) this.magnetize(p, 240);
      if (p.magnetized && dist > 1) {
        if (!p.flightLength) p.flightLength = dist;
        // The longest return path may start many screens away. Accelerate
        // distant souls so an invocation never takes a minute to arrive.
        p.speed = Math.max(Math.min(820, p.speed + 950 * dt), dist * 1.3);
        const step = Math.min(dist, p.speed * dt);
        p.x += (dx / dist) * step;
        p.y += (dy / dist) * step;
        dist -= step;
      }
      if (dist <= (p.kind === 'chest' ? 30 : 20)) {
        const kind = p.kind;
        const val = p.value;
        const count = p.count;
        this.absorb(kind, dx, dy);
        this.unindex(p);
        if (kind === 'chest') this.chestMarkers.delete(p);
        p.active = p.sprite.visible = p.glow.visible = false;
        this.pool.release(p);
        const last = this.activePickups.pop()!;
        if (last !== p) this.activePickups[i] = last;

        if (kind.startsWith('soul_')) xp += val;
        else if (kind === 'coin') {
          for (let n = 0; n < count; n++) callbacks.onCoin(val / count);
        } else if (kind === 'rice') callbacks.onHealRice();
        else if (kind === 'banner') callbacks.onMagnetBanner();
        else if (kind === 'bell') callbacks.onShockwaveBell();
        else if (kind === 'wine') callbacks.onFireWine();
        else if (kind === 'chest') chests++;
      } else if (visible && p.magnetized) {
        this.drawDrop(p, playerX - p.x, playerY - p.y, dist);
      } else if (visible) {
        p.bobPhase += dt * 3.2;
        const bob = this.reduceShake ? 0 : Math.sin(p.bobPhase);
        const age = this.time - p.bornAt;
        const rise = !this.reduceShake && age < 0.23 ? Math.sin((age * Math.PI) / 0.23) * 7 : 0;
        p.glow.position.set(p.x, p.y + 2);
        if (p.kind === 'chest' && !this.reduceFlash) p.glow.alpha = 0.64 + 0.2 * bob;
        p.sprite.position.set(p.x, p.y + 1.7 * bob - rise);
      }
    }
    this.drawAbsorption(playerX, playerY);
    // XP is awarded before emitting chest requests, regardless of pool order.
    if (xp > 0) callbacks.onXp(xp);
    for (let i = 0; i < chests; i++) callbacks.onChest();
  }

  getChestCompassTargets(): CompassTarget[] {
    const out: CompassTarget[] = [];
    for (const p of this.chestMarkers) {
      out.push({ label: '道坛宝箱', x: p.x, y: p.y, color: '#ffcd72' });
    }
    return out;
  }
}
