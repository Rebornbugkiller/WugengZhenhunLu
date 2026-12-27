import { Container, Graphics, Sprite } from 'pixi.js';
import type { PixelBaker } from '../art/PixelBaker';
import type { InfiniteMap } from './InfiniteMap';
import { softLight } from './lighting';
import { REGIONS, regionAt, type Region, type RegionId } from './regions';

export interface BreakableProp {
  x: number;
  y: number;
  hp: number;
  radius: number;
  kind: 'jar' | 'lantern';
  sprite: Sprite;
  light: Sprite;
  active: boolean;
}

export interface FolkLandmark {
  id: number;
  region: RegionId;
  kind: 'shrine' | 'stele';
  name: string;
  x: number;
  y: number;
  radius: number;
  progress: number;
  completed: boolean;
  sprite: Sprite;
  light: Sprite;
  ringGraphic: Graphics;
}

export interface CompassTarget {
  label: string;
  x: number;
  y: number;
  color: string;
}

function scaleTo(sprite: Sprite, height: number): void {
  sprite.scale.set(height / sprite.texture.height);
}

export class LandmarkManager {
  readonly container = new Container();
  readonly props: BreakableProp[] = [];
  readonly landmarks: FolkLandmark[] = [];
  private readonly clocks = new Map<RegionId, number>();
  private propSpawnTimer = 1;
  private nextLandmarkId = 1;
  private currentRegion = REGIONS[0];
  private elapsed = 0;
  private playerX = 0;
  private playerY = 0;

  constructor(private readonly baker: PixelBaker, private readonly map?: InfiniteMap) {
    this.reset();
  }

  reset(): void {
    for (const child of this.container.removeChildren()) child.destroy();
    this.props.length = 0;
    this.landmarks.length = 0;
    this.clocks.clear();
    this.currentRegion = REGIONS[0];
    this.clocks.set('village', 23);
    this.clocks.set('town', 3);
    this.clocks.set('tomb', 3);
    this.nextLandmarkId = 1;
    this.propSpawnTimer = 1;
    this.playerX = this.playerY = this.elapsed = 0;
  }

  seedInitialProps(x: number, y: number): void {
    this.playerX = x;
    this.playerY = y;
    const region = regionAt(x, y);
    const lamps = region.id === 'town' ? 7 : region.id === 'tomb' ? 3 : 4;
    const offset = Math.floor(Math.random() * 9);
    for (let i = 0; i < 9; i++) {
      const angle = (Math.PI * 2 * i) / 9 + Math.random() * 0.36;
      const dist = 190 + Math.random() * 380;
      const kind = (offset + i * 4) % 9 < lamps ? 'lantern' : 'jar';
      this.spawnPropAt(x + Math.cos(angle) * dist, y + Math.sin(angle) * dist, kind);
    }
  }

  private spawnPropAt(x: number, y: number, initialKind?: BreakableProp['kind']): void {
    // Search around the initial point before dropping a breakable in the world.
    // Preserve the intended radial distribution if the first choice is free.
    for (let n = 0; n < 9; n++) {
      const sx = x + Math.cos(n * 2.4) * n * 20;
      const sy = y + Math.sin(n * 2.4) * n * 20;
      if ((!this.map || this.map.isClearForProp(sx, sy, 24, 36)) &&
          !this.props.some(p => Math.hypot(p.x - sx, p.y - sy) < 95) &&
          !this.landmarks.some(lm => Math.hypot(lm.x - sx, lm.y - sy) < 125) &&
          Math.hypot(sx - this.playerX, sy - this.playerY) > 154) {
        x = sx; y = sy;
        break;
      }
      if (n === 8) return;
    }
    const kind = initialKind ?? (Math.random() < (regionAt(x, y).id === 'town' ? 0.26 : 0.58) ? 'jar' : 'lantern');
    const sprite = new Sprite(this.baker.getTexture(kind === 'jar' ? 'prop_jar' : 'prop_lantern'));
    sprite.anchor.set(0.5, 0.66);
    scaleTo(sprite, kind === 'jar' ? 36 : 50);
    sprite.position.set(x, y);
    const light = kind === 'jar' ? softLight(0x080808, 55, 21, 0.72) : softLight(0xff681a, 148, 110, 0.33);
    light.position.set(x, y + (kind === 'jar' ? 9 : 0));
    this.container.addChild(light, sprite);
    this.props.push({ x, y, hp: 10, radius: 16, kind, sprite, light, active: true });
  }

  private spawnLandmarkNear(region: Region, count: number): FolkLandmark {
    // Choose an inward-facing site. If the player is on a border, never put
    // their first shrine in a different district or on an earlier acolyte's seal.
    const kind = (count + (region.id === 'village' ? 0 : 1)) % 2 === 0 ? 'shrine' : 'stele';
    const direction = Math.atan2(region.y - this.playerY, region.x - this.playerX);
    const offset = Math.random() * 1.8 - 0.9;
    let x = this.playerX, y = this.playerY;
    let bestScore = -Infinity;
    for (let n = 0; n < 30; n++) {
      const angle = direction + offset + n * 2.4;
      const dist = 540 + Math.random() * 200;
      const px = this.playerX + Math.cos(angle) * dist, py = this.playerY + Math.sin(angle) * dist;
      if (regionAt(px, py) !== region) continue;
      const clear = !this.map || this.map.isClearForProp(px, py, 62, 118);
      const score = this.landmarks.reduce((s, lm) => Math.min(s, Math.hypot(lm.x - px, lm.y - py)), 260)
        - (clear ? 0 : 300) - (this.props.some(p => Math.hypot(p.x - px, p.y - py) < 115) ? 90 : 0);
      if (score > bestScore) { x = px; y = py; bestScore = score; }
      if (score === 260) break;
    }
    const ringGraphic = new Graphics();
    const sprite = new Sprite(this.baker.getTexture(kind === 'shrine' ? 'landmark_shrine' : 'landmark_stele'));
    sprite.anchor.set(0.5, 0.87);
    scaleTo(sprite, kind === 'shrine' ? 140 : 116);
    sprite.position.set(x, y);
    const light = softLight(kind === 'shrine' ? 0xffb945 : 0xe84731, 220, 186, 0.45);
    light.position.set(x, y - 20);
    this.container.addChild(light, ringGraphic, sprite);
    const lm: FolkLandmark = {
      id: this.nextLandmarkId++, region: region.id, kind, name: kind === 'shrine' ? '土地庙神龛' : '镇魔古碑',
      x, y, radius: kind === 'shrine' ? 88 : 76, progress: 0, completed: false, sprite, ringGraphic, light,
    };
    this.landmarks.push(lm);
    return lm;
  }

  damagePropsInRadius(
    x: number, y: number, radius: number, damage: number, onDestroyed: (prop: BreakableProp) => void,
    matches?: (prop: BreakableProp) => boolean,
  ): void {
    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i];
      if (!p.active || (p.x - x) ** 2 + (p.y - y) ** 2 > (radius + p.radius) ** 2 || (matches && !matches(p))) continue;
      p.hp -= damage;
      if (p.hp <= 0) {
        this.removeProp(i);
        onDestroyed(p);
      }
    }
  }

  private removeProp(index: number): void {
    const p = this.props[index];
    p.active = false;
    p.sprite.destroy();
    p.light.destroy();
    this.props.splice(index, 1);
  }

  update(
    dt: number, playerX: number, playerY: number, landmarkRateBonus: number,
    callbacks: {
      onShrineBlessed: (lm: FolkLandmark) => void;
      onSteleTriggered: (lm: FolkLandmark) => void;
      onLandmarkSpawned: (lm: FolkLandmark) => void;
    },
  ): void {
    this.playerX = playerX;
    this.playerY = playerY;
    this.elapsed += dt;
    const region = this.currentRegion = regionAt(playerX, playerY);
    for (let i = this.props.length - 1; i >= 0; i--) {
      const p = this.props[i];
      const d = Math.hypot(p.x - playerX, p.y - playerY);
      if (d > 1550) this.removeProp(i);
      else if (p.kind === 'lantern') {
        const flicker = Math.sin(this.elapsed * 5 + p.x) + Math.sin(this.elapsed * 7.5 + p.y);
        p.light.alpha = 0.24 + 0.26 * Math.max(0, 1 - d / 370) + 0.025 * flicker;
      }
    }
    this.propSpawnTimer -= dt;
    if (this.propSpawnTimer <= 0 && this.props.length < 18) {
      this.propSpawnTimer = this.props.length < 6 ? 0.55 : 2.25;
      const angle = Math.random() * Math.PI * 2;
      const dist = 560 + Math.random() * 290;
      this.spawnPropAt(playerX + Math.cos(angle) * dist, playerY + Math.sin(angle) * dist);
    }

    const clock = this.clocks.get(region.id)! - dt * (1 + landmarkRateBonus);
    this.clocks.set(region.id, clock);
    if (clock <= 0) {
      const local = this.landmarks.filter(lm => lm.region === region.id);
      const pending = local.filter(lm => !lm.completed && Math.hypot(lm.x - playerX, lm.y - playerY) < 1580);
      if (pending.length < 2) {
        this.clocks.set(region.id, region.id === 'tomb' ? 55 : 72);
        callbacks.onLandmarkSpawned(this.spawnLandmarkNear(region, local.length));
      }
    }

    for (const lm of this.landmarks) {
      const distance = Math.hypot(playerX - lm.x, playerY - lm.y);
      const inRange = distance <= lm.radius;
      const visible = distance < 1420;
      lm.sprite.visible = visible;
      lm.light.visible = lm.ringGraphic.visible = visible && !lm.completed;
      if (lm.completed) continue;
      if (lm.kind === 'shrine') {
        lm.progress = Math.max(0, Math.min(1, lm.progress + (inRange ? dt / 2.8 : -dt * 0.25)));
      } else if (inRange) lm.progress = 1;
      if (lm.progress >= 1) {
        lm.completed = true;
        lm.sprite.alpha = 0.42;
        lm.light.visible = lm.ringGraphic.visible = false;
        if (lm.kind === 'shrine') callbacks.onShrineBlessed(lm);
        else callbacks.onSteleTriggered(lm);
      } else if (visible) this.drawSeal(lm);
    }
  }

  private drawSeal(lm: FolkLandmark): void {
    const { x, y, radius: r, ringGraphic: g } = lm;
    const color = lm.kind === 'shrine' ? 0xffd487 : 0xff775d;
    lm.light.alpha = 0.35 + Math.sin(this.elapsed * 3) * 0.07;
    g.clear().circle(x, y, r).fill({ color, alpha: 0.07 }).stroke({ color, width: 1.5, alpha: 0.7 })
      .circle(x, y, r - 8).stroke({ color, width: 1, alpha: 0.5 });
    for (let i = 0; i < 8; i++) {
      const t = i * Math.PI / 4 + this.elapsed * 0.18;
      g.arc(x, y, r - 4, t, t + 0.48).stroke({ color, width: 2.5, alpha: 0.76 });
    }
    if (lm.progress > 0) {
      g.arc(x, y, r + 3, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * lm.progress)
        .stroke({ color: 0x8bf5c2, width: 4 });
    }
  }

  getCompassTargets(): CompassTarget[] {
    const out: CompassTarget[] = [];
    const nearby = this.landmarks.filter(lm => lm.region === this.currentRegion.id && !lm.completed)
      .sort((a, b) => Math.hypot(a.x - this.playerX, a.y - this.playerY) - Math.hypot(b.x - this.playerX, b.y - this.playerY));
    for (const lm of nearby.slice(0, 2)) {
      out.push({ label: lm.kind === 'shrine' ? '土地庙' : '镇魔碑', x: lm.x, y: lm.y,
        color: lm.kind === 'shrine' ? '#f2cf84' : '#ff876b' });
    }
    for (const r of REGIONS) {
      if (r !== this.currentRegion) out.push({ label: r.name, x: r.x, y: r.y, color: r.color });
    }
    return out;
  }
}
