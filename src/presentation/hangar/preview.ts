// 격납고 그림 모음 (scripts/hangar-sheet.mjs 전용, 게임 코드에서는 부르지 않는다)
export { CRAFT_CAMERAS, renderCraftPicture, renderCraftShadow } from './craftView';
export { Plate } from '../art/paint';
import { renderHangar, renderHangarBackground, type HangarBayView } from './hangarArt';
import type { Plate as P } from '../art/paint';

const A = { hullType: 'interceptor', weapon: 'air-cannon', missile: 'air-missile', modules: ['mod-plating'] };
const B = { hullType: 'interceptor-adv', weapon: 'air-pulse', missile: 'air-missile-heavy', modules: ['mod-track', 'mod-thruster'] };
const BAYS: HangarBayView[] = [
  { state: 'ready', look: A },
  { state: 'repairing', look: { ...A, weapon: 'air-laser', damage: 2, slot: 1 } },
  { state: 'rearming', look: { ...B, missileReady: false } },
  { state: 'order', look: B, progress: 0.5 },
];

export function saveScenes(save: (name: string, p: P, k?: number) => void): void {
  let t = performance.now();
  const lap = (n: string) => (console.log(n, `${(performance.now() - t).toFixed(0)}ms`), (t = performance.now()));
  save('hangar-640', renderHangar(616, BAYS));
  lap('첫 장');
  save('hangar-960', renderHangar(900, [BAYS[0], { state: 'empty' }, { state: 'order', look: A, progress: 0.2 }, { state: 'empty' }]));
  lap('넓은 화면');
  save('hangar-doors', renderHangarBackground(616, [{ state: 'ready', door: 1 }, { state: 'ready', door: 0.5 }, { state: 'empty' }, { state: 'empty' }]));
  lap('문');
}
