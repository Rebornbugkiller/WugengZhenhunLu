import type { PixelBaker } from '../art/PixelBaker';
import { STAGES as BARRAGE_STAGES } from '../combat/Barrage';
import type { PlayerEntity } from '../combat/PlayerEntity';
import type { LevelUpChoice } from '../combat/WeaponSystem';
import { CHARACTERS, type CharacterId } from '../config/characters';
import { PASSIVES, type PassiveId } from '../config/passives';
import {
  WEAPONS,
  type BaseWeaponId,
  type EvolutionRecipe,
  type EvolvedWeaponId,
  type WeaponId,
} from '../config/weapons';
import { ELEMENT_META, FOCUS, type ElementType } from '../config/wuxing';
import { clockText, focusFirst } from './navigation';

function timing(id: WeaponId, cooldown: number) {
  return id === 'heaven_mirror' ? '持续照射' : '每 ' + cooldown + ' 秒一次';
}

const purpose: Record<BaseWeaponId | PassiveId | 'fallback_heal' | 'fallback_coins', string> = {
  peach_sword: '近身挥砍',
  fire_talisman: '远程爆炸',
  soul_bell: '环绕护身',
  bagua_mirror: '群体减速',
  ink_line: '拦住追兵',
  coin_sword: '穿透整排',
  rice_jar: '持续烧伤',
  soul_chain: '拉近敌人',
  cinnabar: '提高伤害',
  seal: '加快出手',
  incense: '延长法术',
  compass: '扩大范围',
  sandals: '灵活走位',
  coins: '多发齐射',
  gourd: '持续回血',
  jade: '提高防御',
  fallback_heal: '立即回血',
  fallback_coins: '获得铜钱',
};

const passiveTips: Record<PassiveId, string> = {
  cinnabar: '带了好几件法器时，选它可以一起加强。',
  seal: '两次攻击之间总有怪靠近时，选它能更快打出下一招。',
  incense: '把怪引到火圈或墨线上，让它们多受几次伤。',
  compass: '一群怪分散在四周时，范围变大能一次打中更多只。',
  sandals: '遇上追得很紧的怪，跑快一点更容易拉开距离。',
  coins: '搭配飞剑或火符，每次都能多打出一发。',
  gourd: '受伤后先拉开距离，边跑边回血。',
  jade: '常被怪围住时，护甲能让你每次少掉一点血。',
};

function highlightNumbers(text: string) {
  return text.replace(/[+−-]?\d+(?:\.\d+)?%?/g, '<b>$&</b>');
}

function choiceType(c: LevelUpChoice) {
  if (c.kind === 'weapon') return c.currentLevel ? '强化法器' : '新法器';
  if (c.kind === 'passive') return c.currentLevel ? '强化辅助' : '新辅助';
  return '补给';
}

function passivePreview(c: LevelUpChoice) {
  const id = c.id as PassiveId;
  const mods = PASSIVES[id].modsPerLevel;
  const total = (perLevel: number, unit = '%') => {
    const amount = (level: number) => Number((perLevel * level * (unit === '%' ? 100 : 1)).toFixed(1)) + unit;
    return `${amount(c.currentLevel)} → <b>${amount(c.nextLevel)}</b>`;
  };
  switch (id) {
    case 'cinnabar':
      return '所有法器伤害提高 ' + total(mods.damagePct!);
    case 'seal':
      if (c.intervalReduction) {
        const [before, after] = c.intervalReduction;
        return `出手间隔共缩短 ${before}% → <b>${after}%</b>${after === 68 ? '（已达上限）' : ''}`;
      }
      return '两次出手的间隔缩短 ' + total(mods.cooldownPct!);
    case 'incense':
      return '法术持续时间延长 ' + total(mods.durationPct!);
    case 'compass':
      return '攻击范围扩大 ' + total(mods.areaPct!);
    case 'sandals':
      return '移动速度提高 ' + total(mods.moveSpeedPct!);
    case 'coins':
      return '额外发射 ' + total(mods.amountPerLevel!, ' 个') + '　　捡到的铜钱增加 ' + total(mods.coinGainPct!);
    case 'gourd':
      return '每秒回血 ' + total(mods.regenPerSec!, ' 点');
    case 'jade':
      return '额外血量 ' + total(mods.maxHpFlat!, ' 点') + '　　额外护甲 ' + total(mods.armor!, ' 点');
  }
}

interface AutoControl {
  enabled: boolean;
  change: (enabled: boolean) => void;
}

const autoHint = '全是已有装备时才自动选，优先升开局法器。新装备和宝箱进阶由你选。';

function autoButton(auto?: AutoControl): string {
  if (!auto) return '';
  return `<button class="secondary auto-enhance" data-auto data-key="KeyF" aria-pressed="${auto.enabled}" aria-description="${autoHint}"><kbd>F</kbd> 自动强化 <span class="auto-value">${auto.enabled ? '开' : '关'}</span></button>`;
}

export interface ChestRewardItem {
  name: string;
  iconKey: string;
  subtitle: string;
  isEvolution?: boolean;
}

export class ModalViews {
  private root = document.createElement('div');
  constructor(
    parent: HTMLElement,
    private baker: PixelBaker,
  ) {
    this.root.className = 'dialog';
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-labelledby', 'dialog-heading');
    parent.append(this.root);
    this.hide();
  }
  hide() {
    this.root.hidden = true;
    this.root.replaceChildren();
  }
  private img(key: string) {
    return '<img class="icon" src="' + this.baker.getIconUrl(key) + '" alt="">';
  }
  private panel(heading: string, caption: string, body: string, actions: string, variant = '') {
    const refresh =
      !this.root.hidden &&
      (variant === 'level-up' || variant === 'pause') &&
      this.root.classList.contains(variant);
    this.root.hidden = false;
    this.root.className = 'dialog ' + variant;
    this.root.classList.toggle('refresh', refresh);
    this.root.innerHTML = `<section class="paper"><div class="eyebrow">${caption}</div><h2 id="dialog-heading">${heading}</h2>${body}<div class="actions">${actions}</div></section>`;
    focusFirst(this.root);
  }
  private cardPreview(c: LevelUpChoice) {
    if (c.newSynergies.length) {
      return c.newSynergies
        .map(
          (s) =>
            `<div><strong>${s.requiredElements.length === 5 ? '五行齐全' : s.formulaLabel.replace('生', ' + ')}</strong>　${highlightNumbers(s.description)}</div>`,
        )
        .join('');
    }
    if (c.kind === 'weapon') {
      const w = WEAPONS[c.id as WeaponId];
      const next = w.levels[c.nextLevel - 1],
        old = w.levels[c.currentLevel - 1];
      const compare = (key: 'damage' | 'cooldown' | 'count') =>
        (old && old[key] !== next[key] ? old[key] + ' → ' : '') + `<b>${next[key]}</b>`;
      return `<div>基础伤害 ${compare('damage')}　　出手间隔 ${compare('cooldown')} 秒${old && old.count !== next.count ? '　　每次数量 ' + compare('count') : ''}</div>`;
    }
    if (c.kind === 'passive') {
      return c.currentLevel ? passivePreview(c) : passiveTips[c.id as PassiveId];
    }
    return c.kind === 'fallback_heal' ? '血量已满时不会再回血' : '这局结束后，可在道观用铜钱修行';
  }
  private bind(selector: string, action: (i: number) => void) {
    this.root.querySelectorAll<HTMLButtonElement>(selector).forEach(
      (b, i) =>
        (b.onclick = () => {
          if (b.isConnected && !b.disabled) action(i);
        }),
    );
  }

  private bindAuto(auto: AutoControl | undefined, explain: () => void) {
    if (!auto) return;
    const button = this.root.querySelector<HTMLButtonElement>('[data-auto]')!;
    button.onfocus = explain;
    button.onpointermove = (e) => {
      if (e.pointerType !== 'touch' && !e.buttons && (e.movementX || e.movementY))
        button.focus({ preventScroll: true });
    };
    button.onclick = () => {
      if (!button.isConnected) return;
      auto.enabled = !auto.enabled;
      auto.change(auto.enabled);
      button.setAttribute('aria-pressed', String(auto.enabled));
      button.querySelector('.auto-value')!.textContent = auto.enabled ? '开' : '关';
      if (button === document.activeElement) explain();
    };
  }

  showLevelUp(p: {
    auto?: AutoControl;
    level: number;
    choices: LevelUpChoice[];
    rerollsLeft: number;
    rerollChanges?: number;
    onPick: (c: LevelUpChoice) => void;
    onReroll: () => void;
  }) {
    const changes = p.rerollChanges ?? (p.choices.length < 3 ? 0 : 3);
    const canReroll = changes > 0 && p.rerollsLeft > 0;
    const action = changes === p.choices.length ? '换一批' : '换新 ' + changes + ' 项';
    const rerollLabel = !changes
      ? '已列出全部选项'
      : p.rerollsLeft
        ? action + '　剩 ' + p.rerollsLeft + ' 次'
        : '重抽次数已用完';
    this.panel(
      '选择一项升级',
      '道行 ' + p.level + ' 重　·　战斗已暂停',
      `<div class="options">${p.choices
        .map(
          (
            c,
            i,
          ) => `<button data-choice data-key="Digit${i + 1}" class="card" style="--element:${c.element ? ELEMENT_META[c.element].color : 'var(--gold)'}" aria-describedby="choice-preview">
        <small>${c.element ? '<b>' + ELEMENT_META[c.element].name + '</b>' : ''}${choiceType(c)}${c.currentLevel ? '<span>' + c.currentLevel + ' → ' + c.nextLevel + ' 级</span>' : ''}<kbd>${i + 1}</kbd></small>
        <span class="relic">${this.img(c.iconKey)}</span><h3>${c.name}</h3>
        <span class="purpose">${purpose[c.id as keyof typeof purpose]}${c.newSynergies.length ? '<strong>触发 ' + c.newSynergies.length + ' 个组合</strong>' : ''}</span>
        <p>${c.description
          .split(/(?<=，)/)
          .map((clause) => '<span>' + highlightNumbers(clause) + '</span>')
          .join('')}</p><em>${c.evolutionHint ?? ''}</em></button>`,
        )
        .join('')}</div><div id="choice-preview" class="inspection" aria-live="polite"></div>`,
      `<span><kbd>←</kbd><kbd>→</kbd> 查看　<kbd>Enter</kbd> 确认　数字键直接选</span>
      ${autoButton(p.auto)}
      <button class="secondary" data-reroll data-key="KeyR" ${canReroll ? '' : 'disabled'}><kbd>R</kbd> ${rerollLabel}</button>`,
      'level-up',
    );
    const preview = this.root.querySelector<HTMLElement>('#choice-preview')!;
    const inspect = (c: LevelUpChoice) => {
      const label = c.newSynergies.length
        ? '组合加成'
        : c.kind === 'passive'
          ? c.intervalReduction
            ? '装备后'
            : c.currentLevel
              ? '辅助总效果'
              : '用法'
          : c.name;
      preview.innerHTML = `<span>${label}</span><div>${this.cardPreview(c)}</div>`;
    };
    this.root.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((button, i) => {
      button.onfocus = () => inspect(p.choices[i]);
    });
    inspect(p.choices[0]);
    const reroll = this.root.querySelector<HTMLButtonElement>('[data-reroll]')!;
    reroll.onfocus = () => {
      const effect =
        changes === p.choices.length ? '全部换成新选项' : '换掉 ' + changes + ' 项，其余选项留在原位';
      preview.innerHTML = '<span>换一批</span><div>消耗 1 次重抽机会，' + effect + '，不会用掉这次升级。</div>';
    };
    reroll.onpointermove = (e) => {
      if (e.pointerType !== 'touch' && !e.buttons && (e.movementX || e.movementY))
        reroll.focus({ preventScroll: true });
    };
    this.bindAuto(p.auto, () => {
      preview.innerHTML =
        '<span>自动强化</span><div>' + autoHint + '<br>本次仍由你选。按 Esc 暂停后也可以切换。</div>';
    });
    this.bind('[data-choice]', (i) => p.onPick(p.choices[i]));
    this.bind('[data-reroll]', p.onReroll);
  }

  showEvolution(
    available: EvolutionRecipe[],
    choose: (r: EvolutionRecipe, id: EvolvedWeaponId) => void,
    selected?: EvolutionRecipe,
  ) {
    const recipe = selected ?? (available.length === 1 ? available[0] : null);
    if (!recipe) {
      this.panel(
        '择器入炉',
        '每箱只可炼化一件法器',
        '<div class="ritual">' +
          available
            .map(
              (r, i) =>
                `<button class="upgrade" data-recipe data-key="Digit${i + 1}">${this.img(WEAPONS[r.from].iconKey)}<div><h3>${WEAPONS[r.from].name}</h3><p>${WEAPONS[r.to].name}　或　${WEAPONS[r.alternate].name}</p></div><kbd>${i + 1}</kbd></button>`,
            )
            .join('') +
          '</div>',
        '',
      );
      this.bind('[data-recipe]', (i) => this.showEvolution(available, choose, available[i]));
      return;
    }
    const paths = [recipe.to, recipe.alternate];
    this.panel(
      '法器炼化',
      WEAPONS[recipe.from].name + '　＋　' + PASSIVES[recipe.passive].name,
      '<div class="options">' +
        paths
          .map(
            (
              id,
              i,
            ) => `<button class="card" style="--element:${ELEMENT_META[WEAPONS[id].element].color}" data-branch="${id}" data-key="Digit${i + 1}">
      <small><b>${ELEMENT_META[WEAPONS[id].element].name}</b>第${i ? '二' : '一'}式</small>
      <span class="relic">${this.img(WEAPONS[id].iconKey)}</span><h3>${WEAPONS[id].name}</h3><p>${WEAPONS[id].levels[0].description}</p><em>基础伤害 ${WEAPONS[id].levels[0].damage}　${timing(id, WEAPONS[id].levels[0].cooldown)}</em><kbd>${i + 1}</kbd></button>`,
          )
          .join('') +
        '</div>',
      available.length > 1
        ? '<button class="secondary" data-back>重选法器</button>'
        : '<p>本局仅可择一路进阶</p>',
      'evolution',
    );
    this.bind('[data-branch]', (i) => choose(recipe, paths[i]));
    this.bind('[data-back]', () => this.showEvolution(available, choose));
  }

  showChestReward(p: {
    title: string;
    isEvolution: boolean;
    evolvedId?: EvolvedWeaponId;
    items: ChestRewardItem[];
    coinsGained: number;
    onClose: () => void;
  }) {
    this.panel(
      p.title,
      '铜钱　＋ ' + p.coinsGained,
      `<div class="loot">${p.items.map((i) => `<article>${this.img(i.iconKey)}<div><h3>${i.name}</h3><p>${i.subtitle}</p></div></article>`).join('')}</div>`,
      '<button class="primary" data-continue>收下宝物</button>',
      p.isEvolution ? 'refined' : 'treasure',
    );
    this.bind('[data-continue]', p.onClose);
  }

  private inventory(player: PlayerEntity, inspectable = false) {
    const gear = [
      ...player.weaponOrder.map((id) => {
        const def = WEAPONS[id],
          lv = player.weapons.get(id)!;
        const stats = def.levels[lv - 1];
        const status = def.isEvolved
          ? '已炼化'
          : def.requiredPassive && !player.passives.has(def.requiredPassive)
            ? '进阶需要' + PASSIVES[def.requiredPassive].name
            : lv < def.levels.length
              ? '辅助已齐，升到 8 级后开箱'
              : '已能开箱进阶';
        return {
          def,
          badge: def.isEvolved ? '炼' : lv,
          detail: `基础伤害 ${stats.damage}　${timing(id, stats.cooldown)}　·　${status}`,
          desc: def.isEvolved ? stats.description : def.lore,
        };
      }),
      ...player.passiveOrder.map((id) => {
        const def = PASSIVES[id];
        return {
          def,
          badge: player.passives.get(id)!,
          detail: `辅助　·　可配${WEAPONS[def.evolvesWeapon].name}进阶`,
          desc: def.levelDesc,
        };
      }),
    ];
    const icons = gear
      .map(({ def, badge, detail, desc }) => {
        const contents = this.img(def.iconKey) + '<small>' + badge + '</small>';
        const label = def.name + ' · ' + (badge === '炼' ? '已炼化' : badge + ' 级');
        return inspectable
          ? `<button aria-label="${label}" data-inspect data-head="${def.name}　·　${detail}" data-desc="${desc}">${contents}</button>`
          : `<span title="${label}">${contents}</span>`;
      })
      .join('');
    return (
      `<div class="inventory">${icons}</div>` +
      (inspectable ? '<div class="inspection" aria-live="polite"><b></b><div></div></div>' : '')
    );
  }

  private tally(player: PlayerEntity, back: () => void) {
    const damage = player.weaponOrder
      .map((id) => {
        const weapon = WEAPONS[id];
        const amount =
          (player.damageLedger.get(id) ?? 0) +
          (weapon.evolvesFrom ? (player.damageLedger.get(weapon.evolvesFrom) ?? 0) : 0);
        return { weapon, amount };
      })
      .sort((a, b) => b.amount - a.amount);
    const total = damage.reduce((sum, entry) => sum + entry.amount, 0) || 1;
    const entries = damage
      .map(({ weapon, amount }) => {
        const ratio = (amount / total) * 100;
        return `<div class="ledger-item">${this.img(weapon.iconKey)}<div><h3>${weapon.name}</h3><div class="damage-track"><i style="width:${ratio}%;background:${ELEMENT_META[weapon.element].color}"></i></div></div>
        <b>${Math.round(amount).toLocaleString('zh-CN')}</b><small>${ratio.toFixed(1)}%</small></div>`;
      })
      .join('');
    const hero = player.charDef;
    const innate = hero.id === 'sword_immortal' || hero.id === 'talisman_master' ? hero.traitName + '、' : '';
    this.panel(
      '法器战绩',
      '进阶前后直接伤害合计　·　' + innate + '五气朝元和雄黄酒计入' + WEAPONS[player.weaponOrder[0]].name,
      entries,
      '<button class="primary" data-back>返回</button>',
    );
    this.bind('[data-back]', back);
  }

  private barrageInfo(player: PlayerEntity) {
    const hero = player.charDef;
    if (hero.id !== 'sword_immortal' && hero.id !== 'talisman_master') return '';
    const rank = BARRAGE_STAGES.filter((stage) => player.level >= stage.level).length;
    const current = BARRAGE_STAGES[rank - 1],
      next = BARRAGE_STAGES[rank];
    return `<p class="gold pause-barrage">${hero.traitName}　${rank} / ${BARRAGE_STAGES.length} 阶　·　蓄力 ${current.charge} 秒，连发 ${current.waves} 轮　·　${next ? '道行 ' + next.level + ' 重升阶' : '已至最高阶'}</p>`;
  }

  showPause(p: {
    auto?: AutoControl;
    player: PlayerEntity;
    onResume: () => void;
    onAbandonRun: () => void;
    onFocus: (el: ElementType | null) => void;
  }) {
    const player = p.player;
    const skills = [null, ...player.availableFocus];
    const explain = (el: ElementType | null) => {
      if (el === null)
        return player.focus
          ? '五行齐备时恢复五气朝元，结束当前专精。'
          : '同一属性凑够 3 件可选专精。选调和，集齐五行就能触发五气朝元。';
      return (
        FOCUS[el].description + (player.focus === el ? '　专精中，五气朝元停用。' : '　启用后停用五气朝元。')
      );
    };
    const content = `<div class="pause-body">
      ${this.inventory(player, true)}
      <p>气血 ${Math.ceil(player.hp)} / ${player.stats.maxHp}　 护甲 ${player.stats.armor}　 移速 ${Math.round(player.stats.moveSpeed)}　 拾取范围 ${Math.round(player.stats.pickupRadius)}</p>
      ${this.barrageInfo(player)}
      <div class="paths">${skills.map((el, i) => `<button class="secondary ${player.focus === el ? 'current' : ''}" data-focus="${i}" aria-pressed="${player.focus === el}">${el ? FOCUS[el].name : '五行调和'}</button>`).join('')}</div>
      <p id="focus-detail">${explain(player.focus)}</p>
      <p class="gold">${player.wuxingState.activeSynergies.map((s) => s.name).join('　·　') || '尚无相生效果'}</p>
      <p>移动　WASD ／ 方向键 ／ 鼠标拖动　　 暂停　Esc ／ P</p></div>`;
    this.panel(
      '暂歇片刻',
      player.charDef.name + '　·　道行 ' + player.level + ' 重',
      content,
      '<button class="primary" data-resume data-back data-first>继续守夜</button><button class="secondary" data-damage>法器战绩</button>' +
        autoButton(p.auto) +
        '<button class="secondary" data-end>结束本局</button>',
      'pause',
    );
    const inventory = this.root.querySelectorAll<HTMLButtonElement>('[data-inspect]');
    const title = this.root.querySelector<HTMLElement>('.inspection b')!;
    const description = this.root.querySelector<HTMLElement>('.inspection div')!;
    inventory.forEach((button, i) => {
      const inspect = () => {
        inventory.forEach((b) => b.setAttribute('aria-pressed', String(b === button)));
        title.textContent = button.dataset.head!;
        description.textContent = button.dataset.desc!;
      };
      button.onfocus = button.onclick = inspect;
      if (i === 0) inspect();
    });
    this.bindAuto(p.auto, () => {
      inventory.forEach((button) => button.setAttribute('aria-pressed', 'false'));
      title.textContent = '自动强化' + (p.auto?.enabled ? '已开启' : '已关闭');
      description.textContent = autoHint;
    });
    this.bind('[data-resume]', p.onResume);
    this.bind('[data-damage]', () => this.tally(player, () => this.showPause(p)));
    const detail = this.root.querySelector<HTMLElement>('#focus-detail')!;
    this.root.querySelectorAll<HTMLButtonElement>('[data-focus]').forEach((button, i) => {
      button.onfocus = button.onpointerenter = () => {
        detail.textContent = explain(skills[i]);
      };
      button.onblur = button.onpointerleave = () => {
        const current = this.root.querySelector<HTMLButtonElement>('[data-focus]:focus');
        detail.textContent = explain(current ? skills[Number(current.dataset.focus)] : player.focus);
      };
    });
    this.bind('[data-focus]', (i) => {
      p.onFocus(skills[i]);
      this.showPause(p);
    });
    this.bind('[data-end]', () => {
      this.panel(
        '结束本局？',
        '中途归观',
        '<p>保留本局已得铜钱与解锁进度，无法继续这一夜。</p>',
        '<button data-back class="primary">返回</button><button data-confirm class="secondary">结算离开</button>',
      );
      this.bind('[data-back]', () => this.showPause(p));
      this.bind('[data-confirm]', p.onAbandonRun);
    });
  }

  showRunEnd(p: {
    autoCount?: number;
    finalBlow?: { cause: string; damage: number };
    victory: boolean;
    sealed: boolean;
    abandoned: boolean;
    watchReached: number;
    survivalSec: number;
    kills: number;
    coinsEarned: number;
    player: PlayerEntity;
    newlyUnlockedCharacters: CharacterId[];
    onRetry: () => void;
    onBackToHub: () => void;
  }) {
    this.panel(
      p.sealed ? '封棺镇魃' : p.victory ? '金鸡破晓' : p.abandoned ? '收坛归观' : '魂断长夜',
      p.sealed
        ? '旱魃伏诛　·　镇魂印已入册'
        : p.victory
          ? '天光照彻人间，百鬼退散'
          : p.player.charDef.name + '　·　第 ' + p.watchReached + ' 更',
      `${p.finalBlow ? '<div class="last-blow">致命一击　' + p.finalBlow.cause + '　−' + p.finalBlow.damage + ' 气血</div>' : ''}<div class="score">${[
        ['守夜', clockText(p.survivalSec)],
        ['斩鬼', p.kills],
        ['铜钱', '+' + p.coinsEarned],
        ['道行', p.player.level],
        ...(p.autoCount ? [['自动强化', p.autoCount + ' 次']] : []),
      ]
        .map(([k, v]) => `<div><small>${k}</small><h3>${v}</h3></div>`)
        .join('')}</div>
      ${this.inventory(p.player)}
      ${p.newlyUnlockedCharacters.length ? '<p class="gold">新角色　' + p.newlyUnlockedCharacters.map((id) => CHARACTERS[id].name).join('、') + '</p>' : ''}`,
      '<button class="primary" data-retry>再守一夜</button><button class="secondary" data-damage>法器战绩</button><button class="secondary" data-back>返回道观</button>',
      p.sealed ? 'sealed' : p.victory ? 'sunrise' : p.finalBlow ? 'fallen defeat' : 'fallen',
    );
    this.bind('[data-retry]', p.onRetry);
    this.bind('[data-damage]', () => this.tally(p.player, () => this.showRunEnd(p)));
    this.bind('[data-back]', p.onBackToHub);
  }
}
