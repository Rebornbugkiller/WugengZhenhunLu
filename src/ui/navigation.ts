import type { FolkAudioEngine } from '../audio/FolkAudioEngine';

/** Pointer and key navigation share a single selection. Only deliberate input makes a sound. */
export function connectFeedback(root: HTMLElement, audio: FolkAudioEngine) {
  let hover: HTMLButtonElement | null = null;
  let last: { at: number; x: number; y: number; button: HTMLButtonElement } | undefined;
  const buttonAt = (e: Event) => (e.target as Element).closest<HTMLButtonElement>('button:enabled');
  root.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || e.buttons || (!e.movementX && !e.movementY)) return;
    const button = buttonAt(e);
    if (button === hover && !root.classList.contains('using-keys')) return;
    root.classList.remove('using-keys');
    hover = button;
    if (!button) return;
    if (button.closest('.options,.ritual,.inventory,nav') && document.activeElement !== button)
      button.focus({ preventScroll: true });
    if (navigator.userActivation.hasBeenActive) audio.playUi('focus');
  });
  root.addEventListener('navigate', () => audio.playUi('focus'));
  root.addEventListener(
    'click',
    (e) => {
      const button = buttonAt(e);
      if (!button) return;
      if (e.detail > 0) {
        // A double click on a just-replaced card must not spend the next level, chest or reroll.
        // No global delay: other cards, keyboard picks and fresh clicks still work immediately.
        if (
          last &&
          !last.button.isConnected &&
          e.timeStamp - last.at < 230 &&
          Math.hypot(e.clientX - last.x, e.clientY - last.y) <= 8
        ) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        last = button.matches(
          '[data-choice],[data-reroll],[data-branch],[data-recipe],[data-continue],[data-refund],[data-end],[data-confirm]',
        )
          ? { at: e.timeStamp, x: e.clientX, y: e.clientY, button }
          : undefined;
      }
      audio.playUi(
        button.hasAttribute('data-back') ? 'back' : button.hasAttribute('data-char') ? 'focus' : 'confirm',
      );
    },
    true,
  );
}

/** One active layer owns keyboard actions. A held key cannot cross a modal boundary. */
export function installNavigation(root: HTMLElement) {
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const panel = root.querySelector<HTMLElement>('.dialog:not([hidden]),.menu-screen:not([hidden])');
      if (!panel) return;
      root.classList.add('using-keys');
      const active = document.activeElement;
      const journal = panel.querySelector<HTMLElement>('.journal');
      if (journal && ['ArrowDown', 'ArrowUp', 'PageUp', 'PageDown'].includes(e.code)) {
        const step = (e.code.startsWith('Page') ? 0.85 : 0.23) * journal.clientHeight;
        const reduced =
          root.classList.contains('quiet-motion') || matchMedia('(prefers-reduced-motion: reduce)').matches;
        journal.scrollBy({
          top: e.code.endsWith('Up') ? -step : step,
          behavior: reduced ? 'instant' : 'smooth',
        });
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (e.code === 'Escape') {
        const back = panel.querySelector<HTMLButtonElement>('[data-back]');
        if (back) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (!e.repeat) back.click();
        }
        return;
      }
      if (
        active instanceof HTMLInputElement &&
        active.type === 'range' &&
        ['ArrowLeft', 'ArrowRight'].includes(e.code)
      )
        return;
      const all = [...panel.querySelectorAll<HTMLElement>('button:enabled,input:enabled')].filter(
        (b) => b.offsetWidth,
      );
      if (!all.length) return;
      const index = all.indexOf(active as HTMLElement);
      const shortcut = e.code.replace(/^Numpad(\d)$/, 'Digit$1');
      const quick = panel.querySelector<HTMLButtonElement>('[data-key="' + shortcut + '"]:enabled');
      const enter = ['Enter', 'Space', 'NumpadEnter'].includes(e.code);
      const arrows = ['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'];
      if (!quick && !enter && !arrows.includes(e.code) && e.code !== 'Tab') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      // An arrow held to move the hero may still repeat when a reward interrupts combat.
      if (e.repeat && arrows.includes(e.code) && panel.querySelector('.options,.ritual')) return;
      if (quick || enter) {
        if (!e.repeat) (quick ?? all[index] ?? all[0]).click();
        return;
      }
      const delta = ['ArrowLeft', 'ArrowUp'].includes(e.code) || e.shiftKey ? -1 : 1;
      // The start button keeps Enter ready after each change. Arrows cycle the portraits,
      // including locked heroes so that their unlock requirements remain accessible.
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        const roster = all.filter((button) => button.hasAttribute('data-char'));
        if (roster.length) {
          const current = roster.findIndex((button) => button.getAttribute('aria-pressed') === 'true');
          roster[(current + delta + roster.length) % roster.length].click();
          return;
        }
      }
      // Horizontal card navigation wraps within a row. Tab and vertical arrows reach the actions.
      const row = (active as HTMLElement)?.closest('.options,.inventory,.paths');
      const controls =
        row && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')
          ? all.filter((button) => row.contains(button))
          : all;
      const pos = controls.indexOf(active as HTMLElement);
      let next = controls[pos < 0 ? 0 : (pos + delta + controls.length) % controls.length];
      if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
        const grid = active?.closest('.ritual');
        if (grid) {
          const recipes = all.filter((button) => grid.contains(button));
          const col = recipes.filter((_, i) => i % 2 === recipes.indexOf(active as HTMLElement) % 2);
          next = col[(col.indexOf(active as HTMLElement) + delta + col.length) % col.length];
        } else if (panel.classList.contains('pause') || panel.querySelector('.options')) {
          const rows = [...panel.querySelectorAll('.inventory,.paths,.options,.actions')]
            .map((node) => all.filter((button) => node.contains(button)))
            .filter((group) => group.length);
          const y = rows.findIndex((group) => group.includes(active as HTMLElement));
          if (rows.length > 1 && y !== -1) {
            const target = rows[(y + delta + rows.length) % rows.length];
            next =
              target.find((b) => b.matches('[data-reroll],[data-resume]')) ??
              target.find((b) => b.matches('[aria-pressed=true],.current')) ??
              target[0];
          }
        }
      }
      if (next !== active) {
        next.focus();
        root.dispatchEvent(new Event('navigate'));
      }
    },
    true,
  );
}

export function focusFirst(root: HTMLElement, selector = '[data-first]') {
  const start =
    root.querySelector<HTMLElement>(selector + ':enabled') ?? root.querySelector<HTMLElement>('button:enabled');
  start?.focus({ preventScroll: true });
}

export function clockText(sec: number) {
  return [Math.floor(sec / 60), Math.floor(sec % 60)].map((v) => String(v).padStart(2, '0')).join(':');
}
