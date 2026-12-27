import { Container, Graphics, Sprite } from 'pixi.js';
import { NightHazards, type PlayerHit } from '../world/NightHazards';
import { softLight } from '../world/lighting';
import type { RegionId } from '../world/regions';
import type { PixelBaker } from '../art/PixelBaker';
import { ENEMIES, type EnemyDef, type EnemyId } from '../config/enemies';
import { ObjectPool } from '../core/ObjectPool';
import type { SpatialHash } from '../core/SpatialHash';

export interface EnemyInstance {
  def: EnemyDef;
  spawnId: number;
  staggerTimer: number;
  airborne: boolean;
  animLift: number;
  shadow: Sprite;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  radius: number;
  active: boolean;
  isEliteSteleGuardian: boolean;
  knockVx: number;
  knockVy: number;
  animTimer: number;
  hitFlashTimer: number;
  flashCooldown: number;
  recoil: number;
  recoilX: number;
  recoilY: number;
  contactX: number;
  contactY: number;
  contactFrame: number;
  heavy: boolean;
  aiTimer: number;
  hopState: number; // for qing_jiangshi
  flockVx: number;
  flockVy: number;
  slowTimer: number;
  slowFactor: number;
  burnTimer: number;
  burnDps: number;
  burnAccum: number;
  sprite: Sprite;
}

interface EnemyBullet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  radius: number;
  life: number;
  color: number;
  active: boolean;
}

interface PoisonPuddle {
  x: number;
  y: number;
  radius: number;
  damagePerSec: number;
  life: number;
}

interface Ash {
  sprite: Sprite;
  age: number;
  lifetime: number;
  vx: number;
  vy: number;
  spin: number;
}

interface Remnant {
  sprite: Sprite;
  age: number;
  duration: number;
  travelX: number;
  travelY: number;
  x: number;
  y: number;
  major: boolean;
}

export class EnemyManager {
  readonly hazardContainer = new Container();
  readonly enemyContainer = new Container();
  readonly warningContainer = new Container();
  readonly bulletGraphic = new Graphics();
  readonly hazardGraphic = new Graphics();

  private readonly baker: PixelBaker;
  private readonly spatial: SpatialHash<EnemyInstance>;
  private readonly pool: ObjectPool<EnemyInstance>;
  readonly activeEnemies: EnemyInstance[] = [];
  private readonly bullets: EnemyBullet[] = [];
  private readonly puddles: PoisonPuddle[] = [];
  private readonly neighborScratch: EnemyInstance[] = [];

  private readonly threats: NightHazards;
  private readonly actors = new Container();
  private readonly guardians = new Container();
  private readonly guardianMarks = new Graphics();
  private readonly shadows = new Container();
  private readonly embers = new Container();
  private readonly ash: Ash[] = [];
  private readonly remnants: Remnant[] = [];
  private ashCursor = 0;
  private serial = 0;
  private halfW = 640;
  private halfH = 360;
  reducedFlashes = false;
  reduceShake = false;
  paperDashEnabled = false;
  private playerHurtTick = 0;
  private puddleDamageTick = 0;
  readonly killsByEnemy: Partial<Record<EnemyId, number>> = {};
  totalRunKills = 0;

  constructor(baker: PixelBaker, spatial: SpatialHash<EnemyInstance>) {
    this.baker = baker;
    this.spatial = spatial;
    this.threats = new NightHazards(this.baker);
    this.hazardContainer.addChild(this.shadows, this.hazardGraphic, this.guardianMarks);
    this.enemyContainer.addChild(this.actors, this.guardians, this.embers);
    this.warningContainer.addChild(this.bulletGraphic, this.threats.container);
    for (let i = 0; i < 22; i++) {
      const sprite = new Sprite();
      sprite.anchor.set(0.5, 0.66);
      sprite.visible = false;
      this.embers.addChild(sprite);
      this.remnants.push({ sprite, age: 0, duration: 0, x: 0, y: 0, travelX: 0, travelY: 0, major: false });
    }
    for (let i = 0; i < 166; i++) {
      const sprite = softLight(0xffda95, 8, 4, 0.84);
      sprite.visible = false;
      this.embers.addChild(sprite);
      this.ash.push({ sprite, age: 0, lifetime: 0, vx: 0, vy: 0, spin: 0 });
    }

    this.pool = new ObjectPool<EnemyInstance>(() => {
      const sprite = new Sprite(this.baker.getTexture('enemy_wandering_soul', 0));
      sprite.anchor.set(0.5, 0.66);
      sprite.visible = false;
      this.actors.addChild(sprite);
      const shadow = softLight(0x03070b, 42, 16, 0.76);
      shadow.visible = false;
      this.shadows.addChild(shadow);
      return {
        shadow,
        spawnId: 0,
        airborne: false,
        animLift: 0,
        staggerTimer: 0,
        def: ENEMIES.wandering_soul,
        x: 0,
        y: 0,
        hp: 10,
        maxHp: 10,
        radius: 12,
        active: false,
        isEliteSteleGuardian: false,
        knockVx: 0,
        knockVy: 0,
        animTimer: 0,
        hitFlashTimer: 0,
        flashCooldown: 0,
        recoil: 0,
        recoilX: 0,
        recoilY: 0,
        contactX: 0,
        contactY: 0,
        contactFrame: 0,
        heavy: false,
        aiTimer: 0,
        hopState: 0,
        flockVx: 0,
        flockVy: 0,
        slowTimer: 0,
        slowFactor: 1,
        burnTimer: 0,
        burnDps: 0,
        burnAccum: 0,
        sprite,
      };
    }, 300);
  }

  reset(): void {
    this.clearEverythingForDawn();
    this.playerHurtTick = 0;
    this.puddleDamageTick = 0;
    this.totalRunKills = 0;
    for (const k of Object.keys(this.killsByEnemy) as EnemyId[]) {
      delete this.killsByEnemy[k];
    }
  }

  setView(halfW: number, halfH: number): void {
    this.halfW = halfW;
    this.halfH = halfH;
  }

  startAmbush(id: EnemyId, x: number, y: number, count: number, radius: number, hp: number): void {
    this.threats.ambush(id, x, y, count, radius, (enemy, sx, sy) => this.spawnEnemy(enemy, sx, sy, hp));
  }

  startProcession(region: RegionId, x: number, y: number, watch: number): void {
    if (region === 'village') {
      this.startAmbush('paper_boy', x, y, 10 + watch * 2, 265, 0.86 + watch * 0.19);
    } else {
      const angle = Math.floor(Math.random() * 4) * Math.PI * 0.5;
      this.threats.lanes(region === 'town' ? 'ribbon' : 'charge', x, y, angle, 6 + watch * 2);
    }
  }

  spawnEnemy(
    enemyId: EnemyId,
    x: number,
    y: number,
    hpMultiplier = 1,
    options?: { flockDirX?: number; flockDirY?: number; isSteleGuardian?: boolean },
  ): EnemyInstance {
    const def = ENEMIES[enemyId];
    const inst = this.pool.acquire();
    inst.def = def;
    inst.spawnId = ++this.serial;
    inst.staggerTimer = options?.isSteleGuardian ? 0.85 : 0;
    inst.airborne = false;
    inst.animLift = 0;
    inst.shadow.visible = true;
    inst.x = x;
    inst.y = y;
    const eliteMult = options?.isSteleGuardian ? 5.5 : 1;
    inst.maxHp = Math.round(def.hp * hpMultiplier * eliteMult);
    inst.hp = inst.maxHp;
    inst.radius = def.radius * (options?.isSteleGuardian ? 1.25 : 1);
    inst.active = true;
    inst.isEliteSteleGuardian = Boolean(options?.isSteleGuardian);
    inst.knockVx = 0;
    inst.knockVy = 0;
    inst.animTimer = Math.random() * 2;
    inst.hitFlashTimer = 0;
    inst.flashCooldown = 0;
    inst.recoil = inst.recoilX = inst.recoilY = 0;
    inst.heavy = false;
    inst.contactFrame = 0;
    inst.sprite.rotation = 0;
    inst.aiTimer = 1.3 + Math.random() * 1.3;
    inst.hopState = Math.random() * 0.8;
    inst.flockVx = options?.flockDirX ?? 0;
    inst.flockVy = options?.flockDirY ?? 0;
    inst.slowTimer = 0;
    inst.slowFactor = 1;
    inst.burnTimer = 0;
    inst.burnDps = 0;
    inst.burnAccum = 0;

    inst.sprite.texture = this.baker.getTexture(def.spriteKey, 0);
    const layer = def.isBoss || options?.isSteleGuardian ? this.guardians : this.actors;
    if (inst.sprite.parent !== layer) layer.addChild(inst.sprite);
    const scale = this.height(inst) / inst.sprite.texture.height;
    inst.shadow.width = inst.radius * 3.7;
    inst.shadow.height = inst.radius * 1.35;
    inst.shadow.position.set(x, y + inst.radius);
    inst.sprite.scale.set(scale, scale);
    inst.sprite.tint = options?.isSteleGuardian ? 0xff9482 : 0xffffff;
    inst.sprite.alpha = 1;
    inst.sprite.position.set(x, y);
    inst.sprite.visible = true;

    this.activeEnemies.push(inst);
    return inst;
  }

  private height(e: EnemyInstance): number {
    return (
      (e.def.isBoss ? 40 : e.def.behavior === 'flock' ? 17 : 23) *
      e.def.scale *
      (e.isEliteSteleGuardian ? 1.35 : 1)
    );
  }

  getActiveBoss(): EnemyInstance | null {
    let boss: EnemyInstance | null = null;
    for (const e of this.activeEnemies) {
      if (e.active && e.def.isBoss && (!boss || e.def.watchIntro > boss.def.watchIntro)) boss = e;
    }
    return boss;
  }

  damageEnemy(
    enemy: EnemyInstance,
    amount: number,
    knockDirX: number,
    knockDirY: number,
    knockForce: number,
    effects?: {
      slowPct?: number;
      burnDps?: number;
      executeBelowRatio?: number;
      critical?: boolean;
      heavy?: boolean;
    },
    onKilled?: (e: EnemyInstance) => void,
  ): number {
    if (!enemy.active) return 0;

    let finalDmg = Math.max(1, Math.round(amount));
    if (
      effects?.executeBelowRatio &&
      !enemy.def.isBoss &&
      !enemy.isEliteSteleGuardian &&
      (enemy.hp - finalDmg) / enemy.maxHp <= effects.executeBelowRatio
    ) {
      finalDmg = enemy.hp;
    }

    const dealt = Math.min(enemy.hp, finalDmg);
    enemy.hp -= finalDmg;
    const heavy = !!effects?.heavy || !!effects?.critical || dealt >= enemy.maxHp * 0.42;
    if (
      enemy.sprite.visible &&
      (enemy.flashCooldown <= 0 || enemy.hp <= 0 || (heavy && !enemy.heavy && enemy.flashCooldown < 0.065))
    ) {
      const sign = knockForce < 0 ? -1 : 1;
      enemy.hitFlashTimer = heavy ? 0.054 : 0.039;
      enemy.flashCooldown = enemy.def.isBoss ? 0.2 : 0.137;
      enemy.recoil = heavy ? 0.185 : 0.137;
      enemy.recoilX = knockDirX * sign;
      enemy.recoilY = knockDirY * sign;
      enemy.contactX = enemy.sprite.x;
      enemy.contactY = enemy.sprite.y;
      enemy.heavy = heavy;
      enemy.contactFrame = this.frameOf(enemy);
      if (!this.reducedFlashes && enemy.hp > 0) {
        enemy.sprite.texture = this.baker.getWhiteTexture(enemy.def.spriteKey, enemy.contactFrame);
      }
    }

    const resist = enemy.def.knockbackResist;
    if (resist < 1 && knockForce !== 0) {
      const effForce = knockForce * (1 - resist) * 7.5;
      enemy.knockVx += knockDirX * effForce;
      enemy.knockVy += knockDirY * effForce;
    }

    if (effects?.slowPct && effects.slowPct > 0) {
      enemy.slowTimer = 1.6;
      enemy.slowFactor = Math.min(enemy.slowFactor, 1 - effects.slowPct);
    }
    if (effects?.burnDps && effects.burnDps > 0) {
      enemy.burnTimer = 2.5;
      enemy.burnDps = Math.max(enemy.burnDps, effects.burnDps);
    }

    if (enemy.hp <= 0) {
      this.killEnemy(enemy, onKilled);
    }
    return dealt;
  }

  clearAllNormalEnemies(onKilled: (e: EnemyInstance) => void): void {
    for (let i = this.activeEnemies.length - 1; i >= 0; i--) {
      const e = this.activeEnemies[i];
      if (!e.active || e.def.isBoss || e.isEliteSteleGuardian) continue;
      this.killEnemy(e, onKilled);
    }
  }

  clearEverythingForDawn(): void {
    this.threats.clear();
    this.spatial.clear();
    this.guardianMarks.clear();
    for (const particle of this.ash) particle.sprite.visible = false;
    for (const p of this.remnants) p.sprite.visible = false;
    for (const e of this.activeEnemies) {
      e.active = false;
      e.sprite.visible = e.shadow.visible = false;
      this.pool.release(e);
    }
    this.activeEnemies.length = 0;
    this.bullets.length = 0;
    this.puddles.length = 0;
    this.bulletGraphic.clear();
    this.hazardGraphic.clear();
  }

  private killEnemy(enemy: EnemyInstance, onKilled?: (e: EnemyInstance) => void): void {
    if (!enemy.active) return;
    enemy.active = false;
    if (enemy.sprite.visible) this.releaseSpirit(enemy);
    enemy.sprite.visible = enemy.shadow.visible = false;

    this.totalRunKills += 1;
    this.killsByEnemy[enemy.def.id] = (this.killsByEnemy[enemy.def.id] ?? 0) + 1;

    if (enemy.def.behavior === 'poison_death' || enemy.def.id === 'boss_green_jiangshi') {
      this.puddles.push({
        x: enemy.x,
        y: enemy.y,
        radius: enemy.def.isBoss ? 72 : 42,
        damagePerSec: 12,
        life: 4.5,
      });
    }

    onKilled?.(enemy);
  }

  // A spent ghost burns away into a few cold embers. Keep the same upper
  // bound on sprites even when a bell clears a whole screen simultaneously.
  private releaseSpirit(e: EnemyInstance): void {
    // Decouple the last drawn pose from the pooled enemy: damage, loot, spatial
    // queries and new spawns all resolve immediately, including a whole-screen clear.
    const major = e.def.isBoss || e.isEliteSteleGuardian;
    const ghost =
      this.remnants.find((p) => !p.sprite.visible) ?? (major ? this.remnants.find((p) => !p.major) : undefined);
    if (ghost) {
      const s = ghost.sprite;
      s.texture = this.baker.getTexture(e.def.spriteKey, this.frameOf(e));
      s.scale.copyFrom(e.sprite.scale);
      s.position.copyFrom(e.sprite.position);
      s.visible = true;
      s.rotation = 0;
      s.tint = major ? 0xffcb87 : 0xb0dacd;
      s.alpha = this.reducedFlashes ? 0.76 : 0.96;
      ghost.age = 0;
      ghost.duration = major ? 0.38 : 0.215;
      ghost.x = s.x;
      ghost.y = s.y;
      const travel = this.reduceShake ? 0 : major ? 14 : 10;
      ghost.travelX = e.recoilX * travel;
      ghost.travelY = e.recoilY * travel - (major ? 16 : 6);
      ghost.major = major;
    }
    const count = e.def.isBoss ? 32 : e.isEliteSteleGuardian ? 14 : 5;
    const tint =
      e.def.isBoss || e.isEliteSteleGuardian ? 0xffae62 : e.def.id === 'paper_boy' ? 0xffddac : 0x8ddbcc;
    for (let i = 0; i < count; i++) {
      const ash = this.ash[this.ashCursor++ % this.ash.length];
      const angle = (i * Math.PI * 2) / count + e.animTimer;
      const speed = e.radius * (2.3 + 1.9 * Math.sin(i * 1.8));
      ash.age = 0;
      ash.lifetime = (e.def.isBoss ? 0.85 : 0.38) + Math.cos(angle) * 0.1;
      ash.vx = Math.cos(angle) * speed;
      ash.vy = Math.sin(angle) * speed - 44;
      ash.spin = speed / 21;
      const s = ash.sprite;
      s.position.set(e.x + Math.cos(angle) * e.radius, e.y + Math.sin(angle) * e.radius);
      s.rotation = angle;
      s.alpha = 0.79;
      s.tint = tint;
      s.width = 8 + (i % 3) * 3;
      s.height = 4;
      s.visible = true;
    }
  }

  private updateAsh(dt: number): void {
    for (const p of this.remnants) {
      const s = p.sprite;
      if (!s.visible) continue;
      p.age += dt;
      if (p.age >= p.duration) {
        s.visible = false;
        continue;
      }
      const t = Math.max(0, (p.age / p.duration - 0.19) / 0.81);
      const drift = 1 - (1 - t) ** 2;
      s.position.set(p.x + p.travelX * drift, p.y + p.travelY * drift);
      s.rotation = p.travelX * 0.016 * drift;
      s.alpha = (this.reducedFlashes ? 0.76 : 0.96) * (1 - t) ** 1.36;
    }
    for (const p of this.ash) {
      const s = p.sprite;
      if (!s.visible) continue;
      p.age += dt;
      if (p.age >= p.lifetime) {
        s.visible = false;
        continue;
      }
      s.x += p.vx * dt;
      s.y += p.vy * dt;
      p.vy += 84 * dt;
      s.rotation += p.spin * dt;
      s.alpha = (1 - p.age / p.lifetime) * 0.79;
    }
  }

  private frameOf(e: EnemyInstance): number {
    return e.def.behavior === 'hop' ? (e.hopState >= 0.32 ? 1 : 0) : Math.floor(e.animTimer);
  }

  private fireBullet(
    x: number,
    y: number,
    tx: number,
    ty: number,
    speed: number,
    damage: number,
    color: number,
  ): void {
    const dx = tx - x;
    const dy = ty - y;
    const d = Math.hypot(dx, dy) || 1;
    this.bullets.push({
      x,
      y,
      vx: (dx / d) * speed,
      vy: (dy / d) * speed,
      damage,
      radius: 6,
      life: 3.4,
      color,
      active: true,
    });
  }

  update(
    dt: number,
    playerX: number,
    playerY: number,
    playerRadius: number,
    callbacks: {
      onPlayerHit: PlayerHit;
      onEnemyKilled: (e: EnemyInstance) => void;
      onBossSummon: (enemyId: EnemyId, x: number, y: number) => void;
      onDangerCue?: () => void;
    },
  ): void {
    this.updateAsh(dt);
    this.guardianMarks.clear();
    this.threats.update(dt, playerX, playerY, playerRadius, callbacks.onPlayerHit, callbacks.onDangerCue);
    this.spatial.clear();
    const farSq = (Math.hypot(this.halfW, this.halfH) + 420) ** 2;
    const damp = Math.pow(0.001, dt);
    for (let i = this.activeEnemies.length - 1; i >= 0; i--) {
      const e = this.activeEnemies[i];
      if (
        e.active &&
        !e.def.isBoss &&
        !e.isEliteSteleGuardian &&
        (playerX - e.x) ** 2 + (playerY - e.y) ** 2 > farSq
      ) {
        if (e.def.behavior === 'flock') {
          e.active = false;
        } else {
          const angle = Math.random() * Math.PI * 2;
          const nx = Math.cos(angle),
            ny = Math.sin(angle);
          const distance = Math.min((this.halfW + 85) / Math.abs(nx), (this.halfH + 85) / Math.abs(ny));
          e.x = playerX + nx * distance;
          e.y = playerY + ny * distance;
        }
      }
      if (!e.active) {
        e.sprite.visible = e.shadow.visible = false;
        this.pool.release(e);
        const last = this.activeEnemies.pop()!;
        if (last !== e) this.activeEnemies[i] = last;
      } else {
        this.spatial.insert(e);
      }
    }

    this.playerHurtTick = Math.max(0, this.playerHurtTick - dt);
    this.puddleDamageTick = Math.max(0, this.puddleDamageTick - dt);

    // Update each active monster
    for (let i = this.activeEnemies.length - 1; i >= 0; i--) {
      const e = this.activeEnemies[i];
      if (!e.active) continue;

      // Burn DoT (from 木生火)
      if (e.burnTimer > 0) {
        e.burnTimer = Math.max(0, e.burnTimer - dt);
        e.burnAccum += e.burnDps * dt;
        if (e.burnAccum >= 4) {
          const tick = Math.floor(e.burnAccum);
          e.burnAccum -= tick;
          this.damageEnemy(e, tick, 0, 0, 0, undefined, callbacks.onEnemyKilled);
          if (!e.active) continue;
        }
        if (e.burnTimer <= 0) e.burnDps = e.burnAccum = 0;
      }

      if (e.slowTimer > 0) {
        e.slowTimer = Math.max(0, e.slowTimer - dt);
        if (e.slowTimer === 0) e.slowFactor = 1;
      }

      const dx = playerX - e.x;
      const dy = playerY - e.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;

      const speed = e.def.speed * e.slowFactor;
      const stunned = e.staggerTimer > 0;
      if (stunned) e.staggerTimer = Math.max(0, e.staggerTimer - dt);
      let moveVx = nx * speed;
      let moveVy = ny * speed;
      let hopYOffset = 0;

      if (stunned || e.airborne) {
        moveVx = moveVy = 0;
        if (stunned && e.def.behavior === 'swarm_dash') e.aiTimer = 1.9;
      } else
        switch (e.def.behavior) {
          case 'swarm_dash': {
            e.aiTimer -= dt;
            const sway = Math.sin(e.animTimer * 1.5) * 0.42;
            moveVx = (nx - ny * sway) * speed;
            moveVy = (ny + nx * sway) * speed;
            if (this.paperDashEnabled && e.aiTimer <= 0 && dist < 164) {
              e.aiTimer = 3.5;
              e.flockVx = nx;
              e.flockVy = ny;
            }
            if (e.aiTimer > 3.14) {
              moveVx = moveVy = 0;
            } else if (e.aiTimer > 2.78) {
              moveVx = e.flockVx * speed * 2.05;
              moveVy = e.flockVy * speed * 2.05;
            }
            break;
          }
          case 'hop': {
            // 清朝跳尸：蓄力停顿 -> 猛跳突进
            e.hopState = (e.hopState + dt) % 0.85;
            if (e.hopState < 0.32) {
              moveVx = 0;
              moveVy = 0;
            } else {
              const phase = (e.hopState - 0.32) / 0.53;
              moveVx = nx * speed * 1.95;
              moveVy = ny * speed * 1.95;
              hopYOffset = -Math.sin(phase * Math.PI) * 10;
            }
            break;
          }
          case 'ranged': {
            if (dist < 225) {
              moveVx = -nx * speed * 0.45;
              moveVy = -ny * speed * 0.45;
            } else if (dist < 285) {
              moveVx = -ny * speed * 0.4;
              moveVy = nx * speed * 0.4;
            }
            e.aiTimer -= dt;
            if (e.aiTimer <= 0 && dist < 440 && this.bullets.length < 24) {
              e.aiTimer = 3.9;
              this.fireBullet(e.x, e.y, playerX, playerY, 205, e.def.damage, 0x2de2b3);
            }
            break;
          }
          case 'flock': {
            moveVx = e.flockVx * speed;
            moveVy = e.flockVy * speed;
            break;
          }
          case 'blink': {
            e.aiTimer -= dt;
            if (e.aiTimer <= 0 && dist > 192 && dist < 420) {
              e.aiTimer = 3.8;
              e.x += nx * 105 + (Math.random() - 0.5) * 40;
              e.y += ny * 105 + (Math.random() - 0.5) * 40;
            }
            break;
          }
          case 'boss': {
            // Keep guardians in pursuit across regions, without teleporting them onto the player.
            if (dist > 470) {
              const chase = Math.min(345, speed + (dist - 470) * 1.55);
              moveVx = nx * chase;
              moveVy = ny * chase;
            }
            e.aiTimer -= dt;
            if (e.aiTimer <= 0 && dist <= 600) {
              e.aiTimer = e.def.id === 'boss_drought_demon' ? (e.hp < e.maxHp * 0.4 ? 4.2 : 5.1) : 5.75;
              const angle = Math.atan2(ny, nx);
              switch (e.def.id) {
                case 'boss_paper_general':
                  this.threats.ambush('paper_boy', playerX, playerY, 16, 246, callbacks.onBossSummon, e);
                  break;
                case 'boss_ghost_bride':
                  this.threats.lanes(
                    'ribbon',
                    playerX,
                    playerY,
                    (Math.round((angle * 2) / Math.PI) * Math.PI) / 2,
                    19,
                    e,
                  );
                  break;
                case 'boss_green_jiangshi':
                  this.threats.leap(e, playerX, playerY);
                  moveVx = moveVy = 0;
                  break;
                case 'boss_tomb_general':
                  this.threats.lanes('charge', playerX, playerY, angle, 26, e);
                  break;
                case 'boss_drought_demon':
                  this.threats.lanes('fissure', playerX, playerY, angle, 32, e);
                  break;
              }
            }
            break;
          }
          default:
            break;
        }

      // Soft neighbor separation to avoid all monsters collapsing onto 1 pixel
      if (e.def.behavior !== 'flock' && !e.airborne && !stunned) {
        const neighbors = this.spatial.queryRadius(e.x, e.y, e.radius * 1.3, this.neighborScratch);
        let sepX = 0;
        let sepY = 0;
        const cap = Math.min(6, neighbors.length);
        for (let n = 0; n < cap; n++) {
          const other = neighbors[n];
          if (other === e || other.airborne) continue;
          const sdx = e.x - other.x;
          const sdy = e.y - other.y;
          const sdSq = sdx * sdx + sdy * sdy;
          const minR = e.radius + other.radius;
          if (sdSq > 0.01 && sdSq < minR * minR) {
            const sd = Math.sqrt(sdSq);
            const push = ((minR - sd) / minR) * 75;
            sepX += (sdx / sd) * push;
            sepY += (sdy / sd) * push;
          }
        }
        moveVx += sepX;
        moveVy += sepY;
      }

      if (!e.airborne) {
        e.x += (moveVx + e.knockVx) * dt;
        e.y += (moveVy + e.knockVy) * dt;
      }
      e.knockVx *= damp;
      e.knockVy *= damp;

      if (
        !e.airborne &&
        !stunned &&
        this.playerHurtTick <= 0 &&
        (e.x - playerX) ** 2 + (e.y - playerY) ** 2 <= (e.radius + playerRadius) ** 2
      ) {
        this.playerHurtTick = 0.28;
        callbacks.onPlayerHit(e.def.damage, e.x, e.y, e.def.name);
      }

      e.animTimer += dt * (stunned ? 0 : 5.5);
      e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      e.flashCooldown = Math.max(0, e.flashCooldown - dt);
      e.recoil = Math.max(0, e.recoil - dt);
      const visible = Math.abs(dx) < this.halfW + 134 && Math.abs(dy) < this.halfH + 265;
      e.sprite.visible = e.shadow.visible = visible;
      if (!visible) continue;
      const frame = e.hitFlashTimer > 0 ? e.contactFrame : this.frameOf(e);
      const flash = e.hitFlashTimer > 0 && !this.reducedFlashes;
      e.sprite.texture = flash
        ? this.baker.getWhiteTexture(e.def.spriteKey, frame)
        : this.baker.getTexture(e.def.spriteKey, frame);
      e.sprite.tint = e.isEliteSteleGuardian
        ? 0xffb594
        : stunned
          ? 0x91cce5
          : e.def.behavior === 'swarm_dash' && e.aiTimer > 3.14
            ? 0xff8064
            : e.burnTimer > 0
              ? 0xffb680
              : e.slowTimer > 0
                ? 0x96e7ff
                : 0xffffff;
      const height = this.height(e);
      const scale = height / e.sprite.texture.height;
      // The enemy atlas faces left, including soldiers and the bridal entourage.
      const heading = e.def.behavior === 'flock' ? e.flockVx * speed : dx;
      const facing = Math.abs(heading) > 3 ? (heading < 0 ? 1 : -1) : Math.sign(e.sprite.scale.x);
      e.sprite.scale.set(scale * facing, scale);
      if (e.def.id === 'wandering_soul' || e.def.behavior === 'ranged' || e.def.behavior === 'flock') {
        hopYOffset -= 5 + 3 * Math.sin(e.animTimer);
      }
      e.shadow.position.set(e.x, e.y + height * 0.3);
      e.sprite.position.set(e.x, e.y + hopYOffset - e.animLift);
      e.sprite.rotation = 0;
      if (e.recoil > 0 && !e.airborne && !this.reduceShake) {
        // Hold just the artwork on contact for 1–3 frames. Simulation, aim and
        // attack clocks advance normally. Limit separation on a fast charge.
        const u = 1 - e.recoil / (e.heavy ? 0.185 : 0.137);
        const settle = Math.max(0, (u - 0.25) / 0.75);
        const weight = (e.def.isBoss ? 0.38 : e.isEliteSteleGuardian ? 0.65 : 1) * (e.heavy ? 1 : 0.72);
        const wave = Math.sin(settle * Math.PI * 1.36) * (1 - settle) * weight;
        const lock = Math.max(0, 1 - settle * 3);
        const sx = e.sprite.x,
          sy = e.sprite.y;
        e.sprite.x += Math.max(-6, Math.min(6, e.contactX - sx)) * lock + e.recoilX * wave * 7;
        e.sprite.y += Math.max(-6, Math.min(6, e.contactY - sy)) * lock + (e.recoilY * 6 - 2) * wave;
        e.sprite.rotation = e.recoilX * 0.21 * wave;
      }
      if (e.def.isBoss || e.isEliteSteleGuardian) {
        const y = e.y + height * 0.27;
        const w = e.radius * 1.7,
          h = w * 0.48;
        this.guardianMarks
          .ellipse(e.x, y, w, h)
          .fill({ color: 0x901c13, alpha: 0.26 })
          .stroke({ color: 0xfd7637, width: 1.8, alpha: 0.75 })
          .ellipse(e.x, y, w - 4, h - 3)
          .stroke({ color: 0xffcc88, width: 1, alpha: 0.57 });
        if (e.isEliteSteleGuardian) {
          this.guardianMarks
            .rect(e.x - w, y + h + 2, 2 * w, 5)
            .fill(0x281111)
            .rect(e.x - w + 1, y + h + 3, ((2 * w - 2) * e.hp) / e.maxHp, 3)
            .fill(0xe08353);
        }
      }
    }

    // Weapons query the post-movement hash. A fast dash can cross a bucket
    // boundary in one tick, which used to lose hits immediately after a lunge.
    this.spatial.clear();
    for (const e of this.activeEnemies) {
      if (e.active && !e.airborne) this.spatial.insert(e);
    }

    // Update enemy projectiles
    this.bulletGraphic.clear();
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      b.life -= dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.life <= 0) {
        this.bullets.splice(i, 1);
        continue;
      }
      if (Math.hypot(b.x - playerX, b.y - playerY) <= b.radius + playerRadius) {
        callbacks.onPlayerHit(b.damage, b.x - b.vx * 0.15, b.y - b.vy * 0.15, '鬼灯冥火');
        this.bullets.splice(i, 1);
        continue;
      }
      this.bulletGraphic
        .moveTo(b.x - b.vx * 0.07, b.y - b.vy * 0.07)
        .lineTo(b.x, b.y)
        .stroke({ color: b.color, width: b.radius * 1.4, alpha: 0.45 })
        .circle(b.x, b.y, b.radius)
        .fill({ color: b.color, alpha: 0.92 })
        .circle(b.x, b.y, b.radius * 0.5)
        .fill({ color: 0xffffff, alpha: 0.9 });
    }

    // Update poison puddles
    this.hazardGraphic.clear();
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const p = this.puddles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.puddles.splice(i, 1);
        continue;
      }
      const alpha = Math.min(0.38, p.life * 0.16);
      this.hazardGraphic
        .circle(p.x, p.y, p.radius)
        .fill({ color: 0x3bd16f, alpha })
        .stroke({ color: 0x8dffad, width: 1.5, alpha: alpha * 1.4 });

      if (this.puddleDamageTick <= 0 && Math.hypot(playerX - p.x, playerY - p.y) <= p.radius + playerRadius) {
        this.puddleDamageTick = 0.5;
        callbacks.onPlayerHit(Math.round(p.damagePerSec * 0.5), p.x, p.y, '地面毒沼');
      }
    }
  }
}
