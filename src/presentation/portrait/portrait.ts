// 초상화 DOM 캔버스 (병영·출격 준비·결과 화면·작전 HUD·아이템 칸이 함께 쓴다).
// 그림은 portraitArt.ts 의 순수 함수가 만들고, 여기서는 32px 원본을 조합 키로 한 번만 구워 두고 2배로 복사한다.
// 외부 이미지에 기대지 않으므로 스프라이트 로딩과 무관하게 첫 프레임부터 같은 얼굴이 나온다.
import type { ClassId, RankIndex, WeaponTier } from '../../squad/contract';
import { PORTRAIT_PX, renderPortrait, type PortraitCondition, type PortraitSpec } from './portraitArt';
import { soldierLook } from './soldierLook';

export type { PortraitCondition } from './portraitArt';

/** 누구의 초상인지 (없으면 병과 대표 얼굴) */
export interface PortraitSubject {
  /** 대원 id: 얼굴 생김새의 시드 */
  id: string;
  rank?: RankIndex;
  condition?: PortraitCondition;
  tired?: boolean;
  /** 의무병 강화를 받는 중 (분대 설계 12.10) */
  buffed?: boolean;
}

/** 캔버스 한 변 (실제 픽셀). CSS 가 표시 크기를 정한다 */
export const PORTRAIT_CANVAS = PORTRAIT_PX * 2;

const CACHE_LIMIT = 256;
const cache = new Map<string, HTMLCanvasElement>();

export function portraitSpec(classId: ClassId, tier: WeaponTier, who?: PortraitSubject): PortraitSpec {
  return {
    look: soldierLook(who?.id ?? `class:${classId}`),
    classId,
    tier,
    rank: who?.rank ?? 0,
    condition: who?.condition ?? 'fit',
    tired: who?.tired ?? false,
    buffed: who?.buffed ?? false,
  };
}

/** 같은 그림인지 비교하는 키 (HUD 가 바뀐 경우에만 다시 그리도록) */
export function portraitKey(classId: ClassId, tier: WeaponTier, who?: PortraitSubject): string {
  const s = portraitSpec(classId, tier, who);
  return `${who?.id ?? ''}|${s.look.seed}|${classId}|${tier}|${s.rank}|${s.condition}|${s.tired ? 1 : 0}|${s.buffed ? 1 : 0}`;
}

function baked(classId: ClassId, tier: WeaponTier, who?: PortraitSubject): HTMLCanvasElement {
  const key = portraitKey(classId, tier, who);
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = PORTRAIT_PX;
  c.height = PORTRAIT_PX;
  const ctx = c.getContext('2d');
  if (ctx) ctx.putImageData(new ImageData(renderPortrait(portraitSpec(classId, tier, who)), PORTRAIT_PX, PORTRAIT_PX), 0, 0);
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(key, c);
  return c;
}

/** 새 초상 캔버스 (DOM 에 붙일 때마다 새로 만든다. 원본 그림은 캐시) */
export function portraitCanvas(classId: ClassId, tier: WeaponTier, who?: PortraitSubject): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PORTRAIT_CANVAS;
  canvas.height = PORTRAIT_CANVAS;
  canvas.className = 'portrait';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.portrait = portraitKey(classId, tier, who);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(baked(classId, tier, who), 0, 0, PORTRAIT_CANVAS, PORTRAIT_CANVAS);
  }
  return canvas;
}

/** 체력 비율·생사 → 초상 상태 */
export function conditionOf(life: 'active' | 'downed' | 'carried' | 'dead' | 'extracted', hp: number, maxHp: number): PortraitCondition {
  if (life === 'dead') return 'dead';
  if (life === 'downed' || life === 'carried') return 'down';
  const r = maxHp > 0 ? hp / maxHp : 1;
  if (r <= 0.25) return 'critical';
  if (r <= 0.5) return 'hurt';
  return 'fit';
}
