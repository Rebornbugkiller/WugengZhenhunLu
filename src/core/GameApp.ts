import { Application, Container } from 'pixi.js';
import { AtmosphereRenderer } from '../art/AtmosphereRenderer';
import { PixelBaker } from '../art/PixelBaker';
import { FolkAudioEngine } from '../audio/FolkAudioEngine';
import { EnemyManager, type EnemyInstance } from '../combat/EnemyManager';
import { PickupManager } from '../combat/PickupManager';
import { chooseEnhancement } from '../combat/autoEnhance';
import { PlayerEntity } from '../combat/PlayerEntity';
import { WaveDirector } from '../combat/WaveDirector';
import {
  WeaponSystem,
  drawLevelUpChoices,
  getAvailableEvolutions,
  getLevelUpPool,
  type LevelUpChoice,
} from '../combat/WeaponSystem';
import type { CharacterId } from '../config/characters';
import type { PassiveId } from '../config/passives';
import { regionAt, regionWeights } from '../world/regions';
import { installNavigation } from '../ui/navigation';
import { WEAPONS, type WeaponId } from '../config/weapons';
import { InputController } from './InputController';
import { SaveManager } from './SaveManager';
import { SpatialHash } from './SpatialHash';
import type { ChestRewardItem } from '../ui/ModalViews';
import { UIManager } from '../ui/UIManager';
import { InfiniteMap } from '../world/InfiniteMap';
import { LandmarkManager } from '../world/LandmarkManager';

export type GameState = 'MENU' | 'PLAYING' | 'LEVEL_UP' | 'CHEST' | 'PAUSED' | 'DAWN_SWEEP' | 'ENDED';

export class GameApp {
  private readonly app = new Application();
  private readonly worldContainer = new Container();

  private readonly save: SaveManager;
  private readonly audio: FolkAudioEngine;
  private readonly baker: PixelBaker;

  private atmosphere!: AtmosphereRenderer;
  private infiniteMap!: InfiniteMap;
  private landmarks!: LandmarkManager;
  private spatial!: SpatialHash<EnemyInstance>;
  private enemies!: EnemyManager;
  private pickups!: PickupManager;
  private weapons!: WeaponSystem;
  private director!: WaveDirector;
  private player!: PlayerEntity;
  private input!: InputController;
  private ui!: UIManager;

  private state: GameState = 'MENU';
  private activeCharId: CharacterId = 'lin_jiu';
  private pendingLevelUps = 0;
  private pendingChests = 0;
  private initialUnlocks: CharacterId[] = [];
  private recorded = false;
  private runCoins = 0;
  private coinHundredths = 0;
  private autoCount = 0;
  private dawnSweepTimer = 0;

  constructor(save: SaveManager, audio: FolkAudioEngine, baker: PixelBaker) {
    this.save = save;
    this.audio = audio;
    this.baker = baker;
  }

  async init(canvasContainer: HTMLElement, uiLayer: HTMLElement): Promise<void> {
    await this.app.init({
      resizeTo: canvasContainer,
      background: '#0b0f17',
      antialias: true,
      preference: 'webgl',
      resolution: Math.min(window.devicePixelRatio || 1, 2, Math.max(1, 2240 / innerWidth)),
      autoDensity: true,
    });
    canvasContainer.appendChild(this.app.canvas);

    await this.baker.bakeAll();
    installNavigation(uiLayer);
    this.audio.applySettings(this.save.state.settings);

    this.atmosphere = new AtmosphereRenderer();
    this.infiniteMap = new InfiniteMap(this.baker);
    this.landmarks = new LandmarkManager(this.baker, this.infiniteMap);
    this.spatial = new SpatialHash<EnemyInstance>(64);
    this.enemies = new EnemyManager(this.baker, this.spatial);
    this.pickups = new PickupManager(this.baker);
    this.weapons = new WeaponSystem();
    this.director = new WaveDirector();
    this.player = new PlayerEntity(this.baker, 'lin_jiu', this.save);

    this.worldContainer.addChild(
      this.infiniteMap.groundContainer,
      this.weapons.groundContainer,
      this.landmarks.container,
      this.enemies.hazardContainer,
      this.pickups.container,
      this.enemies.enemyContainer,
      this.weapons.container,
      this.weapons.impactContainer,
      this.enemies.warningContainer,
      this.player.container,
      this.atmosphere.worldFxContainer,
    );

    this.app.stage.addChild(this.worldContainer, this.atmosphere.screenOverlayContainer);

    this.input = new InputController(
      canvasContainer,
      () => this.togglePause(),
      () => this.audio.unlock(),
      () => this.state === 'PLAYING',
    );

    this.ui = new UIManager(uiLayer, this.baker, this.save, this.audio, {
      onStartGame: (charId) => this.startRun(charId),
      onTogglePause: () => this.togglePause(),
      onToggleMute: () => this.toggleMute(),
    });

    window.addEventListener('blur', () => {
      if (this.state === 'PLAYING') this.togglePause();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'PLAYING') this.togglePause();
    });
    this.app.ticker.add((ticker) => {
      // Break slow frames into bounded simulation steps. Never carry elapsed
      // time through an upgrade, treasure chest, pause or window switch.
      let remaining = Math.min(0.25, ticker.elapsedMS / 1000);
      const state = this.state;
      while (remaining > 0 && this.state === state) {
        const step = Math.min(remaining, 0.05);
        this.tick(step);
        remaining -= step;
      }
    });
  }

  startRun(charId: CharacterId): void {
    this.activeCharId = charId;
    this.pendingChests = 0;
    this.initialUnlocks = [...this.save.state.unlockedCharacters];
    this.recorded = false;
    const settings = this.save.state.settings;
    this.atmosphere.reduceFlash = settings.reduceFlash;
    this.atmosphere.reduceShake = settings.reduceShake;
    this.enemies.reducedFlashes = settings.reduceFlash;
    this.enemies.reduceShake = this.player.reduceShake = this.pickups.reduceShake = settings.reduceShake;
    this.player.reduceFlash = this.pickups.reduceFlash = settings.reduceFlash;
    this.weapons.container.alpha = settings.reduceFlash ? 0.64 : 1;
    this.atmosphere.screenOverlayContainer.visible = true;
    this.worldContainer.visible = true;
    this.pendingLevelUps = 0;
    this.runCoins = 0;
    this.coinHundredths = 0;
    this.autoCount = 0;
    this.dawnSweepTimer = 0;

    this.infiniteMap.reset();
    this.landmarks.reset();
    this.enemies.reset();
    this.pickups.reset();
    this.weapons.reset();
    this.director.reset();
    this.atmosphere.reset();
    this.input.resetAll(true);

    this.player.reset(charId, this.save);
    this.infiniteMap.update(this.player.x, this.player.y);
    this.landmarks.seedInitialProps(this.player.x, this.player.y);

    this.ui.modals.hide();
    this.ui.hub.hide();
    const audioOn = !settings.muted;
    this.ui.hud.show(audioOn);
    const tip =
      charId === 'sword_immortal'
        ? '飞剑自动穿敌，拾取魂火壮大剑阵'
        : charId === 'talisman_master'
          ? '灵符自动追敌，拾取魂火催动连爆'
          : '拾取魂火提升道行，守到五更破晓';
    this.ui.hud.showBanner('一更 · 荒村义庄', tip);

    this.audio.setWatchState(1, false);
    this.audio.playGongWatchChange();
    this.audio.startBgm();

    this.state = 'PLAYING';
  }

  private toggleMute(): boolean {
    const cur = this.save.state.settings;
    this.save.updateAudioSettings({ muted: !cur.muted });
    this.audio.applySettings(this.save.state.settings);
    return !this.save.state.settings.muted;
  }

  private enhancementControl() {
    return {
      enabled: this.save.state.settings.autoEnhance,
      change: (enabled: boolean) => this.save.setAutoEnhance(enabled),
    };
  }

  private togglePause(): void {
    if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.input.resetAll();
      this.ui.modals.showPause({
        auto: this.enhancementControl(),
        player: this.player,
        onFocus: (el) => this.player.setFocus(el, this.save),
        onResume: () => {
          this.ui.modals.hide();
          this.state = 'PLAYING';
        },
        onAbandonRun: () => {
          this.ui.modals.hide();
          this.finishRun(false, true);
        },
      });
    } else if (this.state === 'PAUSED') {
      this.ui.modals.hide();
      this.state = 'PLAYING';
    }
  }

  private collectCoins(value: number): void {
    // Keep partial coins across pickups, including when the bonus changes.
    this.coinHundredths += Math.round(value * this.player.stats.coinMultiplier * 100);
    this.runCoins += Math.floor(this.coinHundredths / 100);
    this.coinHundredths %= 100;
  }

  private tick(dt: number): void {
    const screenW = this.app.screen.width,
      screenH = this.app.screen.height;
    const zoom = Math.max(screenW / 1500, screenH / 950, Math.min(screenW / 1280, screenH / 720));
    this.worldContainer.scale.set(zoom);

    if (this.state === 'MENU') {
      this.worldContainer.position.set(screenW * 0.5, screenH * 0.5);
      return;
    }

    if (this.state === 'DAWN_SWEEP') {
      this.dawnSweepTimer -= dt;
      this.atmosphere.update(dt, screenW, screenH, {
        active: false,
        originX: 0,
        originY: 0,
        currentX: 0,
        currentY: 0,
      });
      if (this.dawnSweepTimer <= 0) {
        this.finishRun(true);
      }
      return;
    }

    if (this.state !== 'PLAYING') {
      return;
    }

    // 1. Player movement
    const move = this.input.getMoveVector();
    this.player.update(dt, move, this.save, (x, y, r) => this.infiniteMap.resolveObstaclePush(x, y, r));

    // 2. Infinite map chunks & Folk Landmarks
    this.infiniteMap.update(this.player.x, this.player.y, dt);
    this.landmarks.update(dt, this.player.x, this.player.y, this.player.stats.landmarkRateBonus, {
      onLandmarkSpawned: (lm) => {
        this.ui.hud.showBanner(
          lm.kind === 'shrine' ? '罗盘异动 · 土地神龛' : '阴碑现世 · 镇魔古碑',
          lm.kind === 'shrine' ? '循罗盘前往驻留祈福可得神明庇佑！' : '踏碎古碑封印斩杀护碑恶鬼必得宝箱！',
        );
      },
      onShrineBlessed: (lm) => {
        this.audio.playShrineBless();
        const healed = this.player.heal(Math.round(this.player.stats.maxHp * 0.45));
        this.player.shrineBuffTimer = 30;
        this.player.recomputeStats(this.save);
        this.runCoins += 15;
        this.atmosphere.spawnDamageText(lm.x, lm.y - 16, `土地庇佑 +${healed}血`, 'heal');
        this.ui.hud.showBanner('土地显灵 · 香火庇佑', '恢复 45% 气血，30 秒内道法伤害与移速大幅提升！');
      },
      onSteleTriggered: (lm) => {
        this.audio.playThunderStrike();
        this.atmosphere.triggerShake(7, 0.25);
        const stage = this.director.getStage();
        const guardId = stage.watch >= 3 ? 'iron_corpse' : 'headless_soldier';
        this.enemies.spawnEnemy(guardId, lm.x, lm.y - 24, stage.hpMultiplier, {
          isSteleGuardian: true,
        });
        this.ui.hud.showBanner('古碑封印破碎', '护碑恶鬼现身！将其斩灭必掉道坛宝箱！');
      },
    });

    // 3. Five-Watches Wave Director
    this.director.update(
      dt,
      this.player.x,
      this.player.y,
      (screenW * 0.5) / zoom,
      (screenH * 0.5) / zoom,
      this.enemies,
      {
        onWatchChanged: (stage) => {
          this.atmosphere.setWatch(stage.watch);
          this.audio.playGongWatchChange();
          this.ui.hud.showBanner(stage.name, stage.motto);
        },
        onBannerEvent: (title, subtitle) => {
          this.audio.playGongWatchChange();
          this.ui.hud.showBanner(title, subtitle);
        },
        onDawnVictory: () => {
          this.triggerDawnVictorySequence();
        },
      },
    );

    if (this.state !== 'PLAYING') return;

    // 4. Update Monsters & Bosses
    let lethal: { cause: string; damage: number } | undefined;
    this.enemies.update(dt, this.player.x, this.player.y, this.player.radius, {
      onDangerCue: () => this.audio.playDanger(),
      onPlayerHit: (rawDmg, sx, sy, cause) => {
        if (lethal || this.state !== 'PLAYING') return;
        const taken = this.player.takeDamage(rawDmg, sx, sy);
        if (taken > 0) {
          this.audio.playPlayerHurt();
          this.atmosphere.playerHurt(sx - this.player.x, sy - this.player.y, taken / this.player.stats.maxHp);
          this.atmosphere.spawnDamageText(this.player.x, this.player.y - 65, `−${taken}`, 'hurt');
          if (this.player.hp <= 0) {
            lethal = { cause, damage: taken };
          }
        }
      },
      onEnemyKilled: (enemy) => {
        // Burning enemies can die between weapon updates.
        if (enemy.def.isBoss || enemy.isEliteSteleGuardian) {
          this.audio.playEnemyHit(false, 'fire', true, true);
          this.atmosphere.triggerShake(4.8, 0.23);
        }
        this.handleEnemyDrop(enemy);
      },
      onBossSummon: (enemyId, sx, sy) => {
        this.enemies.spawnEnemy(enemyId, sx, sy, this.director.getStage().hpMultiplier);
      },
    });

    // Resolve burns for the entire enemy step before taking the final score.
    if (lethal) this.finishRun(false, false, lethal);
    if (this.state !== 'PLAYING') return;

    // 5. Weapons & Five-Element Combat
    this.weapons.update(
      dt,
      this.player,
      this.enemies,
      this.spatial,
      this.landmarks,
      this.atmosphere,
      this.audio,
      {
        onEnemyKilled: (enemy, bonusCoins) => this.handleEnemyDrop(enemy, bonusCoins),
        onPropBroken: (px, py) => this.handlePropDrop(px, py),
      },
    );

    // 6. Pickups & Soul Gems
    this.pickups.update(dt, this.player.x, this.player.y, this.player.stats.pickupRadius, {
      onXp: (val) => {
        this.audio.playSoulPickup();
        this.player.addXp(val);
      },
      onCoin: (val) => {
        this.audio.playCoinPickup();
        this.collectCoins(val);
      },
      onHealRice: () => {
        this.audio.playShrineBless();
        const healed = this.player.heal(35);
        if (healed > 0) this.atmosphere.spawnDamageText(this.player.x, this.player.y - 57, `+${healed}`, 'heal');
      },
      onMagnetBanner: () => {
        this.audio.playBellChime();
        this.pickups.magnetizeAllSouls();
        this.ui.hud.showBanner('招魂幡起', '四方阴魂尽归道坛！');
      },
      onShockwaveBell: () => {
        this.audio.playGongWatchChange();
        this.atmosphere.triggerShake(9, 0.28);
        this.enemies.clearAllNormalEnemies((e) => this.handleEnemyDrop(e));
        this.ui.hud.showBanner('镇魂铜钟震响', '金音涤荡，宵小鬼祟尽皆伏诛！');
      },
      onFireWine: () => {
        this.audio.playTalismanCast();
        this.player.fireWineTimer = 8.0;
        this.atmosphere.spawnDamageText(this.player.x, this.player.y, '雄黄阳火!', 'crit');
      },
      onChest: () => {
        this.pendingChests++;
      },
    });

    if (this.player.advanceLevel(dt)) this.pendingLevelUps = 1;

    // 7. Atmosphere, Camera & HUD update
    const activeBoss = this.enemies.getActiveBoss();
    this.audio.setWatchState(this.director.currentWatch, Boolean(activeBoss));
    this.audio.setRegion(regionWeights(this.player.x, this.player.y));

    const { shakeOffsetX, shakeOffsetY } = this.atmosphere.update(
      dt,
      screenW,
      screenH,
      this.input.getJoystickVisual(),
      this.player.hp / this.player.stats.maxHp,
      zoom,
    );

    this.worldContainer.position.set(
      screenW * 0.5 - this.player.x * zoom + shakeOffsetX,
      screenH * 0.5 - this.player.y * zoom + shakeOffsetY,
    );

    const compassTargets = [...this.landmarks.getCompassTargets(), ...this.pickups.getChestCompassTargets()];

    this.ui.hud.update({
      player: this.player,
      stage: this.director.getStage(),
      elapsedSec: this.director.elapsedSec,
      kills: this.enemies.totalRunKills,
      runCoins: this.runCoins,
      boss: activeBoss,
      compassTargets,
      zoom,
      region: regionAt(this.player.x, this.player.y).name,
      sealed: Boolean(this.enemies.killsByEnemy.boss_drought_demon),
      barrage: this.weapons.barrageStatus,
      screenW,
      screenH,
    });

    if (this.pendingLevelUps || this.pendingChests) this.nextReward();
  }

  private nextReward() {
    if (this.pendingLevelUps > 0) {
      this.presentNextLevelUp();
      return;
    }
    if (this.pendingChests > 0) {
      this.pendingChests--;
      this.openDaoistChest();
      return;
    }
    this.ui.modals.hide();
    this.state = 'PLAYING';
  }

  private handleEnemyDrop(enemy: EnemyInstance, bonusCoins = 0): void {
    if (enemy.def.id === 'boss_drought_demon') this.ui.hud.showBanner('旱魃伏诛', '活到天亮，方能封棺镇魃。');
    this.pickups.spawnSoulGem(enemy.x, enemy.y, enemy.def.xpValue);

    if (enemy.def.isBoss || enemy.isEliteSteleGuardian) {
      this.pickups.spawn('chest', enemy.x, enemy.y, 1);
      for (let i = 0; i < (enemy.def.isBoss ? 6 : 3); i++) {
        this.pickups.spawn('coin', enemy.x + (Math.random() - 0.5) * 38, enemy.y + (Math.random() - 0.5) * 38, 5);
      }
      return;
    }

    if (bonusCoins > 0 || Math.random() < 0.035 + this.player.stats.luck * 0.03) {
      this.pickups.spawn('coin', enemy.x + 6, enemy.y, 2);
    }
  }

  private handlePropDrop(x: number, y: number): void {
    const roll = Math.random() - this.player.stats.luck * 0.08;
    if (roll < 0.04) {
      this.pickups.spawn('bell', x, y, 1);
    } else if (roll < 0.12) {
      this.pickups.spawn('banner', x, y, 1);
    } else if (roll < 0.22) {
      this.pickups.spawn('wine', x, y, 1);
    } else if (roll < 0.52) {
      this.pickups.spawn('rice', x, y, 35);
    } else {
      this.pickups.spawn('coin', x, y, 5);
    }
  }

  private upgradePool(): LevelUpChoice[] {
    const p = this.player;
    const gain = p.sealGainPct();
    const choices = getLevelUpPool(p.weapons, p.passives, p.focus, gain);
    const seal = choices.find((c) => c.id === 'seal');
    if (seal && seal.currentLevel > 0) {
      const before = Math.round((1 - p.stats.cooldownMultiplier) * 100);
      seal.intervalReduction = [before, before + gain];
      seal.description = `出手间隔再缩短 ${gain}%`;
    }
    return choices;
  }

  private drawChoices(
    count: number,
    pool = this.upgradePool(),
    previous: readonly LevelUpChoice[] = [],
  ): LevelUpChoice[] {
    return drawLevelUpChoices(pool, this.player.weapons, count, Math.random, previous);
  }

  private presentNextLevelUp(): void {
    // Level traits apply even when the only reward is an automatic supply.
    if (this.player.charDef.damagePerFiveLevels && this.player.level % 5 === 0)
      this.player.recomputeStats(this.save);
    const pool = this.upgradePool();
    const showModal = (previous: readonly LevelUpChoice[] = []) => {
      const isReroll = previous.length > 0;
      const choices = this.drawChoices(3, pool, previous);
      // A complete inventory offers no more build decisions. Collect the
      // supply in play so it never steals focus or releases a held pointer.
      if (choices.every((c) => c.kind.startsWith('fallback_'))) {
        const heal = this.player.hp < this.player.stats.maxHp;
        const amount = heal ? this.player.heal(45) : 35;
        if (!heal) this.runCoins += amount;
        this.atmosphere.spawnDamageText(
          this.player.x,
          this.player.y - 72,
          heal ? '气血 +' + amount : '铜钱 +35',
          heal ? 'heal' : 'crit',
        );
        if (heal) this.audio.playShrineBless();
        else this.audio.playCoinPickup();
        this.pendingLevelUps = 0;
        if (this.pendingChests) this.nextReward();
        return;
      }
      // Rerolls are deliberate. Keep the new hand on screen even when every item is owned.
      if (!isReroll && this.save.state.settings.autoEnhance) {
        const automatic = chooseEnhancement(choices, this.player);
        if (automatic) {
          this.applyChoice(automatic);
          this.autoCount++;
          this.pendingLevelUps = 0;
          this.ui.hud.showEnhancement(automatic, this.director.elapsedSec);
          this.audio.playUi('confirm');
          if (this.pendingChests) this.nextReward();
          return;
        }
      }
      if (!isReroll && this.state !== 'LEVEL_UP') {
        this.state = 'LEVEL_UP';
        this.input.releasePointer();
        this.audio.playLevelUp();
      }
      const rerollChanges = Math.min(choices.length, pool.length - choices.length);
      let active = true;
      this.ui.modals.showLevelUp({
        auto: this.enhancementControl(),
        level: this.player.level,
        choices,
        rerollChanges,
        rerollsLeft: this.player.rerollsLeft,
        onPick: (picked: LevelUpChoice) => {
          if (!active) return;
          active = false;
          this.applyChoice(picked);
          this.pendingLevelUps = 0;
          this.nextReward();
        },
        onReroll: () => {
          if (!active || !rerollChanges || this.player.rerollsLeft <= 0) return;
          active = false;
          this.player.rerollsLeft -= 1;
          this.audio.playTalismanCast();
          showModal(choices);
        },
      });
    };

    showModal();
  }

  private applyChoice(choice: LevelUpChoice): void {
    if (choice.kind === 'weapon') {
      this.player.addOrUpgradeWeapon(choice.id as WeaponId, this.save);
    } else if (choice.kind === 'passive') {
      this.player.addOrUpgradePassive(choice.id as PassiveId, this.save);
    } else if (choice.kind === 'fallback_heal') {
      this.player.heal(45);
    } else if (choice.kind === 'fallback_coins') {
      this.runCoins += 35;
    }
  }

  private openDaoistChest(): void {
    this.state = 'CHEST';
    this.input.releasePointer();
    const recipes = getAvailableEvolutions(this.player.weapons, this.player.passives);
    const items: ChestRewardItem[] = [];
    let coinsGained = 25 + Math.floor(Math.random() * 20);
    if (recipes.length) {
      this.audio.playBellChime();
      this.ui.modals.showEvolution(recipes, (recipe, id) => {
        this.player.evolveWeapon(recipe.from, id, this.save);
        this.save.recordEvolution(id);
        const def = WEAPONS[id];
        coinsGained += 40;
        this.audio.playChestOpen(true);
        this.ui.modals.showChestReward({
          title: '炼化大成',
          isEvolution: true,
          evolvedId: id,
          items: [
            { name: def.name, iconKey: def.iconKey, subtitle: def.levels[0].description, isEvolution: true },
          ],
          coinsGained,
          onClose: () => {
            this.runCoins += coinsGained;
            this.nextReward();
          },
        });
      });
      return;
    }

    // Standard 1 / 3 / 5 Talisman Roll based on Luck
    const luckRoll = Math.random() + this.player.stats.luck * 0.35;
    const drawCount = luckRoll > 1.02 ? 5 : luckRoll > 0.68 ? 3 : 1;
    if (drawCount === 5) coinsGained += 55;
    else if (drawCount === 3) coinsGained += 25;

    for (let i = 0; i < drawCount; i++) {
      // Chest upgrades only existing equipped items if possible, or grants new/coins
      const candidates = this.drawChoices(3).filter((c) => c.currentLevel > 0 || c.kind.startsWith('fallback_'));
      const pick = candidates[0] ?? this.drawChoices(1)[0];
      this.applyChoice(pick);
      items.push({
        name: pick.name,
        iconKey: pick.iconKey,
        subtitle: pick.kind.startsWith('fallback_') ? pick.description : `精进至 第 ${pick.nextLevel} 重`,
      });
    }

    this.audio.playChestOpen(false);
    this.ui.modals.showChestReward({
      title:
        drawCount === 5
          ? '道坛大吉 · 五签齐发！'
          : drawCount === 3
            ? '道坛吉兆 · 三签赐福！'
            : '道坛开箱 · 法器精进',
      isEvolution: false,
      items,
      coinsGained,
      onClose: () => {
        this.runCoins += coinsGained;
        this.nextReward();
      },
    });
  }

  private triggerDawnVictorySequence(): void {
    this.state = 'DAWN_SWEEP';
    this.dawnSweepTimer = 4.2;
    this.input.resetAll();
    this.audio.stopBgm();
    this.audio.playRoosterDawn();
    this.atmosphere.triggerDawnSweep();
    this.enemies.clearEverythingForDawn();
    this.runCoins += 120; // Dawn survival bonus!
    this.recordResult(true);
    this.ui.hud.showDawn(Boolean(this.enemies.killsByEnemy.boss_drought_demon));
  }

  private recordResult(victory: boolean) {
    if (this.recorded) return;
    this.recorded = true;
    this.save.recordRunEnd({
      coinsEarned: this.runCoins,
      killsByEnemy: this.enemies.killsByEnemy,
      survivalSec: this.director.elapsedSec,
      victory,
    });
  }

  private finishRun(victory: boolean, abandoned = false, finalBlow?: { cause: string; damage: number }): void {
    if (this.state === 'ENDED') return;
    this.state = 'ENDED';
    this.input.resetAll();
    this.audio.stopBgm();
    this.recordResult(victory);
    this.ui.hud.hide();
    const newlyUnlockedCharacters = this.save.state.unlockedCharacters.filter(
      (id) => !this.initialUnlocks.includes(id),
    );
    this.ui.modals.showRunEnd({
      autoCount: this.autoCount,
      finalBlow,
      sealed: victory && Boolean(this.enemies.killsByEnemy.boss_drought_demon),
      abandoned,
      victory,
      watchReached: this.director.currentWatch,
      survivalSec: this.director.elapsedSec,
      kills: this.enemies.totalRunKills,
      coinsEarned: this.runCoins,
      player: this.player,
      newlyUnlockedCharacters,
      onRetry: () => {
        this.startRun(this.activeCharId);
      },
      onBackToHub: () => {
        this.ui.modals.hide();
        this.ui.hud.hide();
        this.atmosphere.screenOverlayContainer.visible = false;
        this.worldContainer.visible = false;
        this.ui.hub.show();
        this.state = 'MENU';
      },
    });
  }
}
