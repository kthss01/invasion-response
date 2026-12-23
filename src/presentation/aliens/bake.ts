// 외형 한 가지(종류 + 정예·무리장·둥지·단계)를 아트 픽셀로 굽는 계산. DOM 을 쓰지 않는다.
import type { Pose, Trim } from './body';
import { LOOKS, type Look } from './catalog';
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
  return `${look}${t.stage ? `#${t.stage}` : ''}${t.leader ? '+leader' : ''}${t.elite ? '+elite' : ''}${t.nest ? '+nest' : ''}${t.frozen ? '+frozen' : ''}`;
}

export function variant(look: LookId, trim: Trim = {}): AlienVariant {
  return { key: variantKey(look, trim), look, trim };
}

/** 확인용: 한 외형의 단계와 대표 변형 */
export function variantsOf(look: LookId): AlienVariant[] {
  const n = LOOKS[look].stages ?? 1;
  const list = Array.from({ length: n }, (_, stage) => variant(look, stage ? { stage } : {}));
  if ((LOOKS[look] as Look).leader) list.push(variant(look, { leader: true }), variant(look, { frozen: true }));
  if (LOOKS[look].radius <= 18) list.push(variant(look, { elite: true }));
  return list;
}

/** 굳은 색: 빛나는 곳(띠·눈·불꽃)은 꺼진 회색으로, 몸은 명암만 남긴 회색으로. 외곽선과 그림자는 그대로 둔다 */
export function drained(px: Pixels): Pixels {
  for (let i = 0; i < px.length; i += 4) {
    const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
    if (px[i + 3] < 255 || r + g + b < 40) continue;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 90) {
      px[i] = 60;
      px[i + 1] = 66;
      px[i + 2] = 74;
      continue;
    }
    const l = 28 + (r * 0.3 + g * 0.59 + b * 0.11) * 0.74;
    px[i] = l * 0.94;
    px[i + 1] = l;
    px[i + 2] = l * 1.07;
  }
  return px;
}

/** 외형 하나의 한 자세·한 방향 */
export function bakeCell(v: AlienVariant, pose: Pose, dir: number): Pixels {
  const l: Look = LOOKS[v.look];
  const g = new Rig();
  const k = v.trim.leader ? (l.leader ?? 1) : 1;
  if (k === 1) l.draw(g, pose, v.trim);
  else g.at([0, 0, 0], { scale: k }, () => l.draw(g, pose, v.trim));
  const px = rasterize(g, (dir / DIRS) * Math.PI * 2, {
    cell: l.cell,
    ground: l.ground,
    shadow: l.aloft && v.trim.stage === l.aloft ? undefined : [l.shadow[0] * k, l.shadow[1] * k],
    outline: OUTLINE,
    outlinePx: 1,
    rim: v.trim.elite ? ELITE_RIM : l.rim && v.trim.stage === l.rim.stage ? l.rim.color : undefined,
  });
  return v.trim.frozen ? drained(px) : px;
}
