import { describe, expect, it, vi } from 'vitest';
import { FOLEY_RATE, renderFoley, type Foley } from '../audio/Foley';
import { FolkAudioEngine } from '../audio/FolkAudioEngine';
import { createDefaultSaveData } from '../core/SaveManager';

describe('combat and UI sound effects', () => {
  it('produces short, distinct, unclipped one-shots with clean edges and no combat RNG calls', () => {
    const kinds: Foley[] = [
      'slash',
      'pierce',
      'lightning',
      'fire',
      'spirit',
      'bell',
      'fracture',
      'crit',
      'seal',
      'hurt',
      'paper',
      'jadeDraw',
      'jadeRain',
      'inkFlick',
      'inkFlare',
      'coin',
      'focus',
      'confirm',
      'back',
    ];
    const rng = vi.spyOn(Math, 'random');
    const effects = kinds.map(renderFoley);
    const calls = rng.mock.calls.length;
    rng.mockRestore();
    expect(calls).toBe(0);
    const attacks = new Set<string>();
    for (const pcm of effects) {
      expect(pcm.length).toBeLessThanOrEqual(FOLEY_RATE / 2);
      expect(Math.abs(pcm[0]) + Math.abs(pcm[pcm.length - 1])).toBe(0);
      expect(Math.max(...pcm.map(Math.abs))).toBeLessThan(1);
      const first = pcm.slice(0, FOLEY_RATE * 0.01);
      expect(Math.max(...first.map(Math.abs))).toBeGreaterThan(0.12);
      attacks.add(first.join(','));
    }
    expect(attacks.size).toBe(kinds.length);
  });

  it('suppresses all new feedback before calling the audio device when muted or effects are disabled', () => {
    const audio = new FolkAudioEngine();
    const unlock = vi.spyOn(audio, 'unlock').mockImplementation(() => {});
    for (const patch of [{ muted: true }, { sfxEnabled: false }, { masterVolume: 0 }, { effectsVolume: 0 }]) {
      audio.applySettings({ ...createDefaultSaveData().settings, ...patch });
      audio.playPlayerHurt();
      audio.playDanger();
      audio.playCoinPickup();
      audio.playSwordSlash();
      audio.playTalismanCast();
      audio.playBarrage('sword', false);
      audio.playBarrage('talisman', true);
      audio.playUi('confirm');
      audio.playEnemyHit(true, 'lightning', true, true, -1);
    }
    expect(unlock).not.toHaveBeenCalled();
  });

  it('gives both charged volleys a longer tail than normal without relying on a louder attack', () => {
    for (const [normal, peak] of [
      ['jadeDraw', 'jadeRain'],
      ['inkFlick', 'inkFlare'],
    ] as const) {
      const shot = renderFoley(normal);
      const burst = renderFoley(peak);
      expect(shot.length).toBeLessThan(FOLEY_RATE * 0.25);
      expect(burst.length).toBeGreaterThan(shot.length * 2);
      const tail = burst.slice(FOLEY_RATE * 0.25, FOLEY_RATE * 0.35);
      expect(Math.max(...tail.map(Math.abs))).toBeGreaterThan(0.1);
    }
  });
});
