import { CanvasSource, Container, Sprite, Texture } from 'pixi.js';

const TAU = Math.PI * 2;
export const SWORD_ARC = 0.94;
export const MIRROR_ARC = 0.54;

export type Mark =
  | 'jadeJian'
  | 'charm'
  | 'jadeWake'
  | 'emberWake'
  | 'jadeMandala'
  | 'emberMandala'
  | 'edge'
  | 'swordlight'
  | 'thread'
  | 'cinder'
  | 'slash'
  | 'crimson'
  | 'fan'
  | 'beam'
  | 'solar'
  | 'ink'
  | 'wire'
  | 'link'
  | 'bolt'
  | 'talisman'
  | 'bell'
  | 'blade'
  | 'coin'
  | 'return'
  | 'jar'
  | 'ring'
  | 'blast'
  | 'lotus'
  | 'fire'
  | 'ward'
  | 'net'
  | 'taiji'
  | 'well'
  | 'arc'
  | 'seal';

/**
 * Paint ornamental combat marks once at atlas resolution. A handful of transparent
 * sprites then carry the animation, independent of world zoom and refresh rate.
 */
function paintMark(kind: Mark): Texture {
  if (typeof document === 'undefined') return Texture.EMPTY;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const g = canvas.getContext('2d')!;
  g.scale(2, 2);
  g.translate(128, 128);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const gold = '#f9c56e',
    silk = '#fff3ce',
    jade = '#7ce8d8';
  const dot = (x: number, y: number, r: number, color: string) => {
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fillStyle = color;
    g.fill();
  };
  const line = (x: number, y: number, x2: number, y2: number, w: number, c: string) => {
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x2, y2);
    g.lineWidth = w;
    g.strokeStyle = c;
    g.stroke();
  };
  const rim = (r: number, w: number, color: string, start = 0, end = TAU) => {
    g.beginPath();
    g.arc(0, 0, r, start, end);
    g.lineWidth = w;
    g.strokeStyle = color;
    g.stroke();
  };
  const glow = (color: string, radius: number, outer = false) => {
    const h = g.createRadialGradient(0, 0, 0, 0, 0, radius);
    h.addColorStop(0, color + (outer ? '05' : '84'));
    h.addColorStop(0.6, color + (outer ? '14' : '3a'));
    h.addColorStop(0.9, color + (outer ? '84' : '0b'));
    h.addColorStop(1, color + '00');
    g.fillStyle = h;
    g.fillRect(-radius, -radius, radius * 2, radius * 2);
  };
  const spokes = (n: number, draw: (i: number) => void) => {
    g.save();
    for (let i = 0; i < n; i++) {
      draw(i);
      g.rotate(TAU / n);
    }
    g.restore();
  };
  const seal = (color: string) => {
    rim(120, 1.2, color);
    rim(116, 0.5, color);
    rim(88, 0.7, color);
    spokes(8, (i) => {
      for (let k = 0; k < 3; k++) {
        const x = 96 + k * 6;
        if (i & (1 << k)) line(x, -11, x, 11, 2.7, color);
        else {
          line(x, -11, x, -3, 2.7, color);
          line(x, 3, x, 11, 2.7, color);
        }
      }
      dot(96, 39, 1.7, color);
    });
    spokes(32, (i) => line(121, 0, i % 4 === 0 ? 127 : 124, 0, 0.8, color));
  };
  if (kind === 'jadeJian') {
    glow('#26ffd7', 112);
    const blade = new Path2D('M-53 -12 L77 -8 L123 0 L77 9 L-53 12Z');
    g.shadowColor = '#3bffef';
    g.shadowBlur = 20;
    g.strokeStyle = '#85fff6';
    g.lineWidth = 6;
    g.stroke(blade);
    g.fillStyle = '#f8fff6';
    g.fill(blade);
    g.shadowBlur = 0;
    g.fillStyle = '#159594';
    g.fill(new Path2D('M-52 1 L105 0 L49 6 L-52 11Z'));
    line(-53, 0, 83, 0, 3, '#c4fff6');
    line(-99, 0, -54, 0, 15, '#0d383a');
    line(-99, -5, -54, -5, 3, gold);
    for (let i = 0; i < 4; i++) line(-76 - i * 5, -5, -72 - i * 5, 6, 2, '#84e9cb');
    const guard = new Path2D('M-49 -5 L-34 -38 L-55 -28 L-66 0 L-55 28 L-34 38 L-49 5Z');
    g.lineWidth = 6;
    g.strokeStyle = '#224945';
    g.stroke(guard);
    g.fillStyle = gold;
    g.fill(guard);
    dot(-55, 0, 10, silk);
    dot(-55, 0, 6, '#167675');
    dot(-101, 0, 9, gold);
    g.strokeStyle = '#5becc9';
    g.lineWidth = 5;
    g.stroke(new Path2D('M-105 0 Q-109 8 -126 -10 M-105 1 Q-110 13 -122 9'));
  } else if (kind === 'charm') {
    glow('#ff7d17', 126);
    const paper = new Path2D(
      'M-114 -54 Q-81 -79 5 -61 Q53 -50 108 -64 L114 63 Q62 82 -2 63 Q-64 44 -112 70 L-101 28 L-112 17 L-98 2 Z',
    );
    const h = g.createLinearGradient(-115, 0, 110, 0);
    h.addColorStop(0, '#ff7526');
    h.addColorStop(0.3, '#ffdd55');
    h.addColorStop(0.55, '#ffae2e');
    h.addColorStop(0.96, '#fff9a7');
    g.shadowBlur = 18;
    g.shadowColor = '#ff5117';
    g.fillStyle = h;
    g.fill(paper);
    g.shadowBlur = 0;
    g.strokeStyle = '#ffe595';
    g.lineWidth = 5;
    g.stroke(paper);
    g.strokeStyle = '#9a200e';
    g.lineWidth = 5;
    g.stroke(new Path2D('M-87 -48 Q-51 -63 5 -47 Q52 -36 96 -49 L100 48 Q62 62 0 47 Q-63 29 -85 46'));
    g.strokeStyle = '#ac1509';
    g.lineWidth = 11;
    g.stroke(
      new Path2D(
        'M80 -29 L58 -20 L80 -4 L58 11 L80 28 M45 -33 L32 30 L14 -10 L-9 22 L-22 -33 L-37 29 M59 -2 L-55 0 L-45 -17 M-60 -23 L-79 -23 L-79 15 L-60 15 Z',
      ),
    );
  } else if (kind === 'jadeWake' || kind === 'emberWake') {
    const hot = kind === 'emberWake';
    const h = g.createLinearGradient(-127, 0, 124, 0);
    h.addColorStop(0, hot ? '#ff6c2600' : '#50e6ff00');
    h.addColorStop(0.47, hot ? '#ff522777' : '#37ffe671');
    h.addColorStop(0.94, hot ? '#ffce65ee' : '#a2fff6ef');
    h.addColorStop(1, hot ? '#ffe8b100' : '#b9fff600');
    g.fillStyle = h;
    g.fill(
      new Path2D(
        hot
          ? 'M-126 27 Q-62 -6 -98 -32 Q-53 7 -7 -13 L-45 -73 Q4 -32 120 -84 L124 55 Q53 79 3 26 L46 75 Q-22 36 -126 27'
          : 'M-125 0 Q-28 -4 121 -53 L121 53 Q-28 4 -125 0',
      ),
    );
    g.strokeStyle = h;
    g.lineWidth = hot ? 8 : 5;
    g.stroke(new Path2D('M-122 -42 Q-4 -34 115 -90 M-76 78 Q26 75 116 54 M-117 19 L111 5'));
    for (let i = 0; i < 8; i++)
      dot(83 - i * 21, Math.sin(i * 29) * 95, hot ? 7 - i * 0.5 : 3, hot ? '#ffc342bd' : '#96fff7ac');
  } else if (kind === 'jadeMandala' || kind === 'emberMandala') {
    const hot = kind === 'emberMandala';
    const ink = hot ? '#ffb247' : '#6cffef';
    glow(hot ? '#ff6d28' : '#24ccb9', 125, true);
    seal(ink);
    spokes(8, () => {
      g.lineWidth = 1.1;
      g.strokeStyle = silk;
      g.stroke(new Path2D('M88 0 Q61 -3 45 -22 L55 0 L45 22 Q61 3 88 0 M65 0 L83 0'));
      dot(59, 0, 2, ink);
      rim(78, 1.7, ink, 0.1, 0.69);
    });
    rim(49, 1, ink);
    rim(45, 0.6, silk);
  } else if (kind === 'edge') {
    glow('#ffd793', 119);
    g.shadowColor = gold;
    g.shadowBlur = 10;
    g.fillStyle = '#fff9e7';
    g.fill(new Path2D('M-126 0 Q-12 -5 -4 -15 L0 -81 L5 -12 Q12 -4 123 0 Q12 4 6 14 L2 86 L-5 14 Q-12 5 -126 0'));
  } else if (kind === 'swordlight') {
    const h = g.createLinearGradient(-128, 0, 128, 0);
    h.addColorStop(0, '#ffd25c00');
    h.addColorStop(0.2, '#ffbb4388');
    h.addColorStop(0.8, '#ffffd7');
    h.addColorStop(1, '#fffcea');
    g.shadowColor = '#ff9d2d';
    g.shadowBlur = 16;
    g.fillStyle = h;
    g.fill(new Path2D('M-128 -9 L82 -17 L127 0 L82 17 L-128 9 Z'));
    g.fillStyle = '#ba5c29';
    g.fill(new Path2D('M-92 3 L92 0 L-93 10 Z'));
    g.strokeStyle = h;
    g.lineWidth = 6;
    g.stroke(new Path2D('M-115 -4 L-37 -24 L28 -18 M-80 28 L-27 34 L48 20'));
  } else if (kind === 'thread' || kind === 'cinder') {
    const flame = kind === 'cinder';
    const h = g.createLinearGradient(-128, 0, 128, 0);
    h.addColorStop(0, '#ad551200');
    h.addColorStop(0.44, flame ? '#f8562380' : '#e4b16450');
    h.addColorStop(0.95, flame ? '#ffe693' : '#fff5c3');
    h.addColorStop(1, '#fff5c300');
    g.fillStyle = h;
    g.fill(new Path2D('M-128 10 Q-13 5 128 -46 L128 46 Q-10 16 -128 10'));
    g.strokeStyle = h;
    g.lineWidth = 9;
    g.stroke(new Path2D('M-98 -43 Q4 -64 124 -72 M-68 86 Q-24 72 121 64'));
  } else if (kind === 'slash' || kind === 'crimson' || kind === 'fan') {
    const fan = kind === 'fan',
      a = fan ? MIRROR_ARC : SWORD_ARC;
    const color = kind === 'crimson' ? '#ff663e' : '#ffce73';
    const h = g.createRadialGradient(0, 0, 0, 0, 0, 121);
    h.addColorStop(0, color + '08');
    h.addColorStop(0.65, color + '1e');
    h.addColorStop(0.93, color + (fan ? '43' : '79'));
    h.addColorStop(1, color + '00');
    g.beginPath();
    g.moveTo(0, 0);
    g.arc(0, 0, 120, -a, a);
    g.closePath();
    g.fillStyle = h;
    g.fill();
    g.shadowBlur = 10;
    g.shadowColor = color;
    if (fan) {
      for (let i = -4; i <= 4; i++) {
        const angle = (i * a) / 4;
        line(
          0,
          0,
          Math.cos(angle) * 120,
          Math.sin(angle) * 120,
          Math.abs(i) === 4 ? 1.1 : 0.6,
          Math.abs(i) === 4 ? silk : gold + '9a',
        );
      }
      rim(105, 0.6, gold, -a, a);
      rim(120, 1.1, silk, -a, a);
      for (let i = 0; i < 9; i++) {
        const angle = -a + (i * a) / 4;
        dot(Math.cos(angle) * 112, Math.sin(angle) * 112, 1.2, silk);
      }
    } else {
      const glaze = g.createLinearGradient(0, -100, 0, 100);
      glaze.addColorStop(0, color + '12');
      glaze.addColorStop(0.25, color);
      glaze.addColorStop(0.62, silk);
      glaze.addColorStop(0.82, '#ffffff');
      glaze.addColorStop(1, color + 'a0');
      g.beginPath();
      g.arc(0, 0, 120, -a, a);
      g.bezierCurveTo(131, 24, 123, -40, 72, -96);
      g.fillStyle = glaze;
      g.fill();
      rim(120, 1.45, silk, -a * 0.72, a * 0.98);
      rim(123, 0.66, color, -a * 0.52, a * 0.72);
      rim(106, 1.1, color, -a * 0.84, a * 0.57);
      rim(101, 0.58, silk, -a * 0.33, a * 0.81);
      g.shadowBlur = 0;
      for (let i = 0; i < 46; i++) {
        const b = ((i / 46) * 2 - 1) * a,
          r = 89 + Math.sin(i * 19) * 20;
        rim(r, 0.31 + (i % 5) * 0.17, i % 3 ? silk + 'ae' : color, b, b + 0.011 * (1 + (i % 8)));
      }
    }
  } else if (
    kind === 'beam' ||
    kind === 'solar' ||
    kind === 'ink' ||
    kind === 'wire' ||
    kind === 'link' ||
    kind === 'bolt'
  ) {
    const c =
      kind === 'bolt'
        ? '#af97ff'
        : kind === 'link'
          ? '#7bd8f8'
          : kind === 'ink' || kind === 'wire'
            ? '#fd7846'
            : kind === 'solar'
              ? '#fdeec9'
              : gold;
    const h = g.createLinearGradient(0, -128, 0, 128);
    h.addColorStop(0, c + '00');
    h.addColorStop(0.5, c + '60');
    h.addColorStop(1, c + '00');
    g.fillStyle = h;
    g.fillRect(-128, -128, 256, 256);
    if (kind === 'link') {
      g.scale(1, 4);
      for (let i = 0; i < 16; i++) {
        g.beginPath();
        g.ellipse(i * 16 - 120, 0, 12, i % 2 ? 4 : 8, 0, 0, TAU);
        g.lineWidth = 4;
        g.strokeStyle = '#293548';
        g.stroke();
        g.lineWidth = 1.8;
        g.strokeStyle = i % 2 ? '#99cce1' : '#ddfafb';
        g.stroke();
      }
    } else if (kind === 'bolt') {
      const segments = new Path2D(
        'M-128 0 L-98 -12 L-76 35 L-68 6 L-40 15 L-7 -58 L-11 -11 L20 -26 L53 42 L54 4 L75 21 L112 -21 L128 0',
      );
      g.shadowBlur = 17;
      g.shadowColor = c;
      g.strokeStyle = '#a786f8';
      g.lineWidth = 6;
      g.stroke(segments);
      g.strokeStyle = '#fcf9ff';
      g.lineWidth = 2.6;
      g.stroke(segments);
      g.lineWidth = 1.2;
      g.stroke(new Path2D('M-40 15 L-19 55 L-6 37 L13 76 M54 4 L68 -48 L83 -28 L85 -84'));
    } else if (kind === 'ink' || kind === 'wire') {
      line(-128, 0, 128, 0, 38, '#29101ad6');
      line(-128, 0, 128, 0, 18, '#d55129');
      line(-128, 0, 128, 0, 6, '#ffe5a7');
      if (kind === 'wire') {
        g.save();
        g.scale(1, 2.8);
        for (let x = -104; x <= 104; x += 52) {
          dot(x, 0, 14, '#e9ad53');
          dot(x, 0, 8, '#9f3825');
        }
        g.restore();
      } else {
        line(-113, 0, -104, -66, 2.4, '#ffe496');
        line(113, 0, 104, 66, 2.4, '#ffe496');
        line(-101, 0, -98, 42, 2.4, '#ffe496');
        line(101, 0, 98, -42, 2.4, '#ffe496');
      }
    } else {
      line(-128, 0, 128, 0, kind === 'solar' ? 26 : 14, silk);
      line(-128, -55, 128, -55, 2, c);
      line(-128, 55, 128, 55, 2, c);
    }
  } else if (kind === 'seal') {
    glow('#db4833', 128);
    g.rotate(Math.PI / 4);
    g.fillStyle = '#8a231b';
    g.fillRect(-63, -63, 126, 126);
    g.lineWidth = 5;
    g.strokeStyle = gold;
    g.strokeRect(-60, -60, 120, 120);
    g.lineWidth = 3;
    g.strokeRect(-51, -51, 102, 102);
    g.lineWidth = 8;
    g.strokeStyle = silk;
    g.stroke(new Path2D('M-21 -34 H-31 V35 H-4 V18 H-16 V-13 H0 V-34 H32 V-12 H16 V33 M3 5 H35 V34'));
  } else if (kind === 'talisman') {
    glow(gold, 128);
    g.rotate(Math.PI / 2);
    g.fillStyle = '#ffe294';
    g.fillRect(-42, -96, 84, 192);
    g.strokeStyle = '#b9311e';
    g.lineWidth = 4;
    g.strokeRect(-34, -88, 68, 176);
    line(-21, -63, 21, -63, 5, '#a31618');
    line(-17, -46, 17, -46, 6, '#a31618');
    line(0, -76, 0, 55, 5, '#ae2018');
    g.beginPath();
    g.moveTo(-20, -31);
    g.bezierCurveTo(22, -44, 37, -6, -5, 9);
    g.lineTo(-22, 29);
    g.lineTo(19, 25);
    g.lineTo(12, 52);
    g.lineTo(-10, 63);
    g.stroke();
  } else if (kind === 'coin' || kind === 'return' || kind === 'blade') {
    const c = kind === 'return' ? jade : kind === 'blade' ? '#a1ec99' : gold;
    glow(c, 128);
    g.shadowBlur = 12;
    g.shadowColor = c;
    g.fillStyle = silk;
    g.beginPath();
    g.moveTo(122, 0);
    g.lineTo(55, -18);
    g.lineTo(-47, -14);
    g.lineTo(-47, 14);
    g.lineTo(55, 18);
    g.fill();
    line(-80, 0, 97, 0, 6, c);
    line(-44, -39, -44, 39, 9, gold);
    line(-43, 0, -98, 0, 14, '#bc5e32');
    line(-116, 9, -99, 0, 9, c);
    if (kind !== 'blade')
      for (let x = -26; x <= 49; x += 25) {
        dot(x, 0, 14, '#93632b');
        dot(x, 0, 12, gold);
        g.fillStyle = '#755027';
        g.fillRect(x - 4, -4, 8, 8);
      }
  } else if (kind === 'bell' || kind === 'jar') {
    glow(gold, 125);
    const h = g.createLinearGradient(-86, 0, 86, 0);
    h.addColorStop(0, '#663417');
    h.addColorStop(0.4, kind === 'bell' ? '#fff2a8' : '#dd8d59');
    h.addColorStop(0.8, '#79451c');
    h.addColorStop(1, gold);
    g.fillStyle = h;
    g.lineWidth = 5;
    g.strokeStyle = gold;
    if (kind === 'bell') {
      dot(0, -78, 18, gold);
      dot(0, -78, 9, '#55361e');
      dot(0, 68, 14, gold);
      g.beginPath();
      g.moveTo(-86, 54);
      g.bezierCurveTo(-47, 9, -76, -65, 0, -65);
      g.bezierCurveTo(76, -65, 47, 9, 86, 54);
      g.closePath();
      g.fillStyle = h;
      g.fill();
      g.stroke();
      line(-66, 32, 66, 32, 6, '#ac5735');
      line(-52, -14, 52, -14, 6, '#ac5735');
      dot(0, 8, 12, '#8c4027');
      dot(0, 8, 7, gold);
    } else {
      g.beginPath();
      g.ellipse(0, 15, 83, 78, 0, 0, TAU);
      g.fill();
      g.stroke();
      line(-45, -61, 45, -61, 28, '#894524');
      line(-52, -73, 52, -73, 14, gold);
      g.rotate(Math.PI / 4);
      g.fillStyle = '#bc3e28';
      g.fillRect(-37, -37, 74, 74);
      line(-20, 0, 20, 0, 5, gold);
      line(0, -20, 0, 20, 5, gold);
    }
  } else {
    const c = kind === 'lotus' || kind === 'well' ? jade : kind === 'fire' || kind === 'net' ? '#f68a4d' : gold;
    if (kind !== 'arc') glow(c, 128, true);
    if (kind === 'fire') {
      rim(120, 1.2, c);
      spokes(15, (i) => {
        const path = new Path2D('M115 3 C110 35 76 9 68 41 Q66 15 91 10 Q80 -17 96 -28 Q89 -5 115 3');
        g.fillStyle = i % 2 ? '#fe963e36' : '#f7643336';
        g.fill(path);
        g.lineWidth = 0.8;
        g.strokeStyle = c;
        g.stroke(path);
        rim(114, 1.3, gold, -0.05, 0.16);
        dot(65 + i * 0.6, 22 + (i % 3) * 7, (i % 2) + 1, silk);
      });
    } else if (kind === 'lotus') {
      spokes(10, (i) => {
        g.beginPath();
        g.moveTo(18, 0);
        g.bezierCurveTo(66, 4, 63, 33, 118, 0);
        g.bezierCurveTo(75, -29, 43, -17, 18, 0);
        g.fillStyle = c + '28';
        g.fill();
        g.lineWidth = i % 2 ? 1.2 : 0.6;
        g.strokeStyle = c;
        g.stroke();
      });
      rim(119, 1.1, c);
      rim(81, 0.8, c);
    } else if (kind === 'net' || kind === 'well' || kind === 'ward' || kind === 'taiji') {
      seal(c);
      if (kind === 'net') {
        spokes(8, () => {
          line(0, 0, 88, 0, 1.2, gold);
          g.beginPath();
          for (const r of [40, 57, 73, 87]) {
            g.moveTo(r, 0);
            g.quadraticCurveTo(r * 0.67, r * 0.28, Math.SQRT1_2 * r, Math.SQRT1_2 * r);
          }
          g.strokeStyle = c;
          g.lineWidth = 0.95;
          g.stroke();
        });
      } else if (kind === 'well') {
        spokes(8, () => {
          const path = new Path2D('M0 0 C-12 67 68 87 87 0 Q64 64 31 55 Q-2 41 0 0');
          g.fillStyle = '#73ddeb43';
          g.fill(path);
          g.strokeStyle = c;
          g.lineWidth = 1;
          g.stroke(path);
        });
      } else spokes(8, () => line(87, 0, -61, 61, 1.1, c + 'ad'));
      rim(36, 1, c);
      rim(41, 0.8, c);
      if (kind === 'taiji') {
        dot(0, 0, 35, '#202124');
        dot(0, 17, 17, silk);
        g.beginPath();
        g.arc(0, 0, 35, -Math.PI / 2, Math.PI / 2);
        g.fillStyle = silk;
        g.fill();
        dot(0, -17, 17, '#202124');
        dot(0, 17, 5, '#202124');
        dot(0, -17, 5, silk);
      }
    } else if (kind === 'arc') {
      for (let i = 0; i < 16; i++)
        rim(120, 1 + i * 0.4, 'rgba(255,202,91,' + i / 18 + ')', -0.85 + i * 0.05, -0.79 + i * 0.05);
    } else {
      rim(120, 2, silk);
      rim(116, 1, gold);
      rim(102, 0.8, c);
      spokes(24, (i) => line(118, 0, i % 2 === 0 ? 108 : 114, 0, 1, c));
      if (kind === 'blast') {
        glow(gold, 86);
        spokes(17, (i) => line(5, 0, 60 + i * 3.3, 1, 1 + (i % 3), silk));
      }
    }
  }
  return new Texture({
    source: new CanvasSource({ resource: canvas, scaleMode: 'linear', autoGenerateMipmaps: true }),
  });
}

export class SpellPainter {
  readonly container = new Container();
  private readonly marks = new Map<Mark, Texture>();
  private readonly pool: Sprite[] = [];
  private cursor = 0;

  frame(): void {
    this.cursor = 0;
  }
  finish(): void {
    while (this.cursor < this.pool.length && this.pool[this.cursor].visible) {
      this.pool[this.cursor++].visible = false;
    }
  }
  at(kind: Mark, x: number, y: number, width: number, height = width, angle = 0, alpha = 1): void {
    let tex = this.marks.get(kind);
    if (!tex) {
      tex = paintMark(kind);
      this.marks.set(kind, tex);
    }
    let sp = this.pool[this.cursor];
    if (!sp) {
      sp = new Sprite(tex);
      sp.anchor.set(0.5);
      this.pool.push(sp);
      this.container.addChild(sp);
    }
    this.cursor++;
    sp.visible = true;
    sp.texture = tex;
    sp.position.set(x, y);
    sp.scale.set(width / tex.width, height / tex.height);
    sp.rotation = angle;
    sp.alpha = Math.min(1, Math.max(0, alpha));
  }
  round(kind: Mark, x: number, y: number, radius: number, angle = 0, alpha = 1): void {
    const size = (radius * 256) / 120;
    this.at(kind, x, y, size, size, angle, alpha);
  }
  segment(kind: Mark, x: number, y: number, x2: number, y2: number, thickness: number, alpha = 1): void {
    this.at(
      kind,
      (x + x2) * 0.5,
      (y + y2) * 0.5,
      Math.hypot(x2 - x, y2 - y),
      thickness,
      Math.atan2(y2 - y, x2 - x),
      alpha,
    );
  }
}
