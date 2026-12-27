import { CanvasSource, Container, Graphics, Sprite, Text, TextStyle, Texture } from 'pixi.js';
import { ImpactCamera } from './ImpactCamera';
import { WATCH_THEMES } from '../config/palette';
import { ObjectPool } from '../core/ObjectPool';
import type { JoystickVisualState } from '../core/InputController';

type TextMode = 'normal' | 'crit' | 'heal' | 'hurt';

interface FloatingTextItem {
  target: number;
  damage: number;
  mode: TextMode;
  major: boolean;
  pulse: number;
  textObj: Text;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  active: boolean;
}

export class AtmosphereRenderer {
  readonly worldFxContainer = new Container();
  readonly screenOverlayContainer = new Container();

  private readonly fogCache = new Map<number, Texture>();
  private fogSprite: Sprite;
  private bloodMoonOverlay = new Graphics();
  private lightningOverlay = new Graphics();
  private dawnOverlay = new Graphics();
  private joystickGraphic = new Graphics();

  reduceShake = false;
  reduceFlash = false;
  private currentWatch = 1;
  private lightningAlpha = 0;
  private dawnProgress = 0; // 0..1 when 20:00 victory triggers
  private readonly camera = new ImpactCamera();
  private readonly hurtIndicator = new Graphics();
  private readonly vignette: Sprite;
  private hurtTime = 0;
  private hurtAngle = 0;
  private hurtPower = 0;
  private tickTime = 0;
  private sequence = 0;
  private readonly byTarget = new Map<number, FloatingTextItem>();

  private overlapsText(x: number, y: number) {
    for (const t of this.activeTexts) {
      if (t.life < t.maxLife * 0.73 && Math.abs(t.textObj.x - x) < 52 && Math.abs(t.textObj.y - y) < 25)
        return true;
    }
    return false;
  }

  private readonly textPool: ObjectPool<FloatingTextItem>;
  private readonly activeTexts: FloatingTextItem[] = [];

  private readonly normalStyle = new TextStyle({
    fontFamily: 'Georgia, "Songti SC", SimSun, serif',
    fontSize: 14,
    fontWeight: 'bold',
    fill: '#f5f2e9',
    stroke: { color: '#090a12', width: 3 },
  });

  private readonly critStyle = new TextStyle({
    fontFamily: 'Georgia, "Songti SC", SimSun, serif',
    fontSize: 18,
    fontWeight: 'bold',
    fill: '#ffd95e',
    stroke: { color: '#6e140e', width: 3.5 },
  });

  private readonly hurtStyle = new TextStyle({
    fontFamily: 'Georgia, serif',
    fontSize: 20,
    fontWeight: 'bold',
    fill: '#ff8e78',
    stroke: { color: '#420e12', width: 4 },
  });

  private readonly healStyle = new TextStyle({
    fontFamily: 'Georgia, "Songti SC", SimSun, serif',
    fontSize: 14,
    fontWeight: 'bold',
    fill: '#59ff9e',
    stroke: { color: '#0a2918', width: 3 },
  });

  constructor() {
    this.fogSprite = new Sprite(this.buildLanternFogTexture(1));
    this.fogSprite.anchor.set(0.5);

    const rim = document.createElement('canvas');
    rim.width = rim.height = 384;
    const g = rim.getContext('2d')!;
    const gradient = g.createRadialGradient(192, 192, 98, 192, 192, 258);
    gradient.addColorStop(0, '#8f151100');
    gradient.addColorStop(0.46, '#b8130f36');
    gradient.addColorStop(0.72, '#b91414a0');
    gradient.addColorStop(1, '#730919e6');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 384, 384);
    this.vignette = new Sprite(Texture.from(rim));
    this.vignette.visible = false;
    this.screenOverlayContainer.addChild(
      this.fogSprite,
      this.bloodMoonOverlay,
      this.lightningOverlay,
      this.vignette,
      this.hurtIndicator,
      this.dawnOverlay,
      this.joystickGraphic,
    );

    this.textPool = new ObjectPool<FloatingTextItem>(() => {
      const textObj = new Text({ text: '', style: this.normalStyle, resolution: 2 });
      textObj.anchor.set(0.5);
      textObj.visible = false;
      this.worldFxContainer.addChild(textObj);
      return {
        textObj,
        target: 0,
        damage: 0,
        mode: 'normal',
        major: false,
        pulse: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.6,
        active: false,
      };
    }, 80);
  }

  private buildLanternFogTexture(watch: number): Texture {
    const cached = this.fogCache.get(watch);
    if (cached) return cached;
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const theme = WATCH_THEMES[watch] ?? WATCH_THEMES[1];

    const cx = size / 2;
    const cy = size / 2;
    const grad = ctx.createRadialGradient(cx, cy, size * 0.08, cx, cy, size * 0.49);
    grad.addColorStop(0, theme.lanternWarmth);
    grad.addColorStop(0.28, 'rgba(10, 14, 24, 0.08)');
    grad.addColorStop(0.62, 'rgba(7, 10, 18, 0.46)');
    grad.addColorStop(1, theme.fogColor);

    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    const texture = new Texture({
      source: new CanvasSource({
        resource: canvas,
        scaleMode: 'linear',
      }),
    });
    this.fogCache.set(watch, texture);
    return texture;
  }

  setWatch(watch: number): void {
    if (this.currentWatch === watch) return;
    this.currentWatch = watch;
    this.fogSprite.texture = this.buildLanternFogTexture(watch);
  }

  triggerShake(intensity = 5, duration = 0.18, dx?: number, dy?: number): void {
    if (!this.reduceShake) this.camera.kick(intensity, duration, dx, dy);
  }

  playerHurt(dx: number, dy: number, fraction: number): void {
    this.hurtTime = 0.45;
    this.hurtAngle = dx === 0 && dy === 0 ? NaN : Math.atan2(dy, dx);
    this.hurtPower = Math.min(1, 0.41 + fraction * 3);
    this.triggerShake(2.2 + 3 * this.hurtPower, 0.19, -dx, -dy);
  }

  private damageCue(dt: number, w: number, h: number, hp: number, zoom: number) {
    this.tickTime += dt;
    const f = this.hurtTime / 0.45;
    this.hurtTime = Math.max(0, this.hurtTime - dt);
    const low = Math.max(0, 1 - hp / 0.3);
    this.vignette.visible = (f > 0 || low > 0) && !this.dawnProgress;
    if (this.vignette.visible) {
      this.vignette.width = w;
      this.vignette.height = h;
      const pulse = this.reduceFlash ? 0.16 : 0.21 + 0.085 * Math.sin(this.tickTime * 4.5);
      this.vignette.alpha = low * pulse + f * f * this.hurtPower * (this.reduceFlash ? 0.11 : 0.6);
    }
    const g = this.hurtIndicator.clear();
    if (f <= 0 || !Number.isFinite(this.hurtAngle) || this.dawnProgress) return;
    // A short broken vermilion arc stays on the side that was hit. The
    // centre and the player's movement path remain unobstructed.
    const a = this.hurtAngle;
    g.position.set(w * 0.5, h * 0.5 - 13 * zoom);
    g.rotation = a;
    g.scale.set(zoom);
    g.alpha = Math.min(1, f * 2.6);
    const r = 53 + (this.reduceShake ? 0 : 10 * f ** 3);
    for (const side of [-1, 1]) {
      const from = side === 1 ? 0.074 : -0.66,
        to = side === 1 ? 0.66 : -0.074;
      g.arc(0, 0, r, from, to).stroke({ width: 6, color: 0x3c0d0e, alpha: 0.89 });
      g.arc(0, 0, r, from, to).stroke({ width: 3.2, color: 0xff483b });
      g.arc(0, 0, r + 4, from * 0.75, to * 0.75).stroke({ width: 1.5, color: 0xffc687 });
    }
    g.moveTo(r - 7, 0)
      .lineTo(r + 7, -5)
      .lineTo(r + 15, 0)
      .lineTo(r + 7, 5)
      .closePath()
      .fill(0xf43d22)
      .stroke({ width: 1.4, color: 0xffddae });
  }

  triggerDawnSweep(): void {
    this.dawnProgress = 0.01;
  }

  reset(): void {
    this.currentWatch = 1;
    this.fogSprite.texture = this.buildLanternFogTexture(1);
    this.lightningAlpha = 0;
    this.dawnProgress = 0;
    this.camera.reset();
    this.hurtTime = this.tickTime = this.sequence = 0;
    this.hurtIndicator.clear();
    this.vignette.visible = false;
    this.byTarget.clear();
    this.dawnOverlay.clear();
    this.lightningOverlay.clear();
    this.bloodMoonOverlay.clear();
    this.joystickGraphic.clear();
    for (const item of this.activeTexts) {
      item.active = false;
      item.textObj.visible = false;
      this.textPool.release(item);
    }
    this.activeTexts.length = 0;
  }

  spawnDamageText(
    x: number,
    y: number,
    amount: number | string,
    mode: TextMode = 'normal',
    target = 0,
    side = 0,
    major = false,
  ): void {
    const last = target ? this.byTarget.get(target) : undefined;
    if (last && last.life < (major ? 0.21 : 0.13) && typeof amount === 'number') {
      last.damage += amount;
      if (mode === 'crit' && last.mode !== 'crit') {
        last.mode = 'crit';
        last.textObj.style = this.critStyle;
        last.maxLife = 0.68;
      }
      last.textObj.text = String(last.damage);
      last.pulse = 0.08;
      return;
    }
    // Reserve room for the player and guardians even in a screen-wide clear.
    const cap = mode === 'hurt' ? 48 : !target ? 46 : major ? 41 : mode === 'crit' ? 34 : 24;
    if (this.activeTexts.length >= cap) return;
    const direction = side === 0 ? 0 : Math.sign(side);
    const variation = ((++this.sequence * 7) % 13) - 6;
    let left = x + direction * 6 + variation,
      top = y - 11 - (major ? 9 : 0);
    // Keep the brightest part of a contact clear of text. Use another
    // nearby lane when several enemies occupy the same patch of ground.
    if (target && this.overlapsText(left, top)) {
      top -= 27;
      if (this.overlapsText(left, top)) {
        if (!major && mode !== 'crit') return;
        left += (direction || 1) * 44;
        if (this.overlapsText(left, top) && !major) return;
      }
    }
    const item = this.textPool.acquire();
    item.target = target;
    item.major = major;
    item.damage = typeof amount === 'number' ? Math.max(1, Math.round(amount)) : 0;
    item.mode = mode;
    item.active = true;
    item.life = 0;
    const emphatic = mode === 'crit' || mode === 'hurt';
    item.pulse = emphatic ? 0.155 : 0.09;
    item.maxLife = emphatic ? 0.68 : mode === 'heal' ? 0.62 : 0.46;
    item.vx = mode === 'hurt' ? 0 : (emphatic ? 32 : 20) * direction + variation;
    item.vy = emphatic ? -106 : -78;
    const obj = item.textObj;
    obj.text = typeof amount === 'number' ? String(item.damage) : amount;
    obj.style =
      mode === 'hurt'
        ? this.hurtStyle
        : mode === 'crit'
          ? this.critStyle
          : mode === 'heal'
            ? this.healStyle
            : this.normalStyle;
    obj.position.set(left, top);
    obj.alpha = 1;
    obj.scale.set(1);
    obj.visible = true;
    if (target) this.byTarget.set(target, item);
    this.activeTexts.push(item);
  }

  update(
    dt: number,
    screenW: number,
    screenH: number,
    joystick: JoystickVisualState,
    hp = 1,
    zoom = 1,
  ): { shakeOffsetX: number; shakeOffsetY: number } {
    const theme = WATCH_THEMES[this.currentWatch] ?? WATCH_THEMES[1];

    // Lantern fog centered on screen (player is camera-centered)
    const maxDim = Math.max(screenW, screenH) * 1.38;
    const flicker = 1 + Math.sin(performance.now() * 0.009) * 0.018;
    this.fogSprite.position.set(screenW * 0.5, screenH * 0.5);
    this.fogSprite.width = maxDim * flicker;
    this.fogSprite.height = maxDim * flicker;
    this.fogSprite.alpha = theme.fogAlpha;

    // Blood moon crimson atmospheric wash
    this.bloodMoonOverlay.clear();
    if (theme.bloodMoon) {
      const pulse = 0.08 + Math.sin(performance.now() * 0.002) * 0.03;
      this.bloodMoonOverlay.rect(0, 0, screenW, screenH).fill({ color: 0x991118, alpha: pulse });
    }

    // Random thunder flash in late watches
    if (!this.reduceFlash && theme.lightningChance > 0 && Math.random() < theme.lightningChance) {
      this.lightningAlpha = 0.16;
    }
    this.lightningOverlay.clear();
    if (this.lightningAlpha > 0.01) {
      this.lightningOverlay.rect(0, 0, screenW, screenH).fill({ color: 0xd9c8ff, alpha: this.lightningAlpha });
      this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 1.4);
    }

    // 20:00 Golden Dawn Sweep
    this.dawnOverlay.clear();
    if (this.dawnProgress > 0) {
      this.dawnProgress = Math.min(1, this.dawnProgress + dt * 0.65);
      const alpha = Math.sin(this.dawnProgress * Math.PI * 0.5) * 0.45;
      this.dawnOverlay.rect(0, 0, screenW, screenH).fill({ color: 0xffdf85, alpha });
    }

    this.damageCue(dt, screenW, screenH, hp, zoom);

    // Floating damage numbers
    for (let i = this.activeTexts.length - 1; i >= 0; i--) {
      const t = this.activeTexts[i];
      t.life += dt;
      if (t.life >= t.maxLife) {
        t.active = false;
        t.textObj.visible = false;
        if (t.target && this.byTarget.get(t.target) === t) this.byTarget.delete(t.target);
        this.textPool.release(t);
        this.activeTexts.splice(i, 1);
        continue;
      }
      t.textObj.x += t.vx * dt;
      t.textObj.y += t.vy * dt;
      t.vy += 166 * dt;
      t.vx *= Math.exp(-dt * 2.4);
      t.pulse = Math.max(0, t.pulse - dt);
      t.textObj.scale.set(1 + (t.major ? 0.1 : 0) + (this.reduceShake ? 0 : 15 * t.pulse * t.pulse));
      const ratio = t.life / t.maxLife;
      t.textObj.alpha = Math.min(1, (1 - ratio) * 2.6) * (t.mode === 'normal' && !t.major ? 0.86 : 1);
    }

    const pad = this.joystickGraphic.clear();
    if (joystick.active) {
      const { originX: x, originY: y, currentX: cx, currentY: cy } = joystick;
      const angle = Math.atan2(cy - y, cx - x);
      const r = joystick.radius ?? 36;
      const pull = Math.min(1, Math.hypot(cx - x, cy - y) / r);
      pad
        .circle(x, y, r)
        .fill({ color: 0x0f1114, alpha: 0.21 })
        .stroke({ color: 0xc5ac77, width: 1.15, alpha: 0.68 });
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        const dx = Math.cos(a),
          dy = Math.sin(a);
        pad.moveTo(x + dx * (r - 4), y + dy * (r - 4)).lineTo(x + dx * (r + 1), y + dy * (r + 1));
      }
      pad.stroke({ color: 0xe8c784, width: 1.35, alpha: 0.82 });
      if (pull > 0.1) {
        pad
          .arc(x, y, r + 3, angle - 0.48, angle + 0.48)
          .stroke({ color: 0xffdf96, width: 2.4, alpha: pull * 0.86 });
        pad.moveTo(x, y).lineTo(cx, cy).stroke({ color: 0xffd38c, width: 1.6, alpha: 0.66 });
      }
      pad
        .circle(cx, cy, 9)
        .fill({ color: 0x531914, alpha: 0.72 })
        .stroke({ color: 0xfada9f, width: 1.5, alpha: 0.93 })
        .moveTo(cx, cy - 6)
        .lineTo(cx + 4, cy)
        .lineTo(cx, cy + 6)
        .lineTo(cx - 4, cy)
        .closePath()
        .fill({ color: 0xffdc97, alpha: 0.96 });
    }

    return this.camera.update(dt);
  }
}
