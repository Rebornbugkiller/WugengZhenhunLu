import type { EnemyId } from '../config/enemies';
import {
  TIMED_EVENTS, TOTAL_SURVIVAL_SECONDS, getWatchStageAtTime,
  type TimedWaveEvent, type WatchStageConfig,
} from '../config/timeline';
import { REGIONS, regionAt, regionWeights, type RegionId } from '../world/regions';
import type { EnemyManager } from './EnemyManager';

const PROCESSIONS: Record<RegionId, [string, string]> = {
  village: ['白幡借道', '纸人送葬，沿纸阵缺口突围。'],
  town: ['冥轿过街', '红绫横封街巷，避开花轿的来路。'],
  tomb: ['百甲夜行', '墓道有阴兵列阵，横移避开枪锋。'],
};

const LOCAL_ENEMIES: Record<RegionId, EnemyId[][]> = {
  village: [['paper_boy', 'wandering_soul'], ['qing_jiangshi', 'paper_boy'], ['poison_toad', 'qing_jiangshi']],
  town: [['paper_boy','walking_corpse'], ['ghost_lantern','night_bat','paper_boy','paper_boy'], ['weeping_bride','night_bat']],
  tomb: [['walking_corpse','walking_corpse'], ['qing_jiangshi','walking_corpse'], ['headless_soldier','headless_soldier']],
};

export class WaveDirector {
  elapsedSec = 0;
  currentWatch = 1;
  private spawnAccum = 0;
  private nextEvent = 0;
  private victoryTriggered = false;
  private processionAt = 32;
  private readonly visited = new Set<RegionId>();

  reset(): void {
    this.elapsedSec = 0;
    this.currentWatch = 1;
    this.spawnAccum = 0;
    this.nextEvent = 0;
    this.victoryTriggered = false;
    this.processionAt = 32;
    this.visited.clear();
  }

  getStage(): WatchStageConfig {
    return getWatchStageAtTime(this.elapsedSec);
  }

  update(
    dt: number,
    playerX: number,
    playerY: number,
    viewHalfW: number,
    viewHalfH: number,
    enemyMgr: EnemyManager,
    callbacks: {
      onWatchChanged: (stage: WatchStageConfig) => void;
      onBannerEvent: (title: string, subtitle: string) => void;
      onDawnVictory: () => void;
    },
  ): void {
    if (this.victoryTriggered || dt <= 0) return;
    if (this.elapsedSec === 0) {
      // A few souls are already in the courtyard when the first frame appears.
      // Every subsequent ordinary reinforcement enters from off-camera.
      enemyMgr.spawnEnemy('wandering_soul', playerX + 253, playerY - 48);
      enemyMgr.spawnEnemy('wandering_soul', playerX - 218, playerY + 150);
      enemyMgr.spawnEnemy('paper_boy', playerX + 427, playerY + 126);
      enemyMgr.spawnEnemy('walking_corpse', playerX - 466, playerY - 104);
      enemyMgr.spawnEnemy('wandering_soul', playerX - 86, playerY - 259);
    }
    this.elapsedSec += dt;
    if (this.elapsedSec + 1e-8 >= TOTAL_SURVIVAL_SECONDS) {
      this.elapsedSec = TOTAL_SURVIVAL_SECONDS;
      this.victoryTriggered = true;
      callbacks.onDawnVictory();
      return;
    }

    const stage = this.getStage();
    enemyMgr.setView(viewHalfW, viewHalfH);
    enemyMgr.paperDashEnabled = stage.watch > 1;
    const changed = stage.watch !== this.currentWatch;
    this.currentWatch = stage.watch;
    let gate: TimedWaveEvent | undefined;
    while (this.nextEvent < TIMED_EVENTS.length && TIMED_EVENTS[this.nextEvent].timeSec <= this.elapsedSec) {
      const ev = TIMED_EVENTS[this.nextEvent++];
      this.executeTimedEvent(ev, stage, playerX, playerY, viewHalfW, viewHalfH, enemyMgr);
      if (!ev.bannerTitle) continue;
      if (changed && ev.timeSec === stage.startSec) gate = ev;
      else callbacks.onBannerEvent(ev.bannerTitle, ev.bannerSub ?? '');
    }
    // The watch and its guardian share a gong. Do not overwrite either with a
    // concurrent local encounter or alter the persistent name in WATCH_STAGES.
    if (changed) {
      callbacks.onWatchChanged(gate ? { ...stage, name: gate.bannerTitle!, motto: gate.bannerSub! } : stage);
    }
    const region = regionAt(playerX, playerY);
    if (!this.visited.has(region.id)) {
      this.visited.add(region.id);
      if (this.visited.size > 1) this.processionAt = Math.min(this.processionAt, this.elapsedSec + 6);
    }
    if (this.elapsedSec >= this.processionAt && this.elapsedSec < 1100 &&
        !TIMED_EVENTS.some(ev => Math.abs(ev.timeSec - this.elapsedSec) < 13)) {
      enemyMgr.startProcession(region.id, playerX, playerY, stage.watch);
      callbacks.onBannerEvent(...PROCESSIONS[region.id]);
      this.processionAt = this.elapsedSec + 84 - stage.watch * 4;
    }

    const activeCount = enemyMgr.activeEnemies.length;
    if (activeCount >= stage.maxAlive) return;
    // Give the starter a few casts between reinforcements while the player
    // makes their first choices. The original density returns by minute three.
    const opening = 0.52 + 0.48 * Math.min(1, this.elapsedSec / 180);
    this.spawnAccum += stage.spawnPerSec * opening * (activeCount < stage.minAlive ? 1.65 : 1) * dt;
    if (this.spawnAccum < 1) return;
    const weights = regionWeights(playerX, playerY);
    while (this.spawnAccum >= 1 && enemyMgr.activeEnemies.length < stage.maxAlive) {
      this.spawnAccum -= 1;
      const enemyId = this.pickFromPool(stage, weights);
      const angle = Math.random() * Math.PI * 2;
      const nx = Math.cos(angle), ny = Math.sin(angle);
      // Intersect a ray with an expanded camera rectangle. The old radial ring
      // left the middle of the screen quiet for as long as fifteen seconds.
      const distance = Math.min((viewHalfW + 57) / Math.abs(nx), (viewHalfH + 57) / Math.abs(ny));
      enemyMgr.spawnEnemy(enemyId, playerX + nx * distance, playerY + ny * distance, stage.hpMultiplier,
        enemyId === 'night_bat' ? { flockDirX: -nx, flockDirY: -ny } : undefined);
    }
  }

  private executeTimedEvent(
    ev: TimedWaveEvent, stage: WatchStageConfig, x: number, y: number,
    halfW: number, halfH: number, mgr: EnemyManager,
  ): void {
    const angle = Math.random() * Math.PI * 2;
    if (ev.type === 'boss') {
      const side = Math.cos(angle) < 0 ? -1 : 1;
      mgr.spawnEnemy(ev.enemyId, x + side * Math.min(490, halfW * 0.7), y + Math.sin(angle) * halfH * 0.45);
    } else if (ev.type === 'ring_ambush') {
      mgr.startAmbush(ev.enemyId, x, y, ev.count, Math.max(245, Math.min(320, halfH * 0.8)), stage.hpMultiplier);
    } else {
      const nx = Math.cos(angle), ny = Math.sin(angle);
      const distance = Math.min((halfW + 135) / Math.abs(nx), (halfH + 135) / Math.abs(ny));
      for (let i = 0; i < ev.count; i++) {
        mgr.spawnEnemy(ev.enemyId, x + nx * distance + (Math.random() - 0.5) * 140,
          y + ny * distance + (Math.random() - 0.5) * 140, stage.hpMultiplier, {
            flockDirX: -nx, flockDirY: -ny,
          });
      }
    }
  }

  private pickFromPool(stage: WatchStageConfig, regionMix: number[]): EnemyId {
    if (Math.random() < 0.28) {
      let regionRoll = Math.random();
      const index = regionMix.findIndex(w => (regionRoll -= w) <= 0);
      const id = REGIONS[Math.max(0, index)].id;
      const local = LOCAL_ENEMIES[id][Math.min(stage.watch - 1, 2)];
      return local[Math.floor(Math.random() * local.length)];
    }
    let total = 0;
    for (const item of stage.pool) total += item.weight;
    let roll = Math.random() * total;
    for (const item of stage.pool) {
      roll -= item.weight;
      if (roll <= 0) return item.enemyId;
    }
    return stage.pool[0].enemyId;
  }
}
