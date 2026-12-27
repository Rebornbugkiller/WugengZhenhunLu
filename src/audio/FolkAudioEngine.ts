import { createDefaultSaveData, type SaveData } from '../core/SaveManager';
import { FOLEY_RATE, renderFoley, type Foley, type HitKind, type UiCue } from './Foley';

interface Contact {
  kind: HitKind;
  crit: boolean;
  kill: boolean;
  major: boolean;
  pan: number;
  priority: number;
}

export class FolkAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private combatGain: GainNode | null = null;
  private tracks: { element: HTMLAudioElement; gain: GainNode }[] = [];
  private settings = createDefaultSaveData().settings;
  private playing = false;
  private boss = false;
  private readonly cues = new Map<string, AudioBuffer>();
  private soulCombo = 0;
  private lastSoulTime = -500;
  private lastHitSfxTime = -500;
  private lastAccent = -500;
  private lastSeal = -500;
  private pendingHit: Contact | null = null;
  private variation = 0;
  private readonly lastPlayed = new Map<string, number>();
  private lastDanger = -600;
  private weights = [1, 0, 0];

  applySettings(settings: SaveData['settings']) {
    this.settings = { ...settings };
    this.mix();
  }
  private mix() {
    if (!this.ctx || !this.masterGain) return;
    const s = this.settings,
      main = s.muted ? 0 : s.masterVolume;
    const fx = s.sfxEnabled ? main * s.effectsVolume : 0,
      music = s.bgmEnabled ? main * s.musicVolume : 0;
    this.masterGain.gain.setTargetAtTime(fx * 0.64, this.ctx.currentTime, fx ? 0.025 : 0.005);
    for (const [i, t] of this.tracks.entries()) {
      const volume =
        i === 0
          ? this.boss
            ? 0
            : music * 0.79
          : i === 1
            ? this.boss
              ? music
              : 0
            : fx * 0.35 * this.weights[i - 2];
      const muted = s.muted || (i < 2 ? !music : !fx);
      t.gain.gain.setTargetAtTime(this.playing ? volume : 0, this.ctx.currentTime, muted ? 0.01 : 0.42);
    }
  }
  unlock() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.masterGain = this.ctx.createGain();
      const s = this.settings;
      this.masterGain.gain.value = !s.muted && s.sfxEnabled ? s.masterVolume * s.effectsVolume * 0.64 : 0;
      this.combatGain = this.ctx.createGain();
      this.combatGain.connect(this.masterGain);
      const context = this.ctx;
      for (const name of ['watch', 'storm', 'slash', 'rooster']) {
        void fetch('./sound/' + name + '.mp3')
          .then((r) => r.arrayBuffer())
          .then((bytes) => context.decodeAudioData(bytes))
          .then((clip) => this.cues.set(name, clip))
          .catch(() => console.warn('使用备用音效', name));
      }
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -10;
      limiter.knee.value = 6;
      limiter.attack.value = 0.004;
      limiter.ratio.value = 12;
      this.masterGain.connect(limiter);
      limiter.connect(this.ctx.destination);
      for (const name of ['night', 'battle', 'village', 'town', 'tomb']) {
        const element = new Audio('./sound/' + name + '.mp3');
        element.loop = true;
        const gain = this.ctx.createGain();
        gain.gain.value = 0;
        this.ctx.createMediaElementSource(element).connect(gain);
        gain.connect(limiter);
        this.tracks.push({ element, gain });
      }
      this.mix();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }
  startBgm() {
    this.unlock();
    this.pendingHit = null;
    this.lastHitSfxTime = this.lastAccent = this.lastSeal = this.lastSoulTime = -1000;
    this.lastPlayed.clear();
    this.playing = true;
    for (const { element } of this.tracks)
      void element.play().catch((err) => console.warn('音轨未能播放', err));
    this.mix();
  }
  stopBgm() {
    this.playing = false;
    for (const t of this.tracks) t.element.pause();
    this.mix();
  }
  setWatchState(_watch: number, bossActive: boolean) {
    if (bossActive === this.boss) return;
    this.boss = bossActive;
    this.mix();
  }
  setRegion(weights: number[]) {
    if (weights.some((w, i) => Math.abs(w - this.weights[i]) > 0.016)) {
      this.weights = weights;
      this.mix();
    }
  }

  // Keep damage and telegraphs audible without changing the music mix.
  private clearSpace(duration: number) {
    if (!this.ctx || !this.combatGain) return;
    const gain = this.combatGain.gain,
      now = this.ctx.currentTime;
    gain.cancelAndHoldAtTime(now);
    gain.setTargetAtTime(0.37, now, 0.006);
    gain.setTargetAtTime(1, now + duration, 0.085);
  }

  private ready(name: string, cooldownMs: number) {
    const now = performance.now();
    if (now - (this.lastPlayed.get(name) ?? -Infinity) < cooldownMs || !this.canPlaySfx()) return false;
    this.lastPlayed.set(name, now);
    return true;
  }

  private cue(name: string, level: number, rate = 1, pan = 0, combat = false, offset = 0) {
    const buffer = this.cues.get(name);
    const bus = combat ? this.combatGain : this.masterGain;
    if (!buffer || !this.ctx || !bus) return false;
    const source = this.ctx.createBufferSource();
    const channel = this.ctx.createGain();
    const now = this.ctx.currentTime;
    if (offset > 0) {
      channel.gain.setValueAtTime(0, now);
      channel.gain.linearRampToValueAtTime(level, now + 0.008);
    } else channel.gain.value = level;
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(channel);
    if (pan) {
      const stereo = this.ctx.createStereoPanner();
      stereo.pan.value = pan;
      channel.connect(stereo);
      stereo.connect(bus);
    } else channel.connect(bus);
    source.start(now, offset);
    return true;
  }

  private nextVariation() {
    // Vary resonance between contacts without consuming gameplay randomness.
    this.variation = (this.variation + 0.618034) % 1;
    return this.variation;
  }

  private foley(kind: Foley, gain: number, pan = 0, combat = true, pitch = 1) {
    if (!this.ctx) return;
    const key = 'foley/' + kind;
    if (!this.cues.has(key)) {
      const pcm = renderFoley(kind);
      const buffer = this.ctx.createBuffer(1, pcm.length, FOLEY_RATE);
      buffer.copyToChannel(pcm, 0);
      this.cues.set(key, buffer);
    }
    this.cue(key, gain, pitch * (0.939 + this.nextVariation() * 0.122), pan, combat);
  }

  playDanger() {
    const time = performance.now();
    if (time - this.lastDanger < 450 || !this.canPlaySfx()) return;
    this.lastDanger = time;
    this.clearSpace(0.15);
    this.tone(315, 0.4, 'sine', 0.46, 210);
    this.tone(629, 0.35, 'triangle', 0.23, 420, 0.075);
  }
  private canPlaySfx(): boolean {
    const s = this.settings;
    if (!s.sfxEnabled || s.muted || !s.masterVolume || !s.effectsVolume) return false;
    this.unlock();
    return this.ctx?.state === 'running';
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    endFreq?: number,
    delay = 0,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  // 打更梆锣声：“梆！梆！铛——”
  playGongWatchChange(): void {
    if (!this.canPlaySfx()) return;
    if (this.cue('watch', 1.1)) return;
    // Two crisp bamboo clapper hits (梆！梆！)
    this.tone(1120, 0.07, 'triangle', 0.26, 860, 0);
    this.tone(1160, 0.07, 'triangle', 0.26, 880, 0.2);
    // Deep metallic brass gong with inharmonic shimmer (铛——)
    this.tone(196, 1.35, 'triangle', 0.24, 182, 0.44);
    this.tone(311, 1.15, 'triangle', 0.16, 294, 0.44);
    this.tone(466, 0.85, 'sine', 0.12, 440, 0.45);
  }

  // 吸魂时保留原有上行音阶，收住高音，避免后期连续拾取时持续尖鸣。
  playSoulPickup(): void {
    const nowMs = performance.now();
    if (nowMs - this.lastSoulTime < 85 || !this.canPlaySfx()) return;
    if (nowMs - this.lastSoulTime < 550) {
      this.soulCombo = Math.min(7, this.soulCombo + 1);
    } else {
      this.soulCombo = 0;
    }
    this.lastSoulTime = nowMs;
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5];
    const freq = pentatonic[this.soulCombo];
    this.tone(freq, 0.115, 'sine', 0.12 - this.soulCombo * 0.01, freq * 1.06);
  }

  playCoinPickup() {
    if (this.ready('coin', 148)) this.foley('coin', 0.54);
  }

  playUi(kind: UiCue) {
    if (kind === 'focus') {
      // Hover alone isn't permission to create or resume the audio context.
      if (this.ctx?.state !== 'running' && !globalThis.navigator?.userActivation?.isActive) return;
      if (!this.ready('focus', 72)) return;
      this.foley(kind, 0.27, 0, false);
    } else if (this.ready('click', 42)) {
      this.lastPlayed.set('focus', performance.now());
      this.foley(kind, 0.62, 0, false);
    }
  }

  playEnemyHit(crit = false, kind: HitKind = 'slash', kill = false, major = false, pan = 0) {
    // The attack's first target needn't be its most significant one. Pick a
    // single contact from the synchronous update before yielding to the browser.
    pan = Number.isFinite(pan) ? Math.min(1, Math.max(-1, pan)) : 0;
    const priority =
      (major && kill ? 8 : 0) + (crit ? 4 : 0) + (kill ? 2 : 0) + (major ? 1 : 0) - Math.abs(pan) * 0.8;
    if (this.pendingHit) {
      if (priority <= this.pendingHit.priority) return;
    } else {
      if (!this.canPlaySfx()) return;
      queueMicrotask(this.flushHit);
    }
    this.pendingHit = { kind, crit, kill, major, pan, priority };
  }

  private flushHit = () => {
    const hit = this.pendingHit;
    this.pendingHit = null;
    if (!hit || !this.canPlaySfx()) return;
    const now = performance.now();
    const gap = now - this.lastHitSfxTime;
    const seal = hit.major && hit.kill && now - this.lastSeal > 360;
    const accent = seal || ((hit.crit || hit.kill) && now - this.lastAccent > 186);
    if (!seal && gap < (accent ? 54 : 90)) return;
    this.lastHitSfxTime = now;
    const gain = (gap < 140 ? 0.78 : 1.04) * (1 - Math.abs(hit.pan) * 0.25);
    const pan = hit.pan * 0.71;
    this.foley(hit.kind, gain, pan, true, hit.major ? 0.88 : 1);
    if (!accent) return;
    this.lastAccent = now;
    if (seal) {
      this.lastSeal = now;
      this.clearSpace(0.11);
      this.foley('seal', 1.1, pan * 0.6, false);
    } else {
      this.foley(hit.crit ? 'crit' : 'fracture', gain * 0.82, pan);
    }
  };

  playSwordSlash(): void {
    if (!this.ready('swing', 112)) return;
    // The recorded swing peaks at 240 ms. Trim its quiet lead-in so the
    // audible movement falls inside the blade animation, just after contact.
    if (!this.cue('slash', 0.51, 1.23 + this.nextVariation() * 0.15, 0, true, 0.154)) this.foley('paper', 0.68);
  }

  playTalismanCast(): void {
    if (this.ready('paper', 126)) this.foley('paper', 0.83);
  }

  playBarrage(kind: 'sword' | 'talisman', peak: boolean): void {
    // A charged volley takes priority over nearby ordinary shots. Both use the
    // combat bus, so warnings and player damage can always cut through the tail.
    if (peak) {
      if (!this.ready('barragePeak', 1800)) return;
      this.lastPlayed.set('barrage', performance.now());
      this.foley(kind === 'sword' ? 'jadeRain' : 'inkFlare', 0.78);
    } else if (this.ready('barrage', 340)) {
      this.foley(kind === 'sword' ? 'jadeDraw' : 'inkFlick', 0.58);
    }
  }

  playThunderStrike(): void {
    if (!this.ready('storm', 580)) return;
    if (!this.cue('storm', 0.36, 1.07 + this.nextVariation() * 0.11, 0, true)) this.foley('lightning', 1.02);
  }

  playBellChime(): void {
    if (this.ready('bell', 136)) this.foley('bell', 0.51, 0, true, 1.62);
  }

  playPlayerHurt(): void {
    if (!this.canPlaySfx()) return;
    this.clearSpace(0.22);
    this.foley('hurt', 1.17, 0, false);
  }

  playLevelUp(): void {
    if (!this.canPlaySfx()) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => this.tone(f, 0.18, 'triangle', 0.17, f, idx * 0.07));
  }

  playChestOpen(isEvolution: boolean): void {
    if (!this.canPlaySfx()) return;
    const seq = isEvolution ? [440, 523.25, 659.25, 783.99, 880, 1174.66, 1318.5] : [440, 587.33, 659.25, 880];
    seq.forEach((f, idx) => {
      this.tone(f, 0.25, isEvolution ? 'triangle' : 'sine', 0.18, f * 1.02, idx * 0.09);
    });
  }

  playShrineBless(): void {
    if (!this.canPlaySfx()) return;
    this.tone(587.33, 0.3, 'sine', 0.18, 880, 0);
    this.tone(880, 0.45, 'sine', 0.2, 1174.66, 0.15);
  }

  // 五更雄鸡破晓啼鸣
  playRoosterDawn(): void {
    if (!this.canPlaySfx()) return;
    if (this.cue('rooster', 0.96)) return;
    this.tone(587, 0.16, 'triangle', 0.22, 740, 0);
    this.tone(740, 0.14, 'triangle', 0.22, 880, 0.18);
    this.tone(880, 0.16, 'triangle', 0.24, 987, 0.34);
    this.tone(1046, 0.75, 'triangle', 0.26, 840, 0.52);
  }
}
