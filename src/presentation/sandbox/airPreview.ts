// 공중전 상황 카드 장면 그림 (결정 75): 그 출격의 첫 순간을 공중전 렌더러로 그려 w×h 그림으로 떠 온다.
// 공중전 모듈과 함께 처음 쓸 때 불러온다(sandboxFlow 의 동적 import). 렌더러 하나를 계속 다시 쓴다.
import { stepAir } from '../../air/air';
import { createAirRun } from '../../air/state';
import type { WingOrder } from '../../content/aircraft';
import type { AirLaunch } from '../../squad/contract';
import { AirRenderer } from '../air/airRenderer';

let canvas: HTMLCanvasElement | null = null;
let renderer: AirRenderer | null = null;

export function previewAir(launch: AirLaunch, order: WingOrder, w: number, h: number): HTMLCanvasElement {
  canvas ??= document.createElement('canvas');
  renderer ??= new AirRenderer(canvas);
  renderer.resize();
  const s = createAirRun(launch);
  s.sandbox = { invincible: true };
  s.wingOrder = order;
  // 1.5초 진행: 호위기가 나오고 편대가 대형을 잡는다
  for (let i = 0; i < 90 && s.phase === 'playing'; i++) stepAir(s);
  renderer.render(s, s.time);
  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const scale = Math.min(canvas.width / w, canvas.height / h);
  const sw = w * scale;
  const sh = h * scale;
  out.getContext('2d')?.drawImage(canvas, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, 0, 0, w, h);
  return out;
}
