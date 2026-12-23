// 초상화 DOM 캔버스 (병영·출격 준비·결과 화면·작전 HUD·아이템 칸이 함께 쓴다).
// 그림은 portraitArt.ts 의 순수 함수가 만들고, 여기서는 32px 원본을 조합 키로 한 번만 구워 두고 2배로 복사한다.
// 외부 이미지에 기대지 않으므로 스프라이트 로딩과 무관하게 첫 프레임부터 같은 얼굴이 나온다.
import type { ClassId, RankIndex, WeaponTier } from '../../squad/contract';
import { PORTRAIT_PX, renderPortrait, type PortraitCondition, type PortraitSpec } from './portraitArt';
import { marksKey, type EnhancedMarks } from '../enhanced/marks';
import { soldierLook } from './soldierLook';
import type { ArmorTier } from '../soldier/armorLook';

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
  /** 장착 방어구 겉모습 단계 (결정 57: 필드 대원과 같은 색·모양). 없으면 기본 */
  armor?: ArmorTier;
  /** 강화 병사 표시: 기갑병 슈트 단계·감응·유전자 강화 */
  marks?: EnhancedMarks;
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
    armor: who?.armor ?? 0,
    marks: who?.marks,
  };
}

/** 같은 그림인지 비교하는 키 (HUD 가 바뀐 경우에만 다시 그리도록) */
export function portraitKey(classId: ClassId, tier: WeaponTier, who?: PortraitSubject): string {
  const s = portraitSpec(classId, tier, who);
  return `${who?.id ?? ''}|${s.look.seed}|${classId}|${tier}|${s.rank}|${s.condition}|${s.tired ? 1 : 0}|${s.buffed ? 1 : 0}|a${s.armor ?? 0}${marksKey(s.marks ?? {})}`;
}

function baked(key: string, spec: () => PortraitSpec): HTMLCanvasElement {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = PORTRAIT_PX;
  c.height = PORTRAIT_PX;
  const ctx = c.getContext('2d');
  if (ctx) ctx.putImageData(new ImageData(renderPortrait(spec()), PORTRAIT_PX, PORTRAIT_PX), 0, 0);
  if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  cache.set(key, c);
  return c;
}

function canvasOf(key: string, spec: () => PortraitSpec): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PORTRAIT_CANVAS;
  canvas.height = PORTRAIT_CANVAS;
  canvas.className = 'portrait';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.portrait = key;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(baked(key, spec), 0, 0, PORTRAIT_CANVAS, PORTRAIT_CANVAS);
  }
  return canvas;
}

/** 새 초상 캔버스 (DOM 에 붙일 때마다 새로 만든다. 원본 그림은 캐시) */
export function portraitCanvas(classId: ClassId, tier: WeaponTier, who?: PortraitSubject): HTMLCanvasElement {
  return canvasOf(portraitKey(classId, tier, who), () => portraitSpec(classId, tier, who));
}

// ---------- 파일럿 초상 (공중전, 결정 47·48). 대원과 같은 얼굴 조합 + 비행복·비행 헬멧·하늘 배경 ----------

/** 파일럿 초상 대상: PilotRecord 의 일부만 넘기면 된다 */
export interface PilotSubject {
  /** 파일럿 id: 얼굴 생김새의 시드 (대원 id 와 겹치지 않게 'pilot:' 접두어를 붙여 시드로 쓴다) */
  id: string;
  rank?: number;
  /** 대기 · 휴식(피로) · 부상 */
  status?: 'ready' | 'resting' | 'wounded';
  /** 공중전 중 기체 상태로 표정을 바꿀 때 (선택) */
  condition?: PortraitCondition;
}

export function pilotPortraitSpec(p: PilotSubject): PortraitSpec {
  const rank = Math.max(0, Math.min(7, Math.floor(p.rank ?? 0))) as RankIndex;
  return {
    look: soldierLook(`pilot:${p.id}`),
    classId: 'rookie',
    tier: 'conventional',
    rank,
    condition: p.condition ?? (p.status === 'wounded' ? 'wounded' : 'fit'),
    tired: p.status === 'resting',
    outfit: 'pilot',
  };
}

export function pilotPortraitKey(p: PilotSubject): string {
  const s = pilotPortraitSpec(p);
  return `pilot|${p.id}|${s.look.seed}|${s.rank}|${s.condition}|${s.tired ? 1 : 0}`;
}

/** 파일럿 초상 캔버스 (64px, CSS 로 표시 크기). 같은 id 는 언제나 같은 얼굴 */
export function pilotPortraitCanvas(p: PilotSubject): HTMLCanvasElement {
  return canvasOf(pilotPortraitKey(p), () => pilotPortraitSpec(p));
}

/** 체력 비율·생사 → 초상 상태 */
export function conditionOf(life: 'active' | 'downed' | 'carried' | 'dead' | 'extracted', hp: number, maxHp: number): PortraitCondition {
  if (life === 'dead') return 'dead';
  if (life === 'downed' || life === 'carried') return 'down';
  const r = maxHp > 0 ? hp / maxHp : 1;
  if (r < 0.3) return 'critical'; // HUD 체력 막대 위급(--c-risk)과 같은 기준
  if (r <= 0.5) return 'hurt';
  return 'fit';
}
