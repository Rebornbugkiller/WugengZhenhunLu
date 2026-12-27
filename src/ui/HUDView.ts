import type { PixelBaker } from '../art/PixelBaker';
import type { EnemyInstance } from '../combat/EnemyManager';
import type { PlayerEntity } from '../combat/PlayerEntity';
import { MAX_PASSIVE_SLOTS, MAX_WEAPON_SLOTS } from '../combat/WeaponSystem';
import { PASSIVES } from '../config/passives';
import { TOTAL_SURVIVAL_SECONDS, type WatchStageConfig } from '../config/timeline';
import { WEAPONS } from '../config/weapons';
import { ELEMENT_META, ELEMENT_ORDER } from '../config/wuxing';
import type { CompassTarget } from '../world/LandmarkManager';
import { clockText } from './navigation';

type BarrageStatus = { name: string; charge: number; rank: number };
const BARRAGE_RANKS = ['一阶', '二阶', '三阶', '四阶', '五阶'];

function label(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text;
}

function fill(bar: HTMLElement, ratio: number) {
  const value = 'scaleX(' + Math.round(Math.max(0, Math.min(1, ratio)) * 10000) / 10000 + ')';
  if (bar.style.transform !== value) bar.style.transform = value;
}

export class HUDView {
  private readonly root = document.createElement('div');
  private readonly xpFill: HTMLElement;
  private readonly xpText: HTMLElement;
  private readonly hpFill: HTMLElement;
  private readonly hpTrace: HTMLElement;
  private readonly buffs: HTMLElement;
  private readonly barrage: HTMLElement;
  private readonly barrageName: HTMLElement;
  private readonly barrageRank: HTMLElement;
  private readonly barragePercent: HTMLElement;
  private readonly barrageFill: HTMLElement;
  private lastCharge = 0;
  private readonly enhancement: HTMLElement;
  private enhancementUntil = 0;
  private readonly weaponRow: HTMLElement;
  private readonly passiveRow: HTMLElement;
  private readonly wuxingBar: HTMLElement;
  private readonly watchNameEl: HTMLElement;
  private readonly watchTimerEl: HTMLElement;
  private readonly watchMottoEl: HTMLElement;
  private readonly killCountEl: HTMLElement;
  private readonly coinCountEl: HTMLElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly bossPanel: HTMLElement;
  private readonly bossTitleEl: HTMLElement;
  private readonly bossFillEl: HTMLElement;
  private readonly bossTrace: HTMLElement;
  private readonly bannerContainer: HTMLElement;
  private readonly compassContainer: HTMLElement;

  private dawn = document.createElement('div');
  private readonly baker: PixelBaker;
  private lastLevel = 0;
  private lastHealth = 0;
  private previousBoss: EnemyInstance | null = null;
  private readonly markers: {
    node: HTMLElement;
    arrow: HTMLElement;
    text: HTMLElement;
    x: number;
    y: number;
  }[] = [];
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private lastSlots: string[] = [];
  private lastEquipSignature = '';

  constructor(
    parent: HTMLElement,
    baker: PixelBaker,
    callbacks: {
      onTogglePause: () => void;
      onToggleMute: () => boolean;
    },
  ) {
    this.baker = baker;
    this.root.className = 'hud-root';
    this.root.style.display = 'none';

    this.root.innerHTML = `
      <div class="xp-bar-wrap">
        <div class="xp-bar-fill" id="hud-xp-fill"></div>
        <div class="xp-level-text" id="hud-xp-text">道行 1 重</div>
      </div>

      <div class="hud-top-row">
        <div class="hud-left-cluster">
          <div class="life-track"><div class="damage-trace" id="hud-hp-trace"></div><div id="hud-hp-fill"></div></div>
          <div class="equip-row" id="hud-weapons"></div>
          <div class="equip-row" id="hud-passives"></div>
          <div class="wuxing-bar" id="hud-wuxing"></div>
          <div id="hud-enhancement" role="status" hidden></div>
        </div>

        <div class="watch-plaque">
          <div class="watch-name" id="hud-watch-name">一更 · 戌亥初夜</div>
          <div class="watch-timer" id="hud-watch-timer">00:00 / 20:00</div>
          <div class="watch-motto" id="hud-watch-motto">天干物燥，小心火烛</div>
        </div>

        <div class="hud-right-cluster">
          <div class="hud-stats-box">
            <span style="color:#ff9c8f;">斩鬼 <strong id="hud-kills">0</strong></span>
            <span style="color:var(--talisman-gold);">铜钱 <strong id="hud-coins">0</strong></span>
          </div>
          <div class="hud-btn-group">
            <button class="hud-mini-btn" id="hud-btn-mute">声音 · 开</button>
            <button class="hud-mini-btn" id="hud-btn-pause">暂停　Esc</button>
          </div>
          <div id="hud-barrage" hidden>
            <div class="barrage-label"><span id="hud-barrage-name"></span><small id="hud-barrage-rank"></small><span id="hud-barrage-percent"></span></div>
            <div class="barrage-track" role="progressbar" aria-label="绝技蓄力" aria-valuemin="0" aria-valuemax="100"><div id="hud-barrage-fill"></div></div>
          </div>
          <div id="hud-buffs"></div>
        </div>
      </div>

      <div class="boss-bar-panel" id="hud-boss-panel" style="display:none;">
        <div class="boss-title" id="hud-boss-title">守更鬼王</div>
        <div class="boss-hp-track">
          <div class="damage-trace" id="hud-boss-trace"></div>
          <div class="boss-hp-fill" id="hud-boss-fill"></div>
        </div>
      </div>

      <div id="hud-banner-slot" role="status"></div>
      <div id="hud-compass-slot"></div>
    `;

    parent.append(this.root, this.dawn);

    this.xpFill = this.root.querySelector('#hud-xp-fill')!;
    this.xpText = this.root.querySelector('#hud-xp-text')!;
    this.hpFill = this.root.querySelector('#hud-hp-fill')!;
    this.hpTrace = this.root.querySelector('#hud-hp-trace')!;
    this.buffs = this.root.querySelector('#hud-buffs')!;
    this.barrage = this.root.querySelector('#hud-barrage')!;
    this.barrageName = this.root.querySelector('#hud-barrage-name')!;
    this.barrageRank = this.root.querySelector('#hud-barrage-rank')!;
    this.barragePercent = this.root.querySelector('#hud-barrage-percent')!;
    this.barrageFill = this.root.querySelector('#hud-barrage-fill')!;
    this.enhancement = this.root.querySelector('#hud-enhancement')!;
    this.weaponRow = this.root.querySelector('#hud-weapons')!;
    this.passiveRow = this.root.querySelector('#hud-passives')!;
    this.wuxingBar = this.root.querySelector('#hud-wuxing')!;
    this.watchNameEl = this.root.querySelector('#hud-watch-name')!;
    this.watchTimerEl = this.root.querySelector('#hud-watch-timer')!;
    this.watchMottoEl = this.root.querySelector('#hud-watch-motto')!;
    this.killCountEl = this.root.querySelector('#hud-kills')!;
    this.coinCountEl = this.root.querySelector('#hud-coins')!;
    this.muteBtn = this.root.querySelector('#hud-btn-mute')!;
    this.bossPanel = this.root.querySelector('#hud-boss-panel')!;
    this.bossTitleEl = this.root.querySelector('#hud-boss-title')!;
    this.bossFillEl = this.root.querySelector('#hud-boss-fill')!;
    this.bossTrace = this.root.querySelector('#hud-boss-trace')!;
    this.bannerContainer = this.root.querySelector('#hud-banner-slot')!;
    this.compassContainer = this.root.querySelector('#hud-compass-slot')!;

    this.root.querySelector('#hud-btn-pause')!.addEventListener('click', (e) => {
      e.stopPropagation();
      callbacks.onTogglePause();
    });

    this.muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const unmuted = callbacks.onToggleMute();
      this.muteBtn.textContent = `声音 · ${unmuted ? '开' : '静'}`;
    });
  }

  show(audioEnabled: boolean): void {
    this.lastEquipSignature = '';
    this.lastLevel = 0;
    this.lastHealth = 0;
    this.lastCharge = 0;
    this.enhancement.hidden = true;
    this.enhancementUntil = 0;
    this.barrage.hidden = true;
    this.previousBoss = null;
    this.lastSlots = [];
    this.muteBtn.textContent = `声音 · ${audioEnabled ? '开' : '静'}`;
    this.root.style.display = 'block';
    this.bossPanel.style.display = 'none';
  }

  hide(): void {
    this.root.style.display = 'none';
    this.dawn.className = '';
    this.dawn.replaceChildren();
    this.bannerContainer.innerHTML = '';
    for (const marker of this.markers) marker.node.hidden = true;
  }

  showDawn(sealed: boolean) {
    this.hide();
    this.dawn.className = 'finale ' + (sealed ? 'sealed' : 'sunrise');
    this.dawn.innerHTML =
      '<div><h1>' +
      (sealed ? '封棺镇魃' : '金鸡破晓') +
      '</h1><p>' +
      (sealed ? '金锁封棺，地火尽息。此后百年，山河无恙。' : '晨光穿雾，百鬼归山。村口又响起了第一声鸡鸣。') +
      '</p></div>';
  }

  showEnhancement(item: { iconKey: string; name: string; nextLevel: number }, elapsed: number) {
    this.enhancement.innerHTML = `<img src="${this.baker.getIconUrl(item.iconKey)}" alt="">
      <span><small>自动强化</small>${item.name} <b>${item.nextLevel} 级</b></span>`;
    this.enhancement.hidden = false;
    this.enhancementUntil = elapsed + 2.8;
    this.accent(this.enhancement, '#9fdfcc');
  }

  showBanner(title: string, subtitle: string): void {
    // At entry the watch and region are already on the timer. Leave only the objective.
    this.bannerContainer.innerHTML = `
      <div class="watch-banner">
        ${!this.lastLevel && subtitle ? '' : `<div class="watch-banner-title">${title}</div>`}
        ${subtitle ? `<div class="watch-banner-sub">${subtitle}</div>` : ''}
      </div>
    `;
  }

  private accent(node: HTMLElement, color: string) {
    const parent = this.root.parentElement!;
    if (
      this.reducedMotion.matches ||
      parent.classList.contains('quiet-flash') ||
      parent.classList.contains('quiet-motion')
    )
      return;
    node.animate(
      [
        { boxShadow: '0 0 0 transparent' },
        { boxShadow: '0 0 0.72rem ' + color, offset: 0.18 },
        { boxShadow: '0 0 0 transparent' },
      ],
      { duration: 420, easing: 'ease-out' },
    );
  }

  private updateBarrage(player: PlayerEntity, status?: BarrageStatus) {
    const id = player.charDef.id;
    if (!status || (id !== 'sword_immortal' && id !== 'talisman_master')) {
      if (!this.barrage.hidden) this.barrage.hidden = true;
      this.lastCharge = 0;
      return;
    }
    if (this.barrage.hidden || this.barrage.dataset.hero !== id) {
      this.barrage.dataset.hero = id;
      this.barrage.hidden = false;
      this.lastCharge = 0;
    }
    const charge = Math.max(0, Math.min(1, status.charge));
    const rank = Math.max(1, Math.min(BARRAGE_RANKS.length, Math.floor(status.rank)));
    label(this.barrageName, status.name);
    label(this.barrageRank, BARRAGE_RANKS[rank - 1]);
    const pct = String(Math.floor(charge * 100));
    if (this.barragePercent.textContent !== pct + '%') {
      this.barragePercent.textContent = pct + '%';
      this.barrageFill.parentElement!.setAttribute('aria-valuenow', pct);
    }
    fill(this.barrageFill, charge);
    if (this.lastCharge - charge > 0.5)
      this.accent(this.barrageFill.parentElement!, id === 'sword_immortal' ? '#adebdc' : '#ff9c64');
    this.lastCharge = charge;
  }

  update(params: {
    player: PlayerEntity;
    stage: WatchStageConfig;
    elapsedSec: number;
    kills: number;
    runCoins: number;
    boss: EnemyInstance | null;
    compassTargets: CompassTarget[];
    region: string;
    zoom: number;
    sealed: boolean;
    screenW: number;
    screenH: number;
    barrage?: BarrageStatus;
  }): void {
    const { player, stage, elapsedSec, kills, runCoins, boss, compassTargets, screenW, screenH } = params;

    if (!this.enhancement.hidden && elapsedSec >= this.enhancementUntil) this.enhancement.hidden = true;

    // The red bar responds immediately. The gold underlay preserves the size of a hit.
    if (player.level !== this.lastLevel) {
      this.xpFill.style.transition = 'none';
      if (this.lastLevel) this.accent(this.xpFill.parentElement!, '#a8f5d8');
    } else if (this.xpFill.style.transition) this.xpFill.style.removeProperty('transition');
    fill(this.xpFill, player.levelProgress);
    const hp = player.hp / player.stats.maxHp;
    fill(this.hpFill, hp);
    fill(this.hpTrace, hp);
    if (this.lastHealth !== player.hp || !this.lastLevel) {
      this.root.classList.toggle('low-life', hp <= 0.3);
      if (this.lastLevel && (player.hp < this.lastHealth || player.hp - this.lastHealth > 3))
        this.accent(this.hpFill.parentElement!, player.hp < this.lastHealth ? '#ff5b46' : '#8ed7ad');
    }
    const wait = Math.ceil(player.levelDelay);
    const pending =
      player.xp >= player.xpToNext && wait > 0 && elapsedSec + wait < TOTAL_SURVIVAL_SECONDS
        ? `　·　魂火已存，${wait} 秒后升级`
        : '';
    label(this.xpText, `道行 ${player.level} 重 ｜ 气血 ${Math.ceil(player.hp)}/${player.stats.maxHp}${pending}`);
    this.lastHealth = player.hp;
    this.lastLevel = player.level;
    this.updateBarrage(player, params.barrage);
    label(
      this.buffs,
      [
        player.shrineBuffTimer > 0 ? '庇佑 ' + Math.ceil(player.shrineBuffTimer) + '秒' : '',
        player.fireWineTimer > 0 ? '阳火 ' + Math.ceil(player.fireWineTimer) + '秒' : '',
        player.wardActive ? '护命' : '',
      ]
        .filter(Boolean)
        .join('　'),
    );

    // Watch Timer
    label(this.watchNameEl, stage.name.split(' ')[0] + '　·　' + params.region);
    label(this.watchTimerEl, clockText(elapsedSec) + ' / ' + clockText(TOTAL_SURVIVAL_SECONDS));
    label(
      this.watchMottoEl,
      elapsedSec >= 1120
        ? (params.sealed ? '旱魃已伏诛' : '破晓倒计时') +
            '　' +
            Math.ceil(TOTAL_SURVIVAL_SECONDS - elapsedSec) +
            ' 秒'
        : stage.motto,
    );

    label(this.killCountEl, String(kills));
    label(this.coinCountEl, String(runCoins));

    // Boss HP Bar
    if (boss && boss.active) {
      this.bossPanel.style.display = 'block';
      const ratio = Math.max(0, Math.min(1, boss.hp / boss.maxHp));
      label(this.bossTitleEl, `${boss.def.name}　${Math.ceil(ratio * 100)}%`);
      this.bossTrace.style.transition = boss === this.previousBoss ? '' : 'none';
      fill(this.bossFillEl, ratio);
      fill(this.bossTrace, ratio);
    } else {
      this.bossPanel.style.display = 'none';
    }
    this.previousBoss = boss;

    // Only rebuild Equipment & WuXing DOM when equipment levels change
    const sig =
      String(player.focus) +
      player.weaponOrder.map((w) => `${w}:${player.weapons.get(w)}`).join(',') +
      '|' +
      player.passiveOrder.map((p) => `${p}:${player.passives.get(p)}`).join(',');
    if (sig !== this.lastEquipSignature) {
      this.lastEquipSignature = sig;
      this.renderEquipmentAndWuXing(player);
    }

    // Render off-screen folk compass markers
    if (boss) compassTargets.unshift({ x: boss.x, y: boss.y, label: '鬼王', color: '#ff8e6a' });
    this.renderCompassMarkers(player.x, player.y, compassTargets, screenW, screenH, params.zoom);
  }

  private renderEquipmentAndWuXing(player: PlayerEntity): void {
    let wHtml = '';
    for (let i = 0; i < MAX_WEAPON_SLOTS; i++) {
      const wid = player.weaponOrder[i];
      if (!wid) {
        wHtml += `<div class="equip-slot"></div>`;
        continue;
      }
      const def = WEAPONS[wid];
      const lv = player.weapons.get(wid) ?? 1;
      const el = ELEMENT_META[def.element];
      wHtml += `
        <div class="equip-slot ${def.isEvolved ? 'evolved' : ''}" title="${def.name}">
          <span class="equip-el-dot" style="background:${el.color};"></span>
          <img class="equipment-art" src="${this.baker.getIconUrl(def.iconKey)}" width="24" height="24" />
          <span class="equip-lvl">${def.isEvolved ? '炼' : lv}</span>
        </div>
      `;
    }
    this.weaponRow.innerHTML = wHtml;

    let pHtml = '';
    for (let i = 0; i < MAX_PASSIVE_SLOTS; i++) {
      const pid = player.passiveOrder[i];
      if (!pid) {
        pHtml += `<div class="equip-slot"></div>`;
        continue;
      }
      const def = PASSIVES[pid];
      const lv = player.passives.get(pid) ?? 1;
      const el = ELEMENT_META[def.element];
      pHtml += `
        <div class="equip-slot" title="${def.name}">
          <span class="equip-el-dot" style="background:${el.color};"></span>
          <img class="equipment-art" src="${this.baker.getIconUrl(def.iconKey)}" width="22" height="22" />
          <span class="equip-lvl">${lv}</span>
        </div>
      `;
    }
    this.passiveRow.innerHTML = pHtml;
    const slots = [...this.weaponRow.children, ...this.passiveRow.children];
    const next = slots.map((slot) => slot.getAttribute('title') + ':' + slot.textContent?.trim());
    if (this.lastSlots.length) {
      slots.forEach((slot, i) => {
        if (next[i] !== this.lastSlots[i]) this.accent(slot as HTMLElement, '#ffcf71');
      });
    }
    this.lastSlots = next;

    const wx = player.wuxingState;
    const nodes = ELEMENT_ORDER.map((el) => {
      const meta = ELEMENT_META[el];
      const lit = wx.activeElements.has(el);
      return `<span class="wuxing-node ${lit ? 'lit' : ''}" style="${
        lit ? `border-color:${meta.color};background:rgba(25,30,45,0.92);color:${meta.color};` : ''
      }">${meta.name}${wx.counts[el] > 0 ? wx.counts[el] : ''}</span>`;
    }).join('');

    const pills = wx.activeSynergies
      .map((s) => `<span class="synergy-pill" title="${s.formulaLabel}：${s.description}">${s.name}</span>`)
      .join('');

    this.wuxingBar.innerHTML = nodes + pills;
  }

  private renderCompassMarkers(
    playerX: number,
    playerY: number,
    targets: CompassTarget[],
    screenW: number,
    screenH: number,
    zoom: number,
  ): void {
    const unit = Math.min(screenW / 80, screenH / 45);
    const cx = screenW / 2,
      cy = screenH / 2;
    const edgeX = cx - unit * 4.7,
      edgeY = cy - unit * 1.3;
    // Keep markers out of the combat lane and clear of the watch, health and boss bars.
    let count = 0;
    for (const target of targets) {
      if (count >= 10) break;
      const dx = (target.x - playerX) * zoom,
        dy = (target.y - playerY) * zoom;
      if (Math.abs(dx) < cx - unit && Math.abs(dy) < cy - unit) continue;
      const dist = Math.max(1, Math.round(Math.hypot(dx, dy) / zoom / 32));
      const scale = Math.min(edgeX / (Math.abs(dx) || 1), edgeY / (Math.abs(dy) || 1));
      const x = cx + dx * scale;
      const top = (x > screenW - unit * 19 && this.barrage.hidden ? 7.8 : 11.4) * unit;
      const bottom = screenH - (this.previousBoss && Math.abs(x - cx) < unit * 20 ? 5.6 : 1.4) * unit;
      let y = Math.min(bottom, Math.max(top, cy + dy * scale));
      const step = (y < cy ? 1 : -1) * unit * 2;
      // Reuse DOM nodes even while moving. Rebuilding several labels each frame can
      // force text shaping and GC during late waves.
      for (let i = 0; i < count; i++) {
        const used = this.markers[i];
        if (Math.abs(used.x - x) < unit * 9 && Math.abs(used.y - y) < unit * 1.8) {
          y += step;
          i = -1;
        }
      }
      if (y < top || y > bottom || (Math.abs(x - cx) < edgeX - unit && Math.abs(y - cy) < unit * 9)) continue;
      if (!this.markers[count]) {
        const node = document.createElement('div');
        node.className = 'compass-marker';
        const arrow = document.createElement('i'),
          text = document.createElement('span');
        node.append(arrow, text);
        this.compassContainer.append(node);
        this.markers.push({ node, arrow, text, x, y });
      }
      const marker = this.markers[count++];
      marker.x = x;
      marker.y = y;
      if (marker.node.hidden) marker.node.hidden = false;
      marker.node.style.left = Math.round(x) + 'px';
      marker.node.style.top = Math.round(y) + 'px';
      marker.node.style.color = target.color;
      marker.arrow.style.transform = 'rotate(' + Math.atan2(dy, dx).toFixed(2) + 'rad)';
      label(marker.text, target.label + ' ' + dist + '丈');
    }
    for (let i = count; i < this.markers.length; i++) {
      if (!this.markers[i].node.hidden) this.markers[i].node.hidden = true;
    }
  }
}
