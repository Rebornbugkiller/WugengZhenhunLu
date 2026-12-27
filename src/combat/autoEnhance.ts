import { WEAPONS, type BaseWeaponId } from '../config/weapons';
import type { PlayerEntity } from './PlayerEntity';
import type { LevelUpChoice } from './WeaponSystem';

/** Only a draw of existing equipment is safe to automate. Never change the pool or use another roll. */
export function chooseEnhancement(
  choices: readonly LevelUpChoice[],
  player: Pick<PlayerEntity, 'charDef' | 'passives'>,
): LevelUpChoice | undefined {
  if (
    !choices.length ||
    !choices.every((c) => (c.kind === 'weapon' || c.kind === 'passive') && c.currentLevel > 0)
  )
    return;
  // Finish the starter, then an evolution with its partner equipped. Break ties by draw order.
  function priority(c: LevelUpChoice) {
    if (c.kind === 'passive') return 0;
    if (c.id === player.charDef.startingWeapon) return 100;
    const def = WEAPONS[c.id as BaseWeaponId];
    const paired = def.requiredPassive && player.passives.has(def.requiredPassive);
    return (paired ? 20 : 10) + c.nextLevel;
  }
  return choices.reduce((best, c) => (priority(c) > priority(best) ? c : best));
}
