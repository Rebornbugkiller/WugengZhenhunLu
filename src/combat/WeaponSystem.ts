import { SpellPainter, MIRROR_ARC, SWORD_ARC, type Mark } from './SpellPainter';
import { ImpactPainter } from './ImpactPainter';
import { Barrage, type Flight } from './Barrage';
import { PASSIVES, PASSIVE_LIST, type PassiveId } from '../config/passives';
import {
  BASE_WEAPON_IDS,
  EVOLUTIONS,
  type EvolutionRecipe,
  type WeaponLevelStats,
  WEAPONS,
  type BaseWeaponId,
  type EvolvedWeaponId,
  type WeaponId,
} from '../config/weapons';
import type { ElementType, SynergyDef } from '../config/wuxing';
import type { AtmosphereRenderer } from '../art/AtmosphereRenderer';
import type { FolkAudioEngine } from '../audio/FolkAudioEngine';
import type { SpatialHash } from '../core/SpatialHash';
import type { BreakableProp, LandmarkManager } from '../world/LandmarkManager';
import type { EnemyInstance, EnemyManager } from './EnemyManager';
import type { PlayerEntity } from './PlayerEntity';
import { previewNewSynergies } from './WuXingSynergy';

export const MAX_WEAPON_SLOTS = 6;
export const MAX_PASSIVE_SLOTS = 6;

export interface LevelUpChoice {
  kind: 'weapon' | 'passive' | 'fallback_heal' | 'fallback_coins';
  id: string;
  name: string;
  iconKey: string;
  element?: ElementType;
  currentLevel: number;
  nextLevel: number;
  description: string;
  evolutionHint?: string;
  intervalReduction?: [number, number];
  newSynergies: SynergyDef[];
}

export interface EvolutionMatch {
  from: BaseWeaponId;
  to: EvolvedWeaponId;
  passive: PassiveId;
}

export function getAvailableEvolutions(
  weapons: ReadonlyMap<WeaponId, number>,
  passives: ReadonlyMap<PassiveId, number>,
): EvolutionRecipe[] {
  return EVOLUTIONS.filter(
    ({ from, to, alternate, passive }) =>
      (weapons.get(from) ?? 0) >= WEAPONS[from].levels.length &&
      (passives.get(passive) ?? 0) > 0 &&
      !weapons.has(to) &&
      !weapons.has(alternate),
  );
}

// Retain the previous API for one-recipe previews, never auto-pick at a chest.
export function findAvailableEvolution(
  weapons: ReadonlyMap<WeaponId, number>,
  passives: ReadonlyMap<PassiveId, number>,
): EvolutionMatch | null {
  const match = getAvailableEvolutions(weapons, passives)[0];
  return match ? { from: match.from, to: match.to, passive: match.passive } : null;
}

export function generateLevelUpChoices(
  weapons: ReadonlyMap<WeaponId, number>,
  passives: ReadonlyMap<PassiveId, number>,
  count = 3,
  rng: () => number = Math.random,
  focus: ElementType | null = null,
  sealGainPct?: number,
): LevelUpChoice[] {
  return drawLevelUpChoices(getLevelUpPool(weapons, passives, focus, sealGainPct), weapons, count, rng);
}

/** Only upgrades that could actually be picked. Supplies do not count as reroll candidates. */
export function getLevelUpPool(
  weapons: ReadonlyMap<WeaponId, number>,
  passives: ReadonlyMap<PassiveId, number>,
  focus: ElementType | null,
  sealGainPct?: number,
): LevelUpChoice[] {
  const currentElements: ElementType[] = [];
  for (const wid of weapons.keys()) currentElements.push(WEAPONS[wid].element);
  for (const pid of passives.keys()) currentElements.push(PASSIVES[pid].element);

  const evolvedOwnedFrom = new Set<BaseWeaponId>();
  for (const wid of weapons.keys()) {
    const def = WEAPONS[wid];
    if (def.isEvolved && def.evolvesFrom) {
      evolvedOwnedFrom.add(def.evolvesFrom);
    }
  }

  const pool: LevelUpChoice[] = [];
  const weaponSlotsFull = weapons.size >= MAX_WEAPON_SLOTS;
  const passiveSlotsFull = passives.size >= MAX_PASSIVE_SLOTS;

  // Candidate Weapons
  for (const wid of BASE_WEAPON_IDS) {
    if (evolvedOwnedFrom.has(wid)) continue;
    const def = WEAPONS[wid];
    const curLv = weapons.get(wid) ?? 0;
    if (curLv >= def.levels.length) continue;
    if (curLv === 0 && weaponSlotsFull) continue;

    const nextLv = curLv + 1;
    const hasMatchingPassive = def.requiredPassive ? (passives.get(def.requiredPassive) ?? 0) > 0 : false;
    const partner = PASSIVES[def.requiredPassive!].name;

    pool.push({
      kind: 'weapon',
      id: wid,
      name: def.name,
      iconKey: def.iconKey,
      element: def.element,
      currentLevel: curLv,
      nextLevel: nextLv,
      description: def.levels[nextLv - 1].description,
      evolutionHint: hasMatchingPassive
        ? nextLv === def.levels.length
          ? '开宝箱进阶，两种选一种'
          : `已有${partner}，升到 8 级再开箱`
        : passiveSlotsFull
          ? '辅宝已满，这局无法进阶'
          : nextLv === def.levels.length
            ? `进阶还差${partner}`
            : `进阶需要 8 级和${partner}`,
      newSynergies: curLv === 0 ? previewNewSynergies(currentElements, def.element, focus) : [],
    });
  }

  // Candidate Passives
  for (const pdef of PASSIVE_LIST) {
    const curLv = passives.get(pdef.id) ?? 0;
    if (curLv >= pdef.maxLevel) continue;
    // Check before drawing so an ineffective upgrade never displaces a real one.
    // Keep the first seal for its element and evolution, even at the cap.
    if (pdef.id === 'seal' && curLv > 0 && sealGainPct === 0) continue;
    if (curLv === 0 && passiveSlotsFull) continue;

    const nextLv = curLv + 1;
    const hasMatchingWeapon =
      (weapons.get(pdef.evolvesWeapon) ?? 0) > 0 || evolvedOwnedFrom.has(pdef.evolvesWeapon);
    const partner = WEAPONS[pdef.evolvesWeapon];

    pool.push({
      kind: 'passive',
      id: pdef.id,
      name: pdef.name,
      iconKey: pdef.iconKey,
      element: pdef.element,
      currentLevel: curLv,
      nextLevel: nextLv,
      description: pdef.levelDesc,
      evolutionHint:
        hasMatchingWeapon && !evolvedOwnedFrom.has(pdef.evolvesWeapon)
          ? weapons.get(partner.id) === partner.levels.length
            ? curLv === 0
              ? `选它后，${partner.name}可开箱进阶`
              : `${partner.name}已能开箱进阶`
            : `${partner.name}升到 8 级再开箱`
          : evolvedOwnedFrom.has(pdef.evolvesWeapon)
            ? `${partner.name}已进阶`
            : weaponSlotsFull
              ? '法器已满，这局只能获得加成'
              : `可让 8 级${partner.name}进阶`,
      newSynergies: curLv === 0 ? previewNewSynergies(currentElements, pdef.element, focus) : [],
    });
  }

  return pool;
}

export function drawLevelUpChoices(
  candidates: readonly LevelUpChoice[],
  weapons: ReadonlyMap<WeaponId, number>,
  count: number,
  rng: () => number = Math.random,
  previous: readonly LevelUpChoice[] = [],
): LevelUpChoice[] {
  let pool = [...candidates];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const equipped = (c: LevelUpChoice) => c.kind === 'weapon' && c.currentLevel > 0;
  const partner = (c: LevelUpChoice) =>
    c.kind === 'passive' && !c.currentLevel && weapons.has(PASSIVES[c.id as PassiveId].evolvesWeapon);
  if (previous.length) {
    const shown = new Set(previous.map((c) => c.id));
    const fresh = pool.filter((c) => !shown.has(c.id));
    if (fresh.length < count) {
      // Every unseen choice fits. Retain useful upgrades in their original slots,
      // so the player can tell exactly which cards changed on a partial reroll.
      const priority = (c: LevelUpChoice) => (equipped(c) ? 2 : partner(c) ? 1 : 0);
      const kept = pool
        .filter((c) => shown.has(c.id))
        .sort((a, b) => priority(b) - priority(a))
        .slice(0, count - fresh.length);
      const retained = new Map(kept.map((c) => [c.id, c]));
      const result: LevelUpChoice[] = [];
      for (const old of previous) {
        const card = retained.get(old.id) ?? fresh.pop();
        if (card) result.push(card);
      }
      return [...result, ...fresh].slice(0, count);
    }
    // Keep the normal build preferences below inside the unseen pool. An old
    // equipped weapon must never displace a new choice on a complete reroll.
    pool = fresh;
  }

  // Keep at least one path toward an equipped weapon in a three-card draw.
  // Swapping instead of inserting keeps the candidate pool free of duplicates.
  if (count >= 3) {
    const owned = pool.findIndex(equipped);
    if (owned >= count) [pool[owned], pool[1]] = [pool[1], pool[owned]];
    if ((previous.length && owned < 0) || rng() < 0.32) {
      const match = pool.findIndex(partner);
      const slot = pool.findIndex((c) => !equipped(c));
      if (match >= count && slot >= 0 && slot < count) {
        [pool[match], pool[slot]] = [pool[slot], pool[match]];
      }
    }
  }
  const picked = pool.slice(0, count);
  if (picked.length === 0) {
    picked.push(
      {
        kind: 'fallback_heal',
        id: 'fallback_heal',
        name: '大还糯米团',
        iconKey: 'pickup_rice',
        currentLevel: 0,
        nextLevel: 1,
        description: '马上回 45 点血，最多回满',
        newSynergies: [],
      },
      {
        kind: 'fallback_coins',
        id: 'fallback_coins',
        name: '香火功德钱',
        iconKey: 'pickup_coin',
        currentLevel: 0,
        nextLevel: 1,
        description: '拿 35 枚铜钱，结算后可在道观使用',
        newSynergies: [],
      },
    );
  }
  return picked;
}

const TAU = Math.PI * 2;
interface Disc {
  x: number;
  y: number;
  radius: number;
}
interface Point {
  x: number;
  y: number;
}

/** Exact disc versus a sector, including a grazing hit on either radial edge. */
export function touchesSector(
  target: Disc,
  x: number,
  y: number,
  angle: number,
  radius: number,
  halfAngle: number,
): boolean {
  const dx = target.x - x,
    dy = target.y - y;
  if (dx * dx + dy * dy > (radius + target.radius) ** 2) return false;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const forward = dx * c + dy * s,
    lateral = Math.abs(dx * s - dy * c);
  const ca = Math.cos(halfAngle),
    sa = Math.sin(halfAngle);
  if (lateral * ca <= forward * sa) return true;
  const t = Math.max(0, Math.min(radius, forward * ca + lateral * sa));
  return (forward - t * ca) ** 2 + (lateral - t * sa) ** 2 <= target.radius ** 2;
}

export function touchesSegment(
  target: Disc,
  x: number,
  y: number,
  x2: number,
  y2: number,
  width: number,
): boolean {
  const dx = x2 - x,
    dy = y2 - y;
  const t = Math.max(0, Math.min(1, ((target.x - x) * dx + (target.y - y) * dy) / (dx * dx + dy * dy || 1)));
  return (target.x - x - t * dx) ** 2 + (target.y - y - t * dy) ** 2 <= (target.radius + width) ** 2;
}

interface CombatCallbacks {
  onEnemyKilled: (e: EnemyInstance, bonusCoins?: number) => void;
  onPropBroken: (x: number, y: number) => void;
}
export interface Spell {
  flight?: Flight;
  id: WeaponId;
  damage: number;
  force: number;
  impact?: 'fire' | 'spirit' | 'pierce';
}
interface Field extends Spell, Disc {
  kind: 'fan' | 'ink' | 'wire' | 'fire' | 'lotus' | 'ward' | 'net' | 'well';
  start: number;
  end: number;
  next: number;
  x2: number;
  y2: number;
  angle: number;
  target?: Point;
  guideAt: number;
}
export interface Shot extends Spell, Disc {
  vx: number;
  vy: number;
  speed: number;
  end: number;
  returnAt: number;
  returning: boolean;
  hits: Set<number>;
  pierce: number;
  target: EnemyInstance | null;
  serial: number;
  blast: number;
}
interface Wave extends Spell, Disc {
  start: number;
  duration: number;
  hits: Set<number>;
  kind: 'taiji' | 'ring';
}
interface Trace extends Point {
  swordSide?: number;
  kind: Mark;
  w: number;
  h: number;
  angle: number;
  start: number;
  duration: number;
}
interface Seal extends Spell, Disc {
  target: EnemyInstance;
  serial: number;
  count: number;
  detonate: number;
}
const distSq = (a: Point, b: Point) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const direction = (a: Point, b: Point) => Math.atan2(b.y - a.y, b.x - a.x);
const ordinary = (e: EnemyInstance) => !e.def.isBoss && !e.isEliteSteleGuardian;

export class WeaponSystem {
  private readonly barrage = new Barrage();
  private readonly detonate = this.circle.bind(this);
  get barrageStatus() {
    return this.barrage.status;
  }
  get barrageCount() {
    let n = 0;
    for (const shot of this.shots) if (shot.flight) n++;
    return n;
  }
  private readonly impacts = new ImpactPainter();
  readonly impactContainer = this.impacts.container;
  private readonly draw = new SpellPainter();
  readonly container = this.draw.container;
  private readonly ground = new SpellPainter();
  readonly groundContainer = this.ground.container;
  private readonly cooldowns = new Map<WeaponId, number>();
  private readonly shots: Shot[] = [];
  private readonly fields: Field[] = [];
  private readonly waves: Wave[] = [];
  private readonly traces: Trace[] = [];
  private readonly bellHits = new Map<number, number>();
  private readonly mirrorHits = new Map<number, number>();
  private readonly scratch: EnemyInstance[] = [];
  private readonly splash: EnemyInstance[] = [];
  private readonly clusters = new Map<number, { x: number; y: number; count: number }>();
  private bellEnd = 0;
  private bellAngle = 0;
  private mirrorAngle = 0;
  private focusSerial = -1;
  private focusPower = 1;
  private focusTarget: EnemyInstance | null = null;
  private seal: Seal | null = null;
  private wire: Point | null = null;
  private nextPulse = 0;
  private wineAt = 0;
  private primedSlice = -1;
  private nextSpread = 0;
  private now = 0;
  private dt = 0;

  private player!: PlayerEntity;
  private mgr!: EnemyManager;
  private spatial!: SpatialHash<EnemyInstance>;
  private landmarks!: LandmarkManager;
  private atmos!: AtmosphereRenderer;
  private audio!: FolkAudioEngine;
  private callbacks!: CombatCallbacks;
  private readonly breakProp = (prop: BreakableProp) => {
    this.impacts.breakProp(prop.x, prop.y, direction(this.player, prop));
    this.audio.playEnemyHit(
      false,
      'pierce',
      true,
      false,
      Math.max(-1, Math.min(1, (prop.x - this.player.x) / 520)),
    );
    this.callbacks.onPropBroken(prop.x, prop.y);
  };
  private readonly bonusKill = (enemy: EnemyInstance) =>
    this.callbacks.onEnemyKilled(enemy, Math.random() < 0.08 ? 1 : 0);

  reset(): void {
    this.barrage.reset();
    this.impacts.reset();
    this.primedSlice = -1;
    this.cooldowns.clear();
    this.bellHits.clear();
    this.mirrorHits.clear();
    this.shots.length = this.fields.length = this.waves.length = this.traces.length = 0;
    this.now = this.dt = this.nextSpread = this.wineAt = this.bellEnd = this.bellAngle = this.mirrorAngle = 0;
    this.focusSerial = -1;
    this.focusPower = 1;
    this.focusTarget = null;
    this.nextPulse = 0;
    this.seal = null;
    this.wire = null;
    this.ground.frame();
    this.draw.frame();
    this.ground.finish();
    this.draw.finish();
  }

  update(
    dt: number,
    player: PlayerEntity,
    enemyMgr: EnemyManager,
    spatial: SpatialHash<EnemyInstance>,
    landmarks: LandmarkManager,
    atmos: AtmosphereRenderer,
    audio: FolkAudioEngine,
    callbacks: CombatCallbacks,
  ): void {
    this.player = player;
    this.mgr = enemyMgr;
    this.spatial = spatial;
    this.landmarks = landmarks;
    this.atmos = atmos;
    this.audio = audio;
    this.callbacks = callbacks;
    this.now += dt;
    this.dt = dt;
    this.impacts.begin(dt, atmos.reduceFlash);
    this.draw.frame();
    this.ground.frame();
    this.groundContainer.alpha = this.container.alpha;
    player.wardActive = false;
    for (const hits of [this.bellHits, this.mirrorHits]) {
      for (const [id, until] of hits) if (until <= this.now) hits.delete(id);
    }
    for (const id of player.weaponOrder) {
      const stat = WEAPONS[id].levels[(player.weapons.get(id) ?? 1) - 1];
      const next = this.cooldowns.get(id) ?? this.now + 0.08;
      const slash = id === 'peach_sword' || id === 'crimson_sword';
      if (slash && next > this.now && next - this.now <= 0.115) {
        player.prepareSlash(1 - (next - this.now) / 0.115);
        // The rush of air leads the blade. The contact cue itself is emitted
        // by hit(), so a missed swing will never sound like a landed blow.
        if (next - this.now <= 0.066 && this.primedSlice !== next) {
          this.primedSlice = next;
          audio.playSwordSlash();
        }
      }
      if (next <= this.now) {
        if (slash && this.primedSlice !== next) audio.playSwordSlash();
        const cd = Math.max(0.16, stat.cooldown * player.stats.cooldownMultiplier);
        this.cooldowns.set(id, Math.max(this.now + 0.01, next + cd));
        if (id !== 'fuse_wire' && id !== 'solar_mirror') player.beginCast(slash);
        this.cast(id, stat);
      } else if (!this.cooldowns.has(id)) this.cooldowns.set(id, next);
      if (id === 'soul_bell' || id === 'nine_palace_bell') this.bells(id, stat);
      if (id === 'heaven_mirror' || id === 'solar_mirror') this.mirror(id, stat, next <= this.now);
    }
    if (!player.stats.taijiPulse) this.nextPulse = this.now + 5;
    else if (this.now >= this.nextPulse) {
      this.nextPulse = this.now + 8;
      this.wave(
        { id: player.weaponOrder[0], damage: 95 * player.stats.damageMultiplier, force: 55, impact: 'spirit' },
        'taiji',
        230 * player.stats.areaMultiplier,
        0.6,
      );
      audio.playThunderStrike();
    }
    if (player.fireWineTimer > 0) {
      this.ground.round('fire', player.x, player.y, 72, this.now, 0.6);
      if (this.now >= this.wineAt) {
        this.wineAt = this.now + 0.25;
        this.circle(
          { id: player.weaponOrder[0], damage: 26 * player.stats.damageMultiplier, force: 18, impact: 'fire' },
          player.x,
          player.y,
          72,
        );
      }
    }
    this.updateFields();
    this.updateWaves();
    this.updateSeal();
    this.barrage.update(this.now, dt, player, spatial, this.shots, this.draw, this.ground, audio, this.detonate);
    this.updateShots();
    for (let i = this.traces.length - 1; i >= 0; i--) {
      const t = this.traces[i],
        progress = (this.now - t.start) / t.duration;
      if (progress >= 1) {
        this.traces.splice(i, 1);
        continue;
      }
      const brightness = t.kind === 'blast' ? 0.47 : t.kind === 'bolt' ? 1 : player.weapons.size > 3 ? 0.7 : 1;
      if (t.kind === 'slash' || t.kind === 'crimson') {
        // Cut at the real sector radius first. The lingering edge peels
        // away from that contact line, leaving an increasingly fine wake.
        const u = Math.max(0, (progress - 0.1) / 0.9);
        const offset = 0.022 * u * t.w;
        const sweep = 1 - (1 - u) ** 2;
        const angle = t.angle + sweep * 0.16;
        this.ground.at(
          t.kind,
          t.x + Math.cos(t.angle) * offset,
          t.y + Math.sin(t.angle) * offset,
          t.w * (1 - 0.03 * u),
          t.h * (1 - 0.26 * sweep),
          angle,
          brightness * (1 - u) ** 1.5,
        );
        const head = t.angle + (t.swordSide ?? 1) * SWORD_ARC * (-0.86 + 1.79 * Math.min(1, progress * 3.8));
        const reach = (t.w * 120) / 256;
        if (t.swordSide && progress < 0.4) {
          const hand = t.swordSide;
          this.draw.segment(
            'swordlight',
            player.x + hand * 27,
            player.y - 35,
            t.x + Math.cos(head) * reach,
            t.y + Math.sin(head) * reach,
            24,
            Math.min(1, (0.4 - progress) * 6) * brightness,
          );
        }
        this.draw.at(
          'edge',
          t.x + Math.cos(head) * reach,
          t.y + Math.sin(head) * reach,
          t.w * 0.41,
          t.w * 0.18,
          head + Math.PI / 2,
          brightness * Math.max(0, 1 - progress * 2.9),
        );
      } else if (t.kind === 'blast') {
        const size = t.w * (1 - 0.44 * (1 - progress) ** 4);
        this.draw.at(t.kind, t.x, t.y, size, size, t.angle + progress * 0.25, brightness * (1 - progress));
      } else {
        this.draw.at(t.kind, t.x, t.y, t.w, t.h, t.angle, brightness * (1 - progress * progress));
      }
    }
    // Specialized fire periodically jumps outward from live burning enemies.
    if (player.focus === 'fire' && this.now >= this.nextSpread) {
      this.nextSpread = this.now + 0.38;
      this.spreadFire();
    }
    this.ground.finish();
    this.draw.finish();
    this.impacts.finish(atmos);
  }

  private trace(kind: Mark, x: number, y: number, w: number, h = w, angle = 0, duration = 0.18): void {
    this.traces.push({ kind, x, y, w, h, angle, start: this.now, duration });
  }
  private streak(kind: Mark, from: Point, to: Point, width: number, duration = 0.2): void {
    this.trace(
      kind,
      (from.x + to.x) / 2,
      (from.y + to.y) / 2,
      Math.sqrt(distSq(from, to)),
      width,
      direction(from, to),
      duration,
    );
  }

  private hit(spell: Spell, e: EnemyInstance, x: number, y: number, power = 1, force = spell.force): boolean {
    if (!e.active) return false;
    const stats = this.player.stats,
      id = spell.id;
    const crit = Math.random() < stats.critChance;
    const base = spell.damage * power;
    const distance = Math.hypot(e.x - x, e.y - y) || 1;
    const slow = id === 'sky_net' ? 0.65 : id === 'ink_line' || id === 'bagua_mirror' ? 0.25 : 0;
    const dealt = this.mgr.damageEnemy(
      e,
      base * (crit ? 1.75 : 1),
      (e.x - x) / distance,
      (e.y - y) / distance,
      force,
      {
        critical: crit,
        heavy: spell.flight?.peak,
        slowPct: Math.min(0.82, stats.slowPct + slow),
        burnDps: base * stats.burnDpsRatio,
        executeBelowRatio: id === 'reaper_chain' ? 0.2 : 0,
      },
      id === 'myriad_coin_sword' ? this.bonusKill : this.callbacks.onEnemyKilled,
    );
    if (!dealt) return false;
    this.player.recordWeaponDamage(id, dealt);
    const reverse = force < 0 ? -1 : 1;
    this.impacts.contact(
      e,
      id,
      crit,
      (e.x - x) * reverse,
      (e.y - y) * reverse,
      this.player.x,
      this.player.y,
      this.audio,
      spell.impact,
      spell.flight,
    );
    if (Math.abs(e.x - this.player.x) < 810 && Math.abs(e.y - this.player.y) < 545) {
      this.atmos.spawnDamageText(
        e.x,
        e.sprite.y - e.radius * 1.45,
        dealt,
        crit ? 'crit' : 'normal',
        e.spawnId,
        e.x - this.player.x,
        e.def.isBoss || e.isEliteSteleGuardian,
      );
    }
    return true;
  }

  private circle(spell: Spell, x: number, y: number, radius: number, power = 1, skip?: EnemyInstance): void {
    this.landmarks.damagePropsInRadius(x, y, radius, spell.damage * power, this.breakProp);
    // Keep a separate query buffer for splash damage nested inside a projectile sweep.
    for (const e of this.spatial.queryRadius(x, y, radius, this.splash)) {
      if (e !== skip) this.hit(spell, e, x, y, power);
    }
  }

  private line(
    spell: Spell,
    x: number,
    y: number,
    x2: number,
    y2: number,
    radius: number,
    gate?: Map<number, number>,
    focus?: EnemyInstance,
  ): void {
    const cx = (x + x2) / 2,
      cy = (y + y2) / 2,
      r = Math.hypot(x2 - x, y2 - y) / 2 + radius;
    const inside = (e: Disc) => touchesSegment(e, x, y, x2, y2, radius);
    this.landmarks.damagePropsInRadius(cx, cy, r, spell.damage, this.breakProp, inside);
    for (const e of this.spatial.queryRadius(cx, cy, r, this.scratch)) {
      if (gate?.has(e.spawnId) || !inside(e)) continue;
      if (gate) gate.set(e.spawnId, this.now + 0.28);
      this.hit(spell, e, x, y, focus && e !== focus ? 0.25 : 1);
    }
  }

  private spreadFire(): void {
    const ignitions: { e: EnemyInstance; dps: number }[] = [];
    for (const source of this.mgr.activeEnemies) {
      if (!source.active || source.burnTimer <= 0 || !source.burnDps) continue;
      const e = this.spatial
        .queryRadius(source.x, source.y, 85, this.scratch)
        .find((item) => item.burnTimer <= 0);
      if (!e) continue;
      ignitions.push({ e, dps: source.burnDps * 0.8 });
      this.streak('wire', source, e, 8);
      if (ignitions.length >= 14) break;
    }
    for (const { e, dps } of ignitions) {
      e.burnTimer = 2;
      e.burnDps = dps;
      e.burnAccum = 0;
    }
  }

  private strong(range: number): EnemyInstance | null {
    const p = this.player;
    let best: EnemyInstance | null = null,
      score = -Infinity;
    for (const e of this.spatial.queryRadius(p.x, p.y, range, this.scratch)) {
      const value = (e.def.isBoss ? 1e9 : e.isEliteSteleGuardian ? 1e7 : 0) + e.hp * 3 - Math.sqrt(distSq(p, e));
      if (value > score) {
        best = e;
        score = value;
      }
    }
    return best;
  }

  /** Estimate local density in a single pass instead of comparing all enemy pairs. */
  private crowd(origin: Point, range: number): Point | null {
    const cells = this.clusters;
    cells.clear();
    let best: { x: number; y: number; count: number } | undefined;
    for (const e of this.spatial.queryRadius(origin.x, origin.y, range, this.scratch)) {
      const key = Math.floor(e.x / 92) * 65536 + Math.floor(e.y / 92);
      let cell = cells.get(key);
      if (!cell) {
        cell = { x: 0, y: 0, count: 0 };
        cells.set(key, cell);
      }
      cell.x += e.x;
      cell.y += e.y;
      cell.count++;
    }
    let score = -Infinity;
    for (const c of cells.values()) {
      c.x /= c.count;
      c.y /= c.count;
      const value = c.count - Math.sqrt(distSq(c, origin)) / range;
      if (value > score) {
        score = value;
        best = c;
      }
    }
    return best ?? null;
  }

  private cast(id: WeaponId, s: WeaponLevelStats): void {
    const p = this.player,
      a = Math.atan2(p.facingY, p.facingX);
    const scale = Math.sqrt(s.area * p.stats.areaMultiplier);
    const count = s.count + p.stats.bonusAmount;
    const duration = s.duration * p.stats.durationMultiplier;
    const spell: Spell = {
      id,
      damage: s.damage * p.stats.damageMultiplier,
      force: s.knockback * p.stats.knockbackMultiplier,
    };
    switch (id) {
      case 'peach_sword':
      case 'crimson_sword': {
        const crimson = id === 'crimson_sword';
        const radius = (crimson ? 134 : 113) * scale;
        const victims = new Set<number>();
        let healed = false;
        for (let i = 0; i < s.count; i++) {
          const angle = a + [0, Math.PI, Math.PI / 2, -Math.PI / 2][i];
          const inside = (e: Disc) => touchesSector(e, p.x, p.y, angle, radius, SWORD_ARC);
          this.landmarks.damagePropsInRadius(p.x, p.y, radius, spell.damage, this.breakProp, inside);
          for (const e of this.spatial.queryRadius(p.x, p.y, radius, this.scratch)) {
            if (victims.has(e.spawnId) || !inside(e)) continue;
            victims.add(e.spawnId);
            if (this.hit(spell, e, p.x, p.y) && crimson && !healed && Math.random() < 0.15) {
              healed = true;
              if (p.heal(1) > 0) this.atmos.spawnDamageText(p.x, p.y, '+1', 'heal');
            }
          }
          const size = (radius * 256) / 120;
          this.trace(crimson ? 'crimson' : 'slash', p.x, p.y, size, size, angle, s.duration);
          if (i === 0) this.traces[this.traces.length - 1].swordSide = p.castingSide;
        }
        break;
      }
      case 'fire_talisman':
      case 'sword_rain':
      case 'coin_sword':
      case 'myriad_coin_sword':
      case 'returning_coins': {
        const talisman = id === 'fire_talisman',
          rain = id === 'sword_rain';
        if (talisman) this.audio.playTalismanCast();
        else this.audio.playSwordSlash();
        const nearest = this.spatial.findNearest(p.x, p.y, 560);
        const boss = rain ? this.mgr.getActiveBoss() : null;
        const priority = boss && distSq(p, boss) < 670 ** 2 ? boss : nearest;
        if (rain && !priority) return;
        const used = new Set<EnemyInstance>();
        for (let i = 0; i < count; i++) {
          const offset = i - (count - 1) / 2;
          const target = rain
            ? priority
            : talisman
              ? (this.spatial.findNearest(p.x, p.y, 525, used) ?? nearest)
              : null;
          if (target) used.add(target);
          const base = target ? direction(p, target) : nearest ? direction(p, nearest) : a;
          const angle =
            id === 'myriad_coin_sword'
              ? base + (TAU * i) / count
              : id === 'returning_coins'
                ? a + offset * 0.15
                : rain || talisman
                  ? base
                  : base + offset * 0.2;
          const vx = Math.cos(angle),
            vy = Math.sin(angle);
          this.shots.push({
            ...spell,
            x: p.x - (rain ? vy * offset * 34 : 0),
            y: p.y + (rain ? vx * offset * 34 : 0),
            vx: vx * s.speed,
            vy: vy * s.speed,
            speed: s.speed,
            radius: rain ? 9 : 8 * scale,
            end: this.now + Math.min(duration, 2.2),
            returnAt: id === 'returning_coins' ? this.now + 0.52 : Infinity,
            returning: false,
            hits: new Set(),
            pierce: rain ? 1 : s.pierce + p.stats.bonusPierce,
            target,
            serial: target?.spawnId ?? -1,
            blast: talisman ? 30 * scale : 0,
          });
        }
        break;
      }
      case 'thunder_law': {
        const visited = new Set<EnemyInstance>();
        let from: Point = p;
        for (let i = 0; i < count; i++) {
          const e = this.spatial.findNearest(from.x, from.y, i === 0 ? 460 : 210, visited);
          if (!e) break;
          visited.add(e);
          if (i === 0) this.audio.playThunderStrike();
          this.streak('bolt', i === 0 ? { x: e.x + 18, y: e.y - 158 } : from, e, 34);
          this.hit(spell, e, p.x, p.y);
          this.circle(spell, e.x, e.y, 38 * scale, 0.45, e);
          this.trace('blast', e.x, e.y, 81 * scale);
          from = e;
        }
        break;
      }
      case 'ember_seal': {
        if (this.seal && this.seal.count >= s.count) break;
        if (!this.seal) {
          const target = this.strong(540);
          if (!target) break;
          this.seal = {
            ...spell,
            x: target.x,
            y: target.y,
            target,
            serial: target.spawnId,
            count: 0,
            detonate: Infinity,
            radius: 82 * scale,
          };
        }
        this.audio.playTalismanCast();
        if (++this.seal.count === s.count) this.seal.detonate = this.now + s.duration;
        break;
      }
      case 'soul_bell':
      case 'nine_palace_bell':
        this.bellEnd = this.now + duration;
        this.audio.playBellChime();
        break;
      case 'echo_bell':
        this.audio.playBellChime();
        this.wave(spell, 'ring', 255 * scale, s.duration);
        break;
      case 'bagua_mirror': {
        const reach = 197 * scale;
        const t = this.crowd(p, reach);
        const axis = t ? direction(p, t) : a;
        for (let i = 0; i < s.count; i++) {
          const angle = axis + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * MIRROR_ARC * 2;
          const f = this.field(spell, 'fan', p.x, p.y, reach, Math.min(duration, 0.88));
          f.angle = angle;
        }
        break;
      }
      case 'heaven_mirror':
      case 'solar_mirror':
        break; // Continuous beams are ticked by mirror().
      case 'ink_line': {
        // Recast a nearby web in place rather than stacking identical strokes.
        for (let i = this.fields.length - 1; i >= 0; i--) {
          const f = this.fields[i];
          if (f.kind === 'ink' && Math.hypot((f.x + f.x2) / 2 - p.x, (f.y + f.y2) / 2 - p.y) < 62)
            this.fields.splice(i, 1);
        }
        this.trimFields('ink', count * 2);
        for (let i = 0; i < count; i++) {
          const angle = a + Math.PI / 2 + (i * Math.PI) / count;
          const x = Math.cos(angle) * 95 * scale,
            y = Math.sin(angle) * 95 * scale;
          this.field(spell, 'ink', p.x - x, p.y - y, 16, duration, p.x + x, p.y + y);
        }
        break;
      }
      case 'sky_net':
      case 'hearth_ward': {
        const net = id === 'sky_net';
        const r = (net ? 104 : 91) * scale;
        const prior = this.fields.find((f) => f.id === id && distSq(f, p) < (r * 0.55) ** 2);
        if (prior) {
          prior.end = this.now + duration;
          prior.damage = spell.damage;
          prior.radius = r;
        } else this.field(spell, net ? 'net' : 'ward', p.x, p.y, r, duration);
        break;
      }
      case 'fuse_wire': {
        if (!this.wire) this.wire = { x: p.x, y: p.y };
        else if (distSq(this.wire, p) > 15 ** 2) {
          this.field(spell, 'wire', this.wire.x, this.wire.y, 11, duration, p.x, p.y);
          this.wire = { x: p.x, y: p.y };
        }
        break;
      }
      case 'rice_jar':
      case 'samadhi_lotus': {
        const lotus = id === 'samadhi_lotus',
          r = (lotus ? 65 : 48) * scale;
        const target = this.crowd(p, 238);
        const kind = lotus ? 'lotus' : 'fire';
        this.trimFields(kind, 8 + Math.ceil(p.stats.durationMultiplier * 3));
        for (let i = 0; i < count; i++) {
          const angle = (target ? direction(p, target) : a) + (TAU * i) / count;
          const dist = i === 0 && target ? Math.sqrt(distSq(p, target)) : 118 + Math.random() * 56;
          const x = p.x + Math.cos(angle) * dist,
            y = p.y + Math.sin(angle) * dist;
          const prior = this.fields.find(
            (f) => f.kind === kind && (f.x - x) ** 2 + (f.y - y) ** 2 < (0.72 * r) ** 2,
          );
          if (prior) {
            prior.end = this.now + duration;
            prior.radius = r;
            prior.damage = spell.damage * 1.25;
          } else this.field(spell, kind, x, y, r, duration, p.x, p.y, 0.36);
        }
        break;
      }
      case 'soul_chain':
      case 'reaper_chain': {
        this.audio.playSwordSlash();
        const evolved = id === 'reaper_chain',
          reach = (evolved ? 235 : 162) * scale;
        for (let i = 0; i < s.count; i++) {
          const angle = a + [0, Math.PI, Math.PI / 2, -Math.PI / 2][i];
          const end = { x: p.x + Math.cos(angle) * reach, y: p.y + Math.sin(angle) * reach };
          this.line(spell, p.x, p.y, end.x, end.y, evolved ? 25 : 18);
          this.streak('link', p, end, evolved ? 50 : 36, s.duration);
        }
        break;
      }
      case 'vortex_chain': {
        this.audio.playSwordSlash();
        const x = p.x + Math.cos(a) * 118,
          y = p.y + Math.sin(a) * 118,
          r = 177 * scale;
        this.field(spell, 'well', x, y, r, s.duration);
        let drawn = 0;
        for (const e of this.spatial.queryRadius(x, y, r, this.scratch)) {
          const force = ordinary(e) ? -Math.min(-spell.force, Math.hypot(e.x - x, e.y - y) * 0.85) : 0;
          if (ordinary(e) && drawn++ < 8) this.streak('link', e, { x, y }, 26, s.duration);
          this.hit(spell, e, x, y, 0.65, force);
        }
        break;
      }
    }
  }

  private bells(id: WeaponId, s: WeaponLevelStats): void {
    if (this.now > this.bellEnd) return;
    const p = this.player,
      count = s.count + p.stats.bonusAmount;
    const inner = id === 'nine_palace_bell' ? Math.floor(count / 2) : 0;
    const spell = {
      id,
      damage: s.damage * p.stats.damageMultiplier,
      force: s.knockback * p.stats.knockbackMultiplier,
    };
    this.bellAngle += s.speed * this.dt;
    for (let i = 0; i < count; i++) {
      const inside = i < inner;
      const r = 72 * Math.sqrt(s.area * p.stats.areaMultiplier) * (inside ? 0.57 : 1);
      const a = this.bellAngle * (inside ? -1.3 : 1) + (TAU * i) / (inside ? inner : count - inner);
      const x = p.x + Math.cos(a) * r,
        y = p.y + Math.sin(a) * r;
      this.draw.round('arc', p.x, p.y, r, inside ? a + 0.75 : a, 0.7);
      this.draw.at('bell', x, y, 34, 34, Math.sin(a) * 0.35);
      this.landmarks.damagePropsInRadius(x, y, 17, spell.damage, this.breakProp);
      for (const e of this.spatial.queryRadius(x, y, 17, this.scratch)) {
        if (this.bellHits.has(e.spawnId)) continue;
        this.bellHits.set(e.spawnId, this.now + 0.29);
        this.hit(spell, e, p.x, p.y);
      }
    }
  }

  private mirror(id: WeaponId, s: WeaponLevelStats, casting: boolean): void {
    const p = this.player;
    const spell = {
      id,
      damage: s.damage * p.stats.damageMultiplier,
      force: s.knockback * p.stats.knockbackMultiplier,
    };
    const range = (id === 'heaven_mirror' ? 222 : 365) * Math.sqrt(s.area * p.stats.areaMultiplier);
    if (id === 'heaven_mirror') {
      this.mirrorAngle += s.speed * this.dt;
      for (let i = 0; i < 4; i++) {
        const a = this.mirrorAngle + (Math.PI / 2) * i;
        const x = p.x + Math.cos(a) * range,
          y = p.y + Math.sin(a) * range;
        this.draw.segment('beam', p.x, p.y, x, y, 46, 0.62);
        this.line(spell, p.x, p.y, x, y, 23, this.mirrorHits);
      }
      return;
    }

    let target = this.focusTarget;
    if (!target?.active || target.spawnId !== this.focusSerial || distSq(p, target) > range ** 2) {
      target = this.strong(range);
      this.focusTarget = target;
      this.focusSerial = target?.spawnId ?? -1;
      this.focusPower = 1;
    }
    if (!target) return;
    const power = this.focusPower;
    this.draw.segment('solar', p.x, p.y, target.x, target.y, 14 + power * 4, 0.85);
    this.draw.round('ring', target.x, target.y, 16 + power * 3, this.now, 0.85);
    if (casting) {
      spell.damage *= power;
      this.line(spell, p.x, p.y, target.x, target.y, 7 + power * 2, undefined, target);
      this.focusPower = Math.min(3, power + 0.19);
    }
  }

  private wave(spell: Spell, kind: Wave['kind'], radius: number, duration: number): void {
    this.waves.push({
      ...spell,
      kind,
      radius,
      duration,
      x: this.player.x,
      y: this.player.y,
      start: this.now,
      hits: new Set(),
    });
  }

  private updateWaves(): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      const progress = Math.min(1, (this.now - w.start) / w.duration);
      const r = progress * w.radius,
        prev = Math.max(0, r - (w.radius * this.dt) / w.duration);
      this.draw.round(w.kind, w.x, w.y, r, this.now * 0.35, 0.92 - progress * 0.46);
      const passing = (e: Disc) => Math.hypot(e.x - w.x, e.y - w.y) + e.radius >= prev - 6;
      this.landmarks.damagePropsInRadius(w.x, w.y, r, w.damage, this.breakProp, passing);
      for (const e of this.spatial.queryRadius(w.x, w.y, r, this.scratch)) {
        if (w.hits.has(e.spawnId) || !passing(e)) continue;
        w.hits.add(e.spawnId);
        if (w.kind === 'ring' && ordinary(e)) e.staggerTimer = Math.max(e.staggerTimer, 0.6);
        this.hit(w, e, w.x, w.y);
      }
      if (progress >= 1) this.waves.splice(i, 1);
    }
  }

  private updateSeal(): void {
    const seal = this.seal;
    if (!seal) return;
    const t = seal.target,
      alive = t.active && t.spawnId === seal.serial;
    if (alive) {
      seal.x = t.x;
      seal.y = t.y;
    }
    if (!alive || this.now >= seal.detonate) {
      this.circle(seal, seal.x, seal.y, seal.radius, seal.count);
      this.trace('blast', seal.x, seal.y, seal.radius * 2.14);
      this.audio.playThunderStrike();
      this.seal = null;
      return;
    }
    for (let i = 0; i < seal.count; i++) {
      const a = this.now * 3 + (TAU * i) / 3;
      this.draw.at('seal', seal.x + Math.cos(a) * 32, seal.y + Math.sin(a) * 30, 28, 26, a);
    }
    if (seal.count === 3) this.draw.round('ring', seal.x, seal.y, seal.radius, this.now, 0.55);
  }

  private updateShots(): void {
    const p = this.player;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      if (this.now >= s.end) {
        this.shots.splice(i, 1);
        continue;
      }
      if (!s.returning && this.now >= s.returnAt) {
        s.returning = true;
        s.hits.clear();
        s.speed *= 1.18;
      }
      const rain = s.id === 'sword_rain';
      if (s.target && (!s.target.active || s.target.spawnId !== s.serial)) {
        s.target = rain ? this.spatial.findNearest(s.x, s.y, 320) : null;
        s.serial = s.target?.spawnId ?? -1;
      }
      const target = s.returning ? p : s.target;
      const x = s.x,
        y = s.y;
      if (s.flight) {
        this.barrage.steer(s, this.now, this.dt, this.spatial);
      } else if (target) {
        const len = Math.hypot(target.x - x, target.y - y) || 1;
        s.vx = ((target.x - x) / len) * s.speed;
        s.vy = ((target.y - y) / len) * s.speed;
      }
      s.x += s.vx * this.dt;
      s.y += s.vy * this.dt;
      const cx = (x + s.x) / 2,
        cy = (y + s.y) / 2;
      const range = s.speed * this.dt * 0.5 + s.radius;
      const inside = (e: Disc) => touchesSegment(e, x, y, s.x, s.y, s.radius);
      this.landmarks.damagePropsInRadius(cx, cy, range, s.damage, this.breakProp, inside);
      for (const e of this.spatial.queryRadius(cx, cy, range, this.scratch)) {
        if (!e.active || s.hits.has(e.spawnId) || !inside(e) || (rain && s.target && e !== s.target)) continue;
        s.hits.add(e.spawnId);
        if (s.flight) {
          // Strike along the actual tangent of the curved path.
          this.hit(s, e, e.x - s.vx, e.y - s.vy);
          if (s.target === e && s.flight.kind === 'sword') this.barrage.pierce(s, e);
        } else this.hit(s, e, p.x, p.y);
        if (s.target === e) s.target = null;
        if (s.blast > 0) {
          this.circle(s, e.x, e.y, s.blast, 0.55, e);
          this.trace('blast', e.x, e.y, s.blast * 2.14);
          if (s.flight) this.barrage.relay(s, e, this.now, this.spatial);
        }
        if (--s.pierce <= 0) break;
      }
      if (s.pierce <= 0 || (s.returning && inside(p))) {
        this.shots.splice(i, 1);
        continue;
      }
      if (s.flight) {
        this.barrage.paint(s, this.now, this.draw);
        continue;
      }
      const angle = Math.atan2(s.vy, s.vx);
      const mark = rain ? 'blade' : s.blast ? 'talisman' : s.id === 'returning_coins' ? 'return' : 'coin';
      const trail = Math.min(69, s.speed * 0.11);
      const offset = trail * 0.52 + 8;
      this.draw.at(
        s.blast ? 'cinder' : 'thread',
        s.x - offset * Math.cos(angle),
        s.y - offset * Math.sin(angle),
        trail,
        s.blast ? 13 : 9,
        angle,
        0.76,
      );
      this.draw.at(mark, s.x, s.y, s.blast ? 29 : 45, s.blast ? 25 : 33, angle);
    }
  }

  private field(
    spell: Spell,
    kind: Field['kind'],
    x: number,
    y: number,
    radius: number,
    duration: number,
    x2 = 0,
    y2 = 0,
    delay = 0,
  ): Field {
    const start = this.now + delay;
    const f: Field = {
      ...spell,
      kind,
      x,
      y,
      radius,
      start,
      end: start + duration,
      next: start,
      x2,
      y2,
      angle: 0,
      guideAt: start,
    };
    this.fields.push(f);
    return f;
  }

  // Bounded layers keep the player's feet and boss warnings readable when
  // cooldown, duration, projectile count and area are all upgraded.
  private trimFields(kind: Field['kind'], keep: number): void {
    for (let i = this.fields.length - 1; i >= 0; i--) {
      if (this.fields[i].kind === kind && --keep < 0) this.fields.splice(i, 1);
    }
  }

  private updateFields(): void {
    const p = this.player;
    for (let i = this.fields.length - 1; i >= 0; i--) {
      const f = this.fields[i];
      if (this.now >= f.end) {
        this.fields.splice(i, 1);
        continue;
      }
      if (this.now < f.start) {
        const u = 1 - (f.start - this.now) / 0.36;
        this.draw.at(
          'jar',
          f.x2 + (f.x - f.x2) * u,
          f.y2 + (f.y - f.y2) * u - 200 * u * (1 - u),
          32,
          32,
          TAU * u,
        );
        continue;
      }
      const alpha = Math.min(1, (f.end - this.now) / 0.23);
      if (f.kind === 'ink' || f.kind === 'wire') {
        const wire = f.kind === 'wire';
        this.ground.segment(f.kind, f.x, f.y, f.x2, f.y2, 2 * f.radius, alpha * (wire ? 0.84 : 0.52));
        if (!wire && this.now >= f.next) {
          f.next += 0.38;
          this.line(f, f.x, f.y, f.x2, f.y2, f.radius);
        }
        if (wire) {
          const cx = (f.x + f.x2) / 2,
            cy = (f.y + f.y2) / 2;
          const r = f.radius + Math.hypot(f.x - cx, f.y - cy);
          const e = this.spatial
            .queryRadius(cx, cy, r, this.scratch)
            .find((item) => touchesSegment(item, f.x, f.y, f.x2, f.y2, f.radius));
          if (e) {
            const blast = 89 * Math.sqrt(WEAPONS.fuse_wire.levels[0].area * p.stats.areaMultiplier);
            this.circle(f, e.x, e.y, blast);
            this.trace('blast', e.x, e.y, blast * 2.14);
            this.audio.playThunderStrike();
            this.fields.splice(i, 1);
          }
        }
      } else if (f.kind === 'fan') {
        this.ground.round('fan', f.x, f.y, f.radius, f.angle, alpha * 0.75);
        if (this.now >= f.next) {
          f.next += 0.29;
          const inside = (e: Disc) => touchesSector(e, f.x, f.y, f.angle, f.radius, MIRROR_ARC);
          this.landmarks.damagePropsInRadius(f.x, f.y, f.radius, f.damage, this.breakProp, inside);
          for (const e of this.spatial.queryRadius(f.x, f.y, f.radius, this.scratch))
            if (inside(e)) this.hit(f, e, f.x, f.y);
        }
      } else if (f.kind === 'well') {
        const u = (this.now - f.start) / (f.end - f.start);
        this.ground.round('well', f.x, f.y, f.radius * (1 - 0.7 * u), -this.now * 2, alpha);
        if (u > 0.78 && f.next === f.start) {
          f.next = Infinity;
          this.circle(f, f.x, f.y, f.radius * 0.45, 0.65);
        }
      } else {
        if (f.kind === 'lotus') {
          if (this.now >= f.guideAt) {
            f.guideAt = this.now + 0.3;
            // Once two travelling blooms converge, leave a single stronger
            // bloom at that location instead of an opaque stack.
            const other = this.fields.find(
              (b) =>
                b !== f && b.kind === 'lotus' && b.start <= this.now && distSq(b, f) < (0.58 * f.radius) ** 2,
            );
            if (other) {
              other.damage = Math.max(other.damage, f.damage);
              other.end = Math.max(other.end, f.end);
              this.fields.splice(i, 1);
              continue;
            }
            f.target = this.crowd(f, 250) ?? undefined;
          }
          if (f.target) {
            const k = Math.min(1, (76 * this.dt) / (Math.sqrt(distSq(f.target, f)) || 1));
            f.x += (f.target.x - f.x) * k;
            f.y += (f.target.y - f.y) * k;
          }
        }
        if (f.kind === 'ward' && distSq(p, f) <= f.radius ** 2) p.wardActive = true;
        this.ground.round(
          f.kind,
          f.x,
          f.y,
          f.radius,
          f.kind === 'net' ? 0 : this.now * 0.34,
          alpha * (f.kind === 'net' || f.kind === 'ward' ? 0.68 : 0.43),
        );
        if (this.now >= f.next) {
          f.next += f.kind === 'net' ? 0.29 : 0.36;
          this.circle(f, f.x, f.y, f.radius);
        }
      }
    }
  }
}
