export interface JoystickVisualState {
  active: boolean;
  originX: number;
  originY: number;
  currentX: number;
  currentY: number;
  radius?: number;
}

const MOVE_KEYS = new Set([
  'KeyA',
  'KeyD',
  'KeyS',
  'KeyW',
  'ArrowLeft',
  'ArrowRight',
  'ArrowDown',
  'ArrowUp',
]);

export class InputController {
  private readonly keys = new Set<string>();
  private pointerId: number | null = null;
  private originX = 0;
  private originY = 0;
  private currentX = 0;
  private currentY = 0;
  private maxDragRadius = 54;
  private deadZone = 7;

  private lastFacingX = 1;
  private lastFacingY = 0;
  private interacted = false;

  constructor(
    private readonly targetElement: HTMLElement,
    private readonly onPauseToggle?: () => void,
    private readonly onFirstInteraction?: () => void,
    private readonly acceptsMovement: () => boolean = () => true,
  ) {
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', () => this.resetAll());

    targetElement.addEventListener('pointerdown', this.handlePointerDown);
    targetElement.addEventListener('lostpointercapture', this.handlePointerUp);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  private notifyInteraction(): void {
    if (!this.interacted) {
      this.interacted = true;
      this.onFirstInteraction?.();
    }
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.notifyInteraction();
    if (e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (!e.repeat) this.onPauseToggle?.();
      return;
    }
    if (!MOVE_KEYS.has(e.code) || !this.acceptsMovement()) return;
    e.preventDefault();
    // Initial key-down owns the input. Repeats from menus and paused runs
    // must not move the player after the dialog closes.
    if (!e.repeat) this.keys.add(e.code);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    this.notifyInteraction();
    if (this.pointerId !== null || !this.acceptsMovement() || e.button !== 0) return;
    this.pointerId = e.pointerId;
    this.maxDragRadius = e.pointerType === 'mouse' ? 36 : 54;
    this.deadZone = e.pointerType === 'mouse' ? 4 : 7;
    // Scripted pointer events have no active hardware pointer to capture.
    if (e.isTrusted) this.targetElement.setPointerCapture?.(e.pointerId);
    this.originX = e.clientX;
    this.originY = e.clientY;
    this.currentX = e.clientX;
    this.currentY = e.clientY;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.pointerId !== e.pointerId) return;
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) {
      this.releasePointer();
      return;
    }
    const dx = e.clientX - this.originX;
    const dy = e.clientY - this.originY;
    const dist = Math.hypot(dx, dy);
    if (dist > this.maxDragRadius) {
      const pull = dist - this.maxDragRadius;
      // Keep the drag origin within reach even after a long sweep.
      this.originX += (dx / dist) * pull;
      this.originY += (dy / dist) * pull;
    }
    this.currentX = e.clientX;
    this.currentY = e.clientY;
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.pointerId === e.pointerId) {
      this.pointerId = null;
    }
  };

  releasePointer() {
    if (this.pointerId !== null && this.targetElement.hasPointerCapture?.(this.pointerId)) {
      this.targetElement.releasePointerCapture(this.pointerId);
    }
    this.pointerId = null;
  }

  resetAll(resetFacing = false): void {
    this.keys.clear();
    this.releasePointer();
    if (resetFacing) {
      this.lastFacingX = 1;
      this.lastFacingY = 0;
    }
  }

  getMoveVector(): { x: number; y: number; facingX: number; facingY: number; moving: boolean } {
    let kx = 0;
    let ky = 0;
    // Last pressed wins on each axis. Overlapping opposite keys during a
    // dodge never add an unintended frame of standing still.
    for (const key of this.keys) {
      if (key === 'KeyA' || key === 'ArrowLeft') kx = -1;
      else if (key === 'KeyD' || key === 'ArrowRight') kx = 1;
      else if (key === 'KeyW' || key === 'ArrowUp') ky = -1;
      else if (key === 'KeyS' || key === 'ArrowDown') ky = 1;
    }

    let vx = 0;
    let vy = 0;

    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky);
      vx = kx / len;
      vy = ky / len;
    } else if (this.pointerId !== null) {
      const dx = this.currentX - this.originX;
      const dy = this.currentY - this.originY;
      const dist = Math.hypot(dx, dy);
      if (dist > this.deadZone) {
        const strength = Math.min(1, (dist - this.deadZone) / (this.maxDragRadius * 0.65));
        vx = (dx / dist) * strength;
        vy = (dy / dist) * strength;
      }
    }

    const moving = Math.hypot(vx, vy) > 0.04;
    if (moving) {
      const flen = Math.hypot(vx, vy);
      this.lastFacingX = vx / flen;
      this.lastFacingY = vy / flen;
    }

    return {
      x: vx,
      y: vy,
      facingX: this.lastFacingX,
      facingY: this.lastFacingY,
      moving,
    };
  }

  getJoystickVisual(): JoystickVisualState {
    return {
      active: this.pointerId !== null,
      radius: this.maxDragRadius,
      originX: this.originX,
      originY: this.originY,
      currentX: this.currentX,
      currentY: this.currentY,
    };
  }
}
