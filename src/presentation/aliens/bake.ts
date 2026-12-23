// 외형 한 가지(종류 + 정예·무리장·둥지·단계)를 아트 픽셀로 굽는 계산. DOM 을 쓰지 않는다.
import type { Pose, Trim } from './body';
import { LOOKS } from './catalog';
import { Rig, rasterize, type Pixels } from './raster';

export type LookId = keyof typeof LOOKS;

/** 미리 구울 방향 수. 0 = 화면 오른쪽, 시계 방향 */
export const DIRS = 8;
const OUTLINE = '#07070c';
/** 정예 테두리: 기존 정예 표시와 같은 금색 한 겹 */
const ELITE_RIM = '#ffd166';

export interface AlienVariant {
  key: string;
  look: LookId;
  trim: Trim;
}

export function variantKey(look: LookId, t: Trim): string {
  return `${look}${t.stage ? `#${t.stage}` : ''}${t.leader ? '+leader' : ''}${t.elite ? '+elite' : ''}${t.nest ? '+nest' : ''}`;
}

export function variant(look: LookId, trim: Trim = {}): AlienVariant {
  return { key: variantKey(look, trim), look, trim };
}

/** 확인용: 한 외형의 단계와 대표 변형 */
export function variantsOf(look: LookId): AlienVariant[] {
  const n = LOOKS[look].stages ?? 1;
  const list = Array.from({ length: n }, (_, stage) => variant(look, stage ? { stage } : {}));
  if (look === 'chaser') list.push(variant(look, { leader: true }));
  if (LOOKS[look].radius <= 18) list.push(variant(look, { elite: true }));
  return list;
}

/** 외형 하나의 한 자세·한 방향 */
export function bakeCell(v: AlienVariant, pose: Pose, dir: number): Pixels {
  const l = LOOKS[v.look];
  const g = new Rig();
  l.draw(g, pose, v.trim);
  return rasterize(g, (dir / DIRS) * Math.PI * 2, {
    cell: l.cell,
    ground: l.ground,
    shadow: l.shadow,
    outline: OUTLINE,
    outlinePx: 1,
    rim: v.trim.elite ? ELITE_RIM : undefined,
  });
}
