import { Container, Graphics, Sprite } from 'pixi.js';
import type { PixelBaker } from '../art/PixelBaker';
import { CHARACTERS, type CharacterDef, type CharacterId } from '../config/characters';
import { PASSIVES, type PassiveId } from '../config/passives';
import { WEAPONS, type EvolvedWeaponId, type WeaponId } from '../config/weapons';
import { ELEMENT_ORDER, FOCUS_REQUIRED, type ElementType } from '../config/wuxing';
import type { SaveManager } from '../core/SaveManager';
import { softLight } from '../world/lighting';
import { computeWuXingState, type WuXingComputedState } from './WuXingSynergy';

// Frame crops include sleeves, hair, weapons and spell light. Align at the
// character's waist rather than the centre of each irregular crop.
const WAIST_X: Record<CharacterId, number[]> = {
  lin_jiu: [0.61, 0.63, 0.62, 0.63, 0.59, 0.6, 0.45, 0.6],
  chen_asi: [0.57, 0.55, 0.59, 0.59, 0.56, 0.57, 0.4, 0.58],
  zhuge_qing: [0.6, 0.57, 0.58, 0.59, 0.57, 0.58, 0.43, 0.55],
  liu_popo: [0.61, 0.64, 0.54, 0.6, 0.59, 0.62, 0.42, 0.57],
  sword_immortal: [0.76, 0.68, 0.64, 0.67, 0.72, 0.62, 0.46, 0.55],
  talisman_master: [0.74, 0.69, 0.66, 0.67, 0.72, 0.68, 0.47, 0.57],
};
const POSE_HEIGHT = [82, 81, 77, 72, 76, 72, 80, 78];
const CAST_TIME = 0.15;
const HURT_TIME = 0.16;
const STEP_LENGTH = 31;
const MIN_COOLDOWN_MULTIPLIER = 0.32;

export interface ComputedPlayerStats {
  maxHp: number;
  moveSpeed: number;
  pickupRadius: number;
  damageMultiplier: number;
  cooldownMultiplier: number;
  areaMultiplier: number;
  durationMultiplier: number;
  bonusAmount: number;
  armor: number;
  regenPerSec: number;
  luck: number;
  xpMultiplier: number;
  coinMultiplier: number;
  critChance: number;
  bonusPierce: number;
  knockbackMultiplier: number;
  slowPct: number;
  burnDpsRatio: number;
  taijiPulse: boolean;
  landmarkRateBonus: number;
}

export function getRequiredXpForLevel(level: number): number {
  // A modest XP increase spaces out ordinary drops. The separate time floor
  // below is for large windfalls, e.g. a banner retrieving the entire field.
  return Math.floor(
    11 +
      3.4 * level +
      0.16 * level ** 2.2 +
      0.025 * Math.max(0, level - 17) ** 3 +
      750 * Math.max(0, level - 72) ** 2,
  );
}

export function levelInterval(level: number) {
  if (level < 2) return 0;
  if (level < 25) return 12;
  if (level < 45) return 13;
  if (level < 60) return 15;
  return 25;
}

export class PlayerEntity {
  readonly container = new Container();
  private readonly sprite: Sprite;
  private readonly dust = Array.from({ length: 8 }, () => ({
    mote: softLight(0xe5c38a, 1, 1, 0),
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
  }));
  private nextMote = 0;
  private readonly hpBarGraphic = new Graphics();
  private readonly auraGraphic = new Graphics();
  private readonly baker: PixelBaker;

  charDef: CharacterDef;
  x = 0;
  y = 0;
  readonly radius = 13;
  facingX = 1;
  facingY = 0;
  reduceShake = false;
  reduceFlash = false;

  hp = 100;
  level = 1;
  xp = 0;
  xpToNext = getRequiredXpForLevel(1);
  levelDelay = 0;
  rerollsLeft = 1;

  readonly weapons = new Map<WeaponId, number>();
  readonly passives = new Map<PassiveId, number>();
  readonly weaponOrder: WeaponId[] = [];
  readonly passiveOrder: PassiveId[] = [];
  readonly damageLedger = new Map<WeaponId, number>();

  wuxingState: WuXingComputedState = computeWuXingState([]);
  stats!: ComputedPlayerStats;
  focus: ElementType | null = null;
  wardActive = false;

  get availableFocus(): ElementType[] {
    return ELEMENT_ORDER.filter((element) => this.wuxingState.counts[element] >= FOCUS_REQUIRED);
  }

  setFocus(element: ElementType | null, save: SaveManager): boolean {
    if (element && !this.availableFocus.includes(element)) return false;
    this.focus = element;
    this.recomputeStats(save);
    return true;
  }

  // Timers & Buffs
  private animTimer = 0;
  private look = 1;
  private stride = 0;
  private running = false;
  private settle = 0;
  private lean = 0;
  private windup = 0;
  private slash = false;
  private castX = 1;
  private castY = 0;
  private castLook = 1;
  private damageFrom = 0;
  private sourceX = 1;
  private sourceY = 0;
  private castTimer = 0;
  private castLock = 0;
  private hurtFlashTimer = 0;
  private invulnTimer = 0;
  private regenAccum = 0;
  shrineBuffTimer = 0;
  fireWineTimer = 0;

  constructor(baker: PixelBaker, charId: CharacterId, save: SaveManager) {
    this.baker = baker;
    this.charDef = CHARACTERS[charId];
    this.sprite = new Sprite(this.baker.getTexture(this.charDef.spriteKey, 0));
    for (const d of this.dust) this.container.addChild(d.mote);
    this.container.addChild(this.auraGraphic, this.sprite, this.hpBarGraphic);
    this.reset(charId, save);
  }

  reset(charId: CharacterId, save: SaveManager): void {
    this.charDef = CHARACTERS[charId];
    this.x = 0;
    this.y = 0;
    this.facingX = 1;
    this.facingY = 0;
    this.level = 1;
    this.xp = 0;
    this.xpToNext = getRequiredXpForLevel(1);
    this.levelDelay = 0;
    this.rerollsLeft = 1 + save.getUpgradeLevel('reroll');

    this.weapons.clear();
    this.passives.clear();
    this.weaponOrder.length = 0;
    this.passiveOrder.length = 0;
    this.damageLedger.clear();

    this.animTimer = 0;
    this.look = 1;
    this.stride = this.settle = this.lean = this.windup = this.damageFrom = 0;
    this.running = this.slash = false;
    this.nextMote = 0;
    for (const d of this.dust) {
      d.life = 0;
      d.mote.visible = false;
    }
    this.focus = null;
    this.wardActive = false;
    this.castTimer = 0;
    this.castLock = 0;
    this.hurtFlashTimer = 0;
    this.invulnTimer = 0;
    this.regenAccum = 0;
    this.shrineBuffTimer = 0;
    this.fireWineTimer = 0;

    this.addOrUpgradeWeapon(this.charDef.startingWeapon, save);
    this.recomputeStats(save);
    this.hp = this.stats.maxHp;
    this.drawPose();
    this.drawAura();
    this.drawHealth();
    this.container.position.set(this.x, this.y);
  }

  get castingSide(): number {
    return this.castLook;
  }

  prepareSlash(progress: number): void {
    this.windup = Math.min(1, Math.max(0, progress));
    this.drawPose();
  }

  beginCast(isSlash = false): void {
    // Sword contact owns the pose. Other auto-casts share a lock so the
    // player's stride is still visible with all six weapon slots occupied.
    if (!isSlash && (this.castLock > 0 || this.windup > 0)) return;
    this.windup = 0;
    this.castTimer = CAST_TIME;
    this.castLock = 0.56;
    this.slash = isSlash;
    this.castX = this.facingX;
    this.castY = this.facingY;
    this.castLook = this.look;
    this.drawPose();
  }

  getEquippedElements(): ElementType[] {
    const els: ElementType[] = [];
    for (const wid of this.weaponOrder) {
      els.push(WEAPONS[wid].element);
    }
    for (const pid of this.passiveOrder) {
      els.push(PASSIVES[pid].element);
    }
    return els;
  }

  addOrUpgradeWeapon(id: WeaponId, save: SaveManager): void {
    const current = this.weapons.get(id) ?? 0;
    const maxLv = WEAPONS[id].levels.length;
    if (current === 0) {
      this.weaponOrder.push(id);
    }
    this.weapons.set(id, Math.min(maxLv, current + 1));
    save.recordWeaponDiscovered(id);
    this.recomputeStats(save);
  }

  evolveWeapon(fromId: WeaponId, toId: EvolvedWeaponId, save: SaveManager): void {
    const idx = this.weaponOrder.indexOf(fromId);
    const def = WEAPONS[fromId];
    if (
      idx < 0 ||
      WEAPONS[toId].evolvesFrom !== fromId ||
      this.weapons.get(fromId) !== def.levels.length ||
      !def.requiredPassive ||
      !this.passives.has(def.requiredPassive)
    )
      return;
    this.weaponOrder[idx] = toId;
    this.weapons.delete(fromId);
    this.weapons.set(toId, 1);
    save.recordWeaponDiscovered(toId);
    this.recomputeStats(save);
  }

  addOrUpgradePassive(id: PassiveId, save: SaveManager): void {
    const prevMaxHp = this.stats ? this.stats.maxHp : 100;
    const current = this.passives.get(id) ?? 0;
    const maxLv = PASSIVES[id].maxLevel;
    if (current === 0) {
      this.passiveOrder.push(id);
    }
    this.passives.set(id, Math.min(maxLv, current + 1));
    save.recordPassiveDiscovered(id);
    this.recomputeStats(save);
    if (this.stats.maxHp > prevMaxHp) {
      this.hp += this.stats.maxHp - prevMaxHp;
    }
  }

  recomputeStats(save: SaveManager): void {
    const base = this.charDef.baseStats;
    this.wuxingState = computeWuXingState(this.getEquippedElements(), this.focus);
    const syn = this.wuxingState.bonuses;

    let maxHp = base.maxHp + save.getUpgradeLevel('vitality') * 15;
    let damagePct = base.damagePct + save.getUpgradeLevel('might') * 0.06 + syn.damagePct;
    if (this.charDef.damagePerFiveLevels) {
      damagePct += Math.floor(this.level / 5) * this.charDef.damagePerFiveLevels;
    }
    if (this.shrineBuffTimer > 0) {
      damagePct += 0.22;
    }

    let cooldownReduction = base.cooldownPct + save.getUpgradeLevel('haste') * 0.04 + syn.cooldownPct;
    let areaPct = base.areaPct + save.getUpgradeLevel('area') * 0.07 + syn.areaPct;
    let durationPct = base.durationPct;
    let moveSpeedPct = save.getUpgradeLevel('agility') * 0.05 + (this.shrineBuffTimer > 0 ? 0.18 : 0);
    let pickupPct = save.getUpgradeLevel('magnet') * 0.16 + syn.pickupPct;
    let bonusAmount = base.bonusAmount + save.getUpgradeLevel('amount');
    let armor = save.getUpgradeLevel('armor') + syn.armor;
    let regenPerSec = save.getUpgradeLevel('regen') * 0.35 + syn.regenPerSec;
    let coinGainPct = 0;

    for (const [pid, lv] of this.passives.entries()) {
      const mod = PASSIVES[pid].modsPerLevel;
      damagePct += (mod.damagePct ?? 0) * lv;
      cooldownReduction += (mod.cooldownPct ?? 0) * lv;
      durationPct += (mod.durationPct ?? 0) * lv;
      areaPct += (mod.areaPct ?? 0) * lv;
      moveSpeedPct += (mod.moveSpeedPct ?? 0) * lv;
      bonusAmount += (mod.amountPerLevel ?? 0) * lv;
      regenPerSec += (mod.regenPerSec ?? 0) * lv;
      maxHp += (mod.maxHpFlat ?? 0) * lv;
      armor += (mod.armor ?? 0) * lv;
      coinGainPct += (mod.coinGainPct ?? 0) * lv;
    }

    this.stats = {
      maxHp: Math.round(maxHp),
      moveSpeed: base.moveSpeed * (1 + moveSpeedPct),
      pickupRadius: base.pickupRadius * (1 + pickupPct),
      damageMultiplier: 1 + damagePct,
      cooldownMultiplier: Math.max(MIN_COOLDOWN_MULTIPLIER, 1 - cooldownReduction),
      areaMultiplier: 1 + areaPct,
      durationMultiplier: 1 + durationPct,
      bonusAmount,
      armor,
      regenPerSec,
      luck: base.luck,
      xpMultiplier: 1 + base.xpGainPct + syn.xpGainPct,
      coinMultiplier: 1 + coinGainPct,
      critChance: 0.05 + syn.critChance,
      bonusPierce: syn.pierce,
      knockbackMultiplier: 1 + syn.knockbackPct,
      slowPct: syn.slowPct,
      burnDpsRatio: syn.burnDpsRatio,
      taijiPulse: syn.taijiPulse,
      landmarkRateBonus: base.landmarkRateBonus,
    };

    this.hp = Math.min(this.hp, this.stats.maxHp);
  }

  heal(amount: number): number {
    const prev = this.hp;
    this.hp = Math.min(this.stats.maxHp, this.hp + amount);
    return this.hp - prev;
  }

  takeDamage(rawDamage: number, sourceX = this.x, sourceY = this.y): number {
    if (this.invulnTimer > 0 || this.hp <= 0) return 0;
    const reduced = Math.max(1, Math.round((rawDamage - this.stats.armor) * (this.wardActive ? 0.65 : 1)));
    this.damageFrom = this.hp / this.stats.maxHp;
    const distance = Math.hypot(sourceX - this.x, sourceY - this.y);
    this.sourceX = distance > 0 ? (sourceX - this.x) / distance : this.look;
    this.sourceY = distance > 0 ? (sourceY - this.y) / distance : 0;
    this.hp = Math.max(0, this.hp - reduced);
    this.invulnTimer = 0.45;
    this.hurtFlashTimer = HURT_TIME;
    this.castTimer = 0;
    this.drawPose();
    this.drawHealth();
    return reduced;
  }

  addXp(rawAmount: number): void {
    // XP drops are whole units with percentage bonuses. Round only the
    // floating-point residue so an exact threshold never needs another gem.
    this.xp = Math.round((this.xp + rawAmount * this.stats.xpMultiplier) * 100) / 100;
  }

  sealGainPct(): number {
    const remaining = this.stats.cooldownMultiplier - MIN_COOLDOWN_MULTIPLIER;
    return Math.round(100 * Math.max(0, Math.min(remaining, PASSIVES.seal.modsPerLevel.cooldownPct!)));
  }

  // Called once after all pickups, including on frames with no new drops.
  // Only time spent playing counts. Leave the surplus in the XP bank.
  advanceLevel(dt: number): boolean {
    this.levelDelay = Math.max(0, this.levelDelay - dt);
    if (this.levelDelay > 1e-7 || this.xp < this.xpToNext) return false;
    this.xp -= this.xpToNext;
    this.level++;
    this.xpToNext = getRequiredXpForLevel(this.level);
    this.levelDelay = levelInterval(this.level);
    return true;
  }

  get levelProgress(): number {
    const interval = levelInterval(this.level);
    return Math.min(this.xp / this.xpToNext, interval ? 1 - this.levelDelay / interval : 1);
  }

  recordWeaponDamage(id: WeaponId, amount: number): void {
    this.damageLedger.set(id, (this.damageLedger.get(id) ?? 0) + amount);
  }

  update(
    dt: number,
    move: { x: number; y: number; facingX: number; facingY: number; moving: boolean },
    save: SaveManager,
    resolveMapCollision: (x: number, y: number, r: number) => { x: number; y: number },
  ): void {
    this.facingX = move.facingX;
    this.facingY = move.facingY;

    const oldX = this.x,
      oldY = this.y;
    if (move.moving) {
      const nx = this.x + move.x * this.stats.moveSpeed * dt;
      const ny = this.y + move.y * this.stats.moveSpeed * dt;
      const resolved = resolveMapCollision(nx, ny, this.radius);
      this.x = resolved.x;
      this.y = resolved.y;

      if (Math.abs(move.facingX) > 0.05) this.look = Math.sign(move.facingX);
    }

    this.updateStride(dt, this.x - oldX, this.y - oldY);
    this.animTimer += dt;
    this.windup = Math.max(0, this.windup - dt * 14);
    this.castTimer = Math.max(0, this.castTimer - dt);
    this.castLock = Math.max(0, this.castLock - dt);

    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.hurtFlashTimer > 0) this.hurtFlashTimer = Math.max(0, this.hurtFlashTimer - dt);

    if (this.shrineBuffTimer > 0) {
      this.shrineBuffTimer = Math.max(0, this.shrineBuffTimer - dt);
      if (this.shrineBuffTimer === 0) {
        this.recomputeStats(save);
      }
    }
    if (this.fireWineTimer > 0) {
      this.fireWineTimer = Math.max(0, this.fireWineTimer - dt);
    }

    // Passive HP regeneration
    if (this.stats.regenPerSec > 0 && this.hp > 0 && this.hp < this.stats.maxHp) {
      this.regenAccum += this.stats.regenPerSec * dt;
      if (this.regenAccum >= 1) {
        const pts = Math.floor(this.regenAccum);
        this.regenAccum -= pts;
        this.heal(pts);
      }
    }

    this.drawPose();
    this.drawAura();
    this.drawHealth();
    this.container.position.set(this.x, this.y);
  }

  private updateStride(dt: number, dx: number, dy: number) {
    const distance = Math.hypot(dx, dy);
    const moving = distance > dt * 2;
    // Only the illustration leans. Combat position and facing change on the
    // input frame, while feet follow actual travel, including wall slides.
    const lean = moving ? dx / Math.max(distance, dt * 120) : 0;
    this.lean += (lean - this.lean) * (1 - Math.exp(-dt * 19));
    this.settle = this.running && !moving ? 0.12 : Math.max(0, this.settle - dt);
    this.running = moving;
    const before = Math.floor(this.stride);
    this.stride = (this.stride + Math.min(distance / STEP_LENGTH, dt * 7.5)) % 2;
    if (!this.reduceShake && before !== Math.floor(this.stride)) {
      const foot = before ? 7 : -7;
      for (let i = 0; i < 2; i++) {
        const d = this.dust[this.nextMote++ % this.dust.length];
        d.x = this.x - this.facingX * 12 + this.facingY * foot;
        d.y = this.y + 17 - this.facingY * 6 - this.facingX * foot * 0.45;
        d.vx = -this.facingX * 26 + (i ? 21 : -21);
        d.vy = -this.facingY * 15 - (i ? 32 : 12);
        d.life = 0.31;
        d.mote.visible = true;
      }
    }
    for (const d of this.dust) {
      if (d.life <= 0) continue;
      d.life = Math.max(0, d.life - dt);
      d.mote.visible = d.life > 0;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      const t = d.life / 0.31;
      d.mote.alpha = t * 0.46;
      d.mote.width = 24 - 17 * t;
      d.mote.height = 12 - 8 * t;
      d.mote.position.set(d.x - this.x, d.y - this.y);
    }
  }

  private drawPose(): void {
    const hurt = this.hurtFlashTimer > 0;
    const casting = !hurt && this.castTimer > 0 && this.windup < 0.3;
    const ready = this.windup > 0.08 || this.settle > 0;
    const gait = Math.floor(this.stride * 2);
    const frame = hurt ? 7 : casting ? 6 : ready ? 1 : this.running ? 2 + gait : 0;
    const tex = this.baker.getTexture(this.charDef.spriteKey, frame);
    this.sprite.texture = tex;
    this.sprite.anchor.set(WAIST_X[this.charDef.id][frame], 0.96);
    const scale = POSE_HEIGHT[frame] / tex.height;
    const sign = casting ? this.castLook : this.look;
    this.sprite.scale.set(scale * sign, scale);
    this.sprite.tint = hurt && !this.reduceFlash ? 0xffb494 : 0xffffff;

    let x = 0,
      y = 17,
      angle = 0;
    if (!this.reduceShake) {
      if (hurt) {
        const recoil = (this.hurtFlashTimer / HURT_TIME) ** 2;
        x -= this.sourceX * 5 * recoil;
        y -= (1.5 + this.sourceY * 3) * recoil;
        angle = -this.sourceX * 0.075 * recoil;
      } else if (casting) {
        // Sharp release followed by a short, damped return to centre.
        const t = 1 - this.castTimer / CAST_TIME;
        const reach = (this.slash ? 6 : 3) * Math.cos(t * 4.7) * (1 - t) ** 2;
        x += this.castX * reach;
        y += this.castY * reach * 0.65;
        angle = this.castX * reach * 0.01;
      } else if (ready) {
        const coil = this.windup * this.windup;
        x -= this.facingX * 3 * coil;
        y += 1.4 * coil + Math.sin((Math.PI * this.settle) / 0.12);
        angle = -this.look * 0.04 * coil;
      } else if (this.running) {
        const lift = Math.sin((this.stride - 0.25) * Math.PI);
        y -= 1.5 + lift * 2;
        angle = this.lean * 0.037;
      } else {
        y -= 0.65 * Math.sin(this.animTimer * 2.9);
      }
    }
    this.sprite.position.set(x, y);
    this.sprite.rotation = angle;
  }

  private drawAura() {
    const aura = this.auraGraphic.clear();
    const gold = this.wardActive || this.shrineBuffTimer > 0 ? 0xffed96 : 0xf9c769;
    const pulse = this.reduceFlash ? 0 : Math.sin(this.animTimer * 3.6) * 0.08;
    aura.ellipse(0, 16, 30, 11).fill({ color: 0x07070a, alpha: 0.48 });
    aura.ellipse(0, 15, 23, 8).fill({ color: 0x231409, alpha: 0.72 });
    aura.ellipse(0, 15, 30, 11).stroke({ color: gold, width: 1.3, alpha: 0.85 + pulse });
    aura.ellipse(0, 15, 25, 8).stroke({ color: gold, width: 0.9, alpha: 0.58 });
    for (let i = 0; i < 8; i++) {
      const a = this.animTimer * 0.36 + (i * Math.PI) / 4;
      const x = Math.cos(a),
        y = Math.sin(a);
      aura.moveTo(27 * x, 15 + 9 * y).lineTo(34 * x, 15 + 13 * y);
    }
    aura.stroke({ color: gold, width: 1.2, alpha: 0.8 });
    if (this.shrineBuffTimer > 0 || this.stats.taijiPulse || this.wardActive) {
      aura.ellipse(0, 15, 38, 15).stroke({
        color: this.stats.taijiPulse ? 0x90ece0 : gold,
        width: 1.3,
        alpha: 0.63 + pulse,
      });
    }
  }

  private drawHealth() {
    const ratio = this.hp / this.stats.maxHp;
    const hp = this.hpBarGraphic.clear();
    // A small gold pointer stays readable for vertical and diagonal attacks.
    if (this.weapons.has('peach_sword') || this.weapons.has('crimson_sword')) {
      const dx = this.facingX,
        dy = this.facingY;
      const x = 34 * dx,
        y = 15 + 11 * dy;
      hp.moveTo(x + dx * 6, y + dy * 4)
        .lineTo(x - dy * 5, y + dx * 3.5)
        .lineTo(x + dy * 5, y - dx * 3.5)
        .closePath()
        .fill({ color: 0xffdf94, alpha: 0.94 })
        .stroke({ color: 0x301906, width: 1, alpha: 0.85 });
    }
    hp.roundRect(-24, 32, 48, 5, 2)
      .fill({ color: 0x120f10, alpha: 0.92 })
      .stroke({ color: 0xc29761, width: 0.8, alpha: 0.8 });
    if (this.invulnTimer > 0 && this.damageFrom > ratio) {
      const delay = Math.min(1, this.invulnTimer / 0.3);
      hp.rect(-23, 33, 46 * (ratio + (this.damageFrom - ratio) * delay), 3).fill(0xffcc8a);
    }
    if (ratio > 0) hp.rect(-23, 33, 46 * ratio, 3).fill({ color: ratio > 0.35 ? 0xe7624b : 0xff3928 });
  }
}
