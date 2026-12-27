import type { PixelBaker } from '../art/PixelBaker';
import type { FolkAudioEngine } from '../audio/FolkAudioEngine';
import { CHARACTER_LIST, CHARACTERS, type CharacterId } from '../config/characters';
import { ENEMY_LIST } from '../config/enemies';
import { PASSIVES, PASSIVE_LIST } from '../config/passives';
import { UPGRADE_LIST, getUpgradeCost, type UpgradeId } from '../config/upgrades';
import { EVOLUTIONS, WEAPONS } from '../config/weapons';
import { WUXING_SYNERGIES, FOCUS } from '../config/wuxing';
import type { SaveManager, SaveData } from '../core/SaveManager';
import { clockText, focusFirst } from './navigation';

const tabs = { play: '择人入夜', temple: '道观修行', compendium: '百鬼图鉴', settings: '游戏设置' };
type HubTab = keyof typeof tabs | 'home';

export class TitleAndHubUI {
  private readonly root = document.createElement('div');
  private tab: HubTab = 'home';
  private selected: CharacterId = 'lin_jiu';
  private lastPlayable: CharacterId = 'lin_jiu';
  private journal = 0;
  private refund = false;
  constructor(
    parent: HTMLElement,
    private baker: PixelBaker,
    private save: SaveManager,
    private audio: FolkAudioEngine,
    private start: (id: CharacterId) => void,
  ) {
    this.root.className = 'menu-screen';
    parent.append(this.root);
    this.root.addEventListener('click', (e) => {
      const button = (e.target as HTMLElement).closest('button');
      if (!button || button.disabled) return;
      const d = button.dataset;
      let focus = '[data-first]';
      if (button.id === 'exit-game') {
        window.close();
        return;
      }
      if (d.tab) {
        if (d.tab === 'home') focus = '#btn-' + this.tab;
        this.tab = d.tab as HubTab;
        if (this.tab === 'play' && !this.save.state.unlockedCharacters.includes(this.selected)) {
          this.selected = this.lastPlayable;
        }
        this.refund = false;
      } else if (d.char) {
        this.pickCharacter(d.char as CharacterId);
        return;
      } else if (button.id === 'btn-start-run') {
        if (this.save.state.unlockedCharacters.includes(this.selected)) this.start(this.selected);
        return;
      } else if (d.buy) {
        this.save.buyUpgrade(d.buy as UpgradeId);
        focus = '[data-buy="' + d.buy + '"]';
      } else if (d.refund !== undefined) {
        if (this.refund) this.save.refundAllUpgrades();
        this.refund = !this.refund;
        focus = '[data-refund]';
      } else if (d.book !== undefined) {
        this.journal = Number(d.book);
        focus = '[data-book="' + d.book + '"]';
      } else if (d.toggle) {
        const key = d.toggle as keyof SaveData['settings'];
        this.save.updateAudioSettings({ [key]: !this.save.state.settings[key] });
        this.audio.applySettings(this.save.state.settings);
        focus = '[data-toggle="' + key + '"]';
      }
      this.render(focus);
    });
    this.root.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (!input.dataset.volume) return;
      this.save.updateAudioSettings({ [input.dataset.volume]: Number(input.value) / 100 });
      input.nextElementSibling!.textContent = input.value + '%';
      this.audio.applySettings(this.save.state.settings);
    });
    this.render();
  }

  show() {
    this.root.hidden = false;
    this.tab = 'home';
    this.render();
  }
  hide() {
    this.root.hidden = true;
    this.root.replaceChildren();
  }
  private img(key: string) {
    return '<img class="icon" alt="" src="' + this.baker.getIconUrl(key) + '">';
  }
  private render(focus = '[data-first]') {
    const state = this.save.state;
    const home = this.tab === 'home';
    const layer = this.root.parentElement!;
    layer.classList.toggle('quiet-flash', state.settings.reduceFlash);
    layer.classList.toggle('quiet-motion', state.settings.reduceShake);
    const refresh = Boolean(this.root.querySelector('.inner.' + this.tab));
    this.root.classList.toggle('refresh', refresh);
    this.root.classList.toggle('home', home);
    const sparks = Array.from(
      { length: 32 },
      (_, i) =>
        `<i style="left:${(i * 43) % 99}%;animation-delay:-${i * 1.27}s;animation-duration:${7 + (i % 8)}s"></i>`,
    ).join('');
    this.root.innerHTML = `
      <div class="embers">${sparks}</div>
      ${
        home
          ? `<div class="front">
        <div class="wordmark"><img alt="五更镇魂录" src="./paint/logo.png"><span class="seal">志怪</span></div>
        <div class="verse">夜行百鬼间 · 守得五更明</div>
        <nav>${Object.entries(tabs)
          .map(
            ([k, v], i) =>
              `<button id="btn-${k}" data-tab="${k}" ${i === 0 ? 'data-first' : ''}><span>${i === 0 ? '开始游戏' : v}</span></button>`,
          )
          .join('')}</nav>
      </div>
      <footer><span><kbd>↑</kbd><kbd>↓</kbd> 选择　<kbd>Enter</kbd> 确认</span><span>${state.sealedVictories ? '封棺镇魃　◆　' : ''}五更镇魂录　壹 · 壹 · 壹　${location.protocol === 'wugeng:' ? '<button id="exit-game">退出游戏</button>' : ''}</span></footer>`
          : `<section class="inner ${this.tab}">
        <header><button class="back" data-tab="home" data-back>‹　返回</button><h1>${tabs[this.tab as keyof typeof tabs]}</h1><div class="money">${this.img('pickup_coin')} ${state.coins}</div></header>
        <main>${this.tab === 'play' ? this.characters() : this.tab === 'temple' ? this.temple() : this.tab === 'compendium' ? this.book() : this.settings()}</main>
        <footer><span><kbd>←</kbd><kbd>→</kbd>${this.tab === 'play' ? ' 或 <kbd>1–6</kbd>' : ''} 选择　<kbd>Enter</kbd> 确认　<kbd>Esc</kbd> 返回</span>
          <span>${this.tab === 'compendium' ? '↑ ↓ 翻阅　　' : ''}最长存活　${clockText(state.bestSurvivalSec)}　　斩鬼　${state.totalKills}　　破晓　${state.victories}　　封棺　${state.sealedVictories}</span></footer>
      </section>`
      }`;
    focusFirst(this.root, focus);
  }

  private characters() {
    return `<div class="roster" role="group" aria-label="选择守夜人">${CHARACTER_LIST.map((c, i) => {
      const owned = this.save.state.unlockedCharacters.includes(c.id);
      const selected = c.id === this.selected;
      const newHero = c.id === 'sword_immortal' || c.id === 'talisman_master';
      const col = newHero ? (c.id === 'sword_immortal' ? 0 : 1) : i;
      return `<button class="portrait ${selected ? 'picked' : ''} ${owned ? '' : 'locked'}" data-char="${c.id}" data-key="Digit${i + 1}" aria-pressed="${selected}">
        <div class="face"><img alt="" draggable="false" src="./paint/portraits${newHero ? '2' : ''}.png" style="width:${newHero ? 200 : 400}%;left:-${col * 100}%"></div>
        <kbd>${i + 1}</kbd>
        <span class="ink-name">${c.name}</span><small>${c.title}</small>
        ${!owned ? '<b>未解锁</b>' : newHero ? '<b class="newcomer">新</b>' : ''}</button>`;
    }).join('')}</div><div class="profile" aria-live="polite">${this.characterInfo()}</div>`;
  }

  private pickCharacter(id: CharacterId) {
    const playable = this.save.state.unlockedCharacters.includes(id);
    if (playable) this.lastPlayable = id;
    if (id !== this.selected) {
      this.selected = id;
      this.root.querySelectorAll<HTMLButtonElement>('[data-char]').forEach((button) => {
        const picked = button.dataset.char === id;
        button.classList.toggle('picked', picked);
        button.setAttribute('aria-pressed', String(picked));
      });
      // Keep the atlas and its transition mounted while the player browses the six portraits.
      this.root.querySelector('.profile')!.innerHTML = this.characterInfo();
    }
    focusFirst(this.root, playable ? '#btn-start-run' : '[data-char="' + id + '"]');
  }

  private characterInfo() {
    const chosen = CHARACTERS[this.selected];
    const open = this.save.state.unlockedCharacters.includes(this.selected);
    const weapon = WEAPONS[chosen.startingWeapon];
    const enhanced = this.selected === 'sword_immortal' || this.selected === 'talisman_master';
    return `<div class="character-info">
      <div class="starter">${this.img(weapon.iconKey)}<div><small>初持法器</small><h3>${weapon.name}</h3></div></div>
      <div class="trait"><h3>${chosen.traitName} <small>气血 ${chosen.baseStats.maxHp}　移速 ${chosen.baseStats.moveSpeed}</small></h3><p>${chosen.traitDesc}</p></div>
      <button id="btn-start-run" class="primary" data-first ${open ? '' : 'disabled'}>${open ? '入夜镇魂' : '尚未解锁'}</button>
    </div>
    <p class="instruction">${!open ? chosen.unlockDesc : enhanced ? '远程自动施法　·　道行达到 1、10、25、45、60 重时，绝技依次提升至五阶' : 'WASD 或鼠标拖动走位　·　自动施法　·　拾取魂火升级　·　存活 20 分钟通关'}</p>`;
  }

  private temple() {
    const state = this.save.state;
    return `<div class="intro">以铜钱敬奉祖师，所学道法将在之后每一夜生效。</div>
      <div class="upgrades">${UPGRADE_LIST.map((d, i) => {
        const lv = this.save.getUpgradeLevel(d.id);
        const price = getUpgradeCost(d, lv);
        return `<button class="upgrade" data-buy="${d.id}" ${i === 0 ? 'data-first' : ''} ${lv >= d.maxLevel || price > state.coins ? 'disabled' : ''}>
        ${this.img(['icon_gourd', 'icon_cinnabar', 'icon_seal', 'icon_jade', 'icon_sandals', 'icon_incense', 'icon_fire_talisman', 'icon_compass', 'icon_coins', 'icon_bagua_mirror'][i])}
        <div><h3>${d.name}　<small>${lv} / ${d.maxLevel}</small></h3><p>${d.desc}</p></div><strong>${lv >= d.maxLevel ? '圆满' : price + ' 文'}</strong></button>`;
      }).join('')}</div>
      <button class="secondary" data-refund ${Object.keys(state.upgrades).length ? '' : 'disabled'}>${this.refund ? '确认重置并退回全部铜钱' : '散功重修'}</button>`;
  }

  private book() {
    const s = this.save.state;
    const tabs = ['法器炼化', '护身辅宝', '百鬼志', '五行相生', '行夜须知'];
    let content = '';
    if (this.journal === 0)
      content = EVOLUTIONS.map((e) => {
        const w = WEAPONS[e.from];
        return `<section class="recipe"><div>${this.img(w.iconKey)}<div><h3>${w.name}</h3><p>8 级 ＋ ${PASSIVES[e.passive].name}</p></div></div>
        ${[e.to, e.alternate].map((id) => `<div class="${s.unlockedEvolutions.includes(id) ? 'obtained' : ''}">${this.img(WEAPONS[id].iconKey)}<div><h3>${WEAPONS[id].name} <small>${s.unlockedEvolutions.includes(id) ? '已得' : '未得'}</small></h3><p>${WEAPONS[id].levels[0].description}</p></div></div>`).join('')}</section>`;
      }).join('');
    if (this.journal === 1)
      content = PASSIVE_LIST.map(
        (d) =>
          `<article>${this.img(d.iconKey)}<div><h3>${d.name} <small>${s.discoveredPassives.includes(d.id) ? '已得' : '未得'}</small></h3><p>${d.levelDesc} · 可配${WEAPONS[d.evolvesWeapon].name}</p></div></article>`,
      ).join('');
    if (this.journal === 2)
      content = ENEMY_LIST.map(
        (d) =>
          `<article>${this.img(d.spriteKey)}<div><h3>${d.name} <small>斩杀 ${s.bestiaryKills[d.id] ?? 0}</small></h3><p>${d.lore}</p></div></article>`,
      ).join('');
    if (this.journal === 3)
      content = [...WUXING_SYNERGIES, ...Object.values(FOCUS)]
        .map(
          (d) =>
            `<article><div><h3>${d.name}　<small>${d.formulaLabel}</small></h3><p>${d.description}</p></div></article>`,
        )
        .join('');
    if (this.journal === 4)
      content = `<div class="manual">${[
        ['更鼓', '一夜五更，每更四分钟。活到天明便能过关。若在天亮前斩杀旱魃并活下来，另有封棺结局。'],
        [
          '走位',
          'WASD、方向键或按住鼠标左键拖动。法器自动施展，桃木剑朝行进方向斩击。看见朱红地纹要及时避开。',
        ],
        [
          '升级',
          '捡魂火升级。用鼠标或左右键查看效果，点击或按回车确认。数字键直接选，按 R 消耗一次机会换一批。',
        ],
        [
          '魂火',
          '多捡的魂火会存着，继续战斗至少 12 秒才会再升级。装备全部升满后，升级自动补血，满血时改拿铜钱。',
        ],
        [
          '御剑与符箓',
          '按 5 选沈惊鸿，拉开距离，让穿刺剑雨扫过整列敌人。按 6 选陆绛雪，借走位聚拢敌群，让追踪灵符接连引爆。',
        ],
        [
          '绝技',
          '右上方蓄力条充满时，剑仙自动施展万剑归宗，天师自动施展万符天火。道行 1 重起为一阶，达到 10、25、45、60 重各升一阶。炼化初持法器后仍保留绝技。',
        ],
        ['行路', '从义庄向东到冥婚古镇，向东北到阴兵古冢。拜土地庙可回血，靠近镇魔碑引出守将，斩之得宝箱。'],
        [
          '法器进阶',
          '法器自动攻击，辅助装备叫辅宝。法器升到 8 级，拿到对应的辅宝，再开宝箱就能从两条进阶路线中选一条。',
        ],
        [
          '修行',
          '每局可携六件法器、六件辅宝。同一五行凑足三件可暂停选专精，放弃五气朝元。局终铜钱可用于道观修行。',
        ],
        [
          '歇脚',
          '按 Esc 或 P 暂停。桌面版按 F11 或 Alt + Enter 切换全屏。仅保存局外进度，结算后再退出游戏。',
        ],
      ]
        .map(([k, v]) => `<h3>${k}</h3><p>${v}</p>`)
        .join('')}</div>`;
    return `<div class="book-tabs">${tabs.map((name, i) => `<button data-book="${i}" class="${i === this.journal ? 'current' : ''}" ${i === this.journal ? 'data-first' : ''}>${name}</button>`).join('')}</div>
      <div class="journal ${[1, 2, 3].includes(this.journal) ? 'columns' : ''}" tabindex="0">${content}</div>`;
  }

  private settings() {
    const s = this.save.state.settings;
    return `<section class="preferences">${(
      [
        ['masterVolume', '总音量'],
        ['musicVolume', '配乐音量'],
        ['effectsVolume', '音效音量'],
      ] as const
    )
      .map(
        ([k, t]) =>
          `<label>${t}<input type="range" min="0" max="100" data-volume="${k}" value="${Math.round(s[k] * 100)}"><span>${Math.round(s[k] * 100)}%</span></label>`,
      )
      .join('')}
      ${(
        [
          ['bgmEnabled', '配乐'],
          ['sfxEnabled', '音效与环境声'],
          ['muted', '全部静音'],
          ['reduceFlash', '减弱闪光与法术亮度'],
          ['reduceShake', '关闭震屏'],
        ] as const
      )
        .map(
          ([k, t]) =>
            `<button data-toggle="${k}" class="option" aria-pressed="${s[k]}">${t}<span>${s[k] ? '开' : '关'}</span></button>`,
        )
        .join('')}
    </section>`;
  }
}
