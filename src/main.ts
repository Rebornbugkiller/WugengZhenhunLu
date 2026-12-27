import './styles/night.css';
import { PixelBaker } from './art/PixelBaker';
import { FolkAudioEngine } from './audio/FolkAudioEngine';
import { GameApp } from './core/GameApp';
import { SaveManager } from './core/SaveManager';

async function bootstrap() {
  const save = new SaveManager();
  const status = document.getElementById('save-status')!;
  function report() {
    status.textContent = save.error;
    status.hidden = !save.error;
  }
  window.addEventListener('save-status', report);
  report();
  const game = new GameApp(save, new FolkAudioEngine(), new PixelBaker());
  await game.init(document.getElementById('canvas-container')!, document.getElementById('ui-layer')!);
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('qa'))
    Object.assign(window, { __game: game });
  document.getElementById('boot')!.remove();
}
bootstrap().catch((err) => {
  console.error(err);
  const boot = document.getElementById('boot')!;
  boot.innerHTML = '载入失败，请检查游戏文件与显卡支持。<button>重新载入</button>';
  boot.querySelector('button')!.onclick = () => location.reload();
});
