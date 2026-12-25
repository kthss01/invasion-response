// 장면 열쇠 → 그림. 이 폴더는 사건 카드가 처음 뜰 때 내려받는다 (eventArt.ts).
import { deadFrequency, dismantle, invitedScholar, letters, nightCalculation, oldMechanics, reporter } from './indoors';
import { ART_H, ART_W, canvasOf, type Ctx, type EventScene } from './kit';
import { blackout, driftingShip, fever, fieldDebris, refugees, scrapDealer, skyWorship } from './outdoors';
import { story1, story2, story3, story4, story5, story6 } from './story';

export { ART_H, ART_W, type EventScene } from './kit';

/** 상황 사건은 src/content/incidents.ts 의 id, 이야기 브리핑은 `story-<장 번호>` */
export const SCENES: Readonly<Record<string, EventScene>> = {
  refugees,
  'night-calculation': nightCalculation,
  'scrap-dealer': scrapDealer,
  reporter,
  'invited-scholar': invitedScholar,
  'sky-worship': skyWorship,
  'field-debris': fieldDebris,
  dismantle,
  'drifting-ship': driftingShip,
  fever,
  'old-mechanics': oldMechanics,
  letters,
  'dead-frequency': deadFrequency,
  blackout,
  'story-1': story1,
  'story-2': story2,
  'story-3': story3,
  'story-4': story4,
  'story-5': story5,
  'story-6': story6,
};

/** 움직이지 않는 바탕을 한 번 굽는다 */
export function bakeScene(scene: EventScene): HTMLCanvasElement {
  const { canvas, g } = canvasOf(ART_W, ART_H);
  scene.paint({ g, w: ART_W, h: ART_H, m: 0 });
  return canvas;
}

/** 구운 바탕 위에 프레임 f 의 움직이는 부분을 덧그린다 */
export function drawFrame(g: Ctx, base: CanvasImageSource, scene: EventScene, f: number): void {
  g.drawImage(base, 0, 0);
  scene.live?.(g, f % (scene.frames ?? 1));
}
