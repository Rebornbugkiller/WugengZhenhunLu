import {
  FOCUS,
  FOCUS_REQUIRED,
  WUXING_SYNERGIES,
  type ElementType,
  type SynergyBonuses,
  type SynergyDef,
} from '../config/wuxing';

export interface WuXingComputedState {
  counts: Record<ElementType, number>;
  activeElements: Set<ElementType>;
  activeSynergies: SynergyDef[];
  bonuses: SynergyBonuses;
}

export function createEmptySynergyBonuses(): SynergyBonuses {
  return {
    damagePct: 0,
    areaPct: 0,
    cooldownPct: 0,
    armor: 0,
    knockbackPct: 0,
    pierce: 0,
    critChance: 0,
    slowPct: 0,
    burnDpsRatio: 0,
    pickupPct: 0,
    regenPerSec: 0,
    xpGainPct: 0,
    taijiPulse: false,
  };
}

export function computeWuXingState(
  elements: ElementType[],
  focus: ElementType | null = null,
): WuXingComputedState {
  const counts: Record<ElementType, number> = {
    metal: 0,
    wood: 0,
    water: 0,
    fire: 0,
    earth: 0,
  };

  for (const el of elements) {
    counts[el] += 1;
  }

  const activeElements = new Set<ElementType>();
  (Object.keys(counts) as ElementType[]).forEach((el) => {
    if (counts[el] > 0) {
      activeElements.add(el);
    }
  });

  const bonuses = createEmptySynergyBonuses();
  const activeSynergies: SynergyDef[] = [];

  const chosen = focus && counts[focus] >= FOCUS_REQUIRED ? FOCUS[focus] : null;
  for (const base of WUXING_SYNERGIES) {
    const syn = base.id === 'five_elements' && chosen ? chosen : base;
    const ok = syn.requiredElements.every((req) => activeElements.has(req));
    if (!ok) continue;
    activeSynergies.push(syn);

    const b = syn.bonuses;
    bonuses.damagePct += b.damagePct ?? 0;
    bonuses.areaPct += b.areaPct ?? 0;
    bonuses.cooldownPct += b.cooldownPct ?? 0;
    bonuses.armor += b.armor ?? 0;
    bonuses.knockbackPct += b.knockbackPct ?? 0;
    bonuses.pierce += b.pierce ?? 0;
    bonuses.critChance += b.critChance ?? 0;
    bonuses.slowPct = Math.max(bonuses.slowPct, b.slowPct ?? 0);
    bonuses.burnDpsRatio = Math.max(bonuses.burnDpsRatio, b.burnDpsRatio ?? 0);
    bonuses.pickupPct += b.pickupPct ?? 0;
    bonuses.regenPerSec += b.regenPerSec ?? 0;
    bonuses.xpGainPct += b.xpGainPct ?? 0;
    if (b.taijiPulse) {
      bonuses.taijiPulse = true;
    }
  }

  return {
    counts,
    activeElements,
    activeSynergies,
    bonuses,
  };
}

export function previewNewSynergies(
  currentElements: ElementType[],
  candidateElement: ElementType,
  focus: ElementType | null = null,
): SynergyDef[] {
  const before = computeWuXingState(currentElements, focus);
  const beforeIds = new Set(before.activeSynergies.map((s) => s.id));
  const after = computeWuXingState([...currentElements, candidateElement], focus);
  return after.activeSynergies.filter((s) => !beforeIds.has(s.id));
}
