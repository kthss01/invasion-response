// 공중전 상황 카드 장면 그림 (결정 75): 그 출격의 첫 순간을 공중전 렌더러로 그려 w×h 그림으로 떠 온다.
// 모선(또는 편대)에 가까이 대고 HUD 를 뺀 뒤 시간대 빛을 얹는다 (cardLook.ts).
// 공중전 모듈과 함께 처음 쓸 때 불러온다(sandboxFlow 의 동적 import). 렌더러 하나를 계속 다시 쓴다.
import { stepAir } from '../../air/air';
import { createAirRun } from '../../air/state';
import type { WingOrder } from '../../content/aircraft';
import type { AirLaunch } from '../../squad/contract';
import { AirRenderer } from '../air/airRenderer';
import { airFocus, gradeCard, type CardLook } from './cardLook';

let canvas: HTMLCanvasElement | null = null;
let renderer: AirRenderer | null = null;

export function previewAir(launch: AirLaunch, order: WingOrder, w: number, h: number, look: CardLook): HTMLCanvasElement {
  canvas ??= document.createElement('canvas');
  renderer ??= new AirRenderer(canvas);
  const s = createAirRun(launch);
  s.sandbox = { invincible: true };
  s.wingOrder = order;
  // 1.5초 진행: 호위기가 나오고 편대가 대형을 잡는다
  for (let i = 0; i < 90 && s.phase === 'playing'; i++) stepAir(s);
  // 모선이 있으면 모선, 없으면 편대장기를 가운데에 (편대 카드는 편대 전체가 들도록 덜 당긴다)
  const lead = s.craft[0];
  const t = airFocus(s, look);
  const at = t ? { x: t.x * 0.8 + lead.x * 0.2, y: t.y * 0.8 + lead.y * 0.2 } : { x: lead.x, y: lead.y - 40 };
  renderer.setPreview({ ...at, zoom: look.zoom });
  try {
    renderer.render(s, s.time);
    // 떠 온 뒤에 되돌린다 (되돌리기가 캔버스 크기를 다시 정해 그림을 지운다)
    return gradeCard(canvas, w, h, look.time);
  } finally {
    renderer.setPreview(null);
  }
}
