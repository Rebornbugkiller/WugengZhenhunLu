import type { PixelBaker } from '../art/PixelBaker';
import type { FolkAudioEngine } from '../audio/FolkAudioEngine';
import type { CharacterId } from '../config/characters';
import type { SaveManager } from '../core/SaveManager';
import { HUDView } from './HUDView';
import { ModalViews } from './ModalViews';
import { TitleAndHubUI } from './TitleAndHubUI';
import { connectFeedback } from './navigation';

export class UIManager {
  readonly hub: TitleAndHubUI;
  readonly hud: HUDView;
  readonly modals: ModalViews;

  constructor(
    uiLayer: HTMLElement,
    baker: PixelBaker,
    save: SaveManager,
    audio: FolkAudioEngine,
    callbacks: {
      onStartGame: (charId: CharacterId) => void;
      onTogglePause: () => void;
      onToggleMute: () => boolean;
    },
  ) {
    connectFeedback(uiLayer, audio);
    this.hub = new TitleAndHubUI(uiLayer, baker, save, audio, callbacks.onStartGame);
    this.hud = new HUDView(uiLayer, baker, {
      onTogglePause: callbacks.onTogglePause,
      onToggleMute: callbacks.onToggleMute,
    });
    this.modals = new ModalViews(uiLayer, baker);
  }
}
