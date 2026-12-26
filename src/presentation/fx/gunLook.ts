// 총마다의 쏘는 모습 (19 문서 3절, 결정 111). 계열(소총·산탄총·저격·기관총)이 모양과 단계 색을 정하고,
// 이 표가 그 위에서 총마다의 크기·길이·굵기·반동·탄피를 정한다. 표시 전용이며 판정과 무관하다.
// 읽는 곳: fx/weaponFx.ts (총구 불꽃·궤적·파면·줄기·탄피·명중), squadView.ts (반동 자세).
import type { GunId } from '../../squad/contract';

/** 재래식 총구 불꽃의 모양. plain = 계열 기본 */
export type MuzzleShape = 'plain' | 'heavy' | 'tiny' | 'cross';

export interface GunLook {
  shape: MuzzleShape;
  /** 불꽃 크기 배율 (재래식은 길이·폭, 레이저·펄스는 광점·고리 크기) */
  flash: number;
  /** 궤적 길이 배율 (TRAIL_LEN 에 곱한다) */
  trail: number;
  /** 궤적 굵기 묶음: 0 가늘게, 1 보통, 2 굵게(흰 심) */
  width: 0 | 1 | 2;
  /** 반동: 총을 뒤로 당기는 양 (픽셀 칸) 과 총구 들림 (rad) */
  back: number;
  tilt: number;
  /** 연사 중 총이 앞뒤로 떨린다 (한 칸) */
  rattle: boolean;
  /** 탄피: 크기 (픽셀 칸), 한 발에 나오는 수 (소수는 확률), 튀는 세기 배율 */
  casing: number;
  casings: number;
  toss: number;
  /** 산탄 파면: 뻗는 거리·굵기 배율과 짙기 배율 */
  cone: number;
  coneAlpha: number;
  /** 저격 줄기: 굵기 배율, 남는 시간 배율, 탄 뒤로만 남기는 길이 (wu, 0 이면 총구부터 잇는다) */
  beam: number;
  beamFade: number;
  beamTail: number;
  /** 총구 연기 반지름 (wu, 0 이면 없음) */
  smoke: number;
  /** 명중 불꽃 크기 배율 */
  hit: number;
}

const BASE: GunLook = { shape: 'plain', flash: 1, trail: 1, width: 1, back: 1, tilt: 0, rattle: false, casing: 1, casings: 1, toss: 1, cone: 1, coneAlpha: 1, beam: 1, beamFade: 1, beamTail: 0, smoke: 0, hit: 1 };

export const GUN_LOOK: Readonly<Record<GunId, GunLook>> = {
  // 기준: 지금 모습 그대로
  assaultRifle: BASE,
  // 무거운 한 발: 큰 불꽃, 길고 굵은 궤적, 큰 반동, 큰 탄피
  battleRifle: { ...BASE, shape: 'heavy', flash: 1.7, trail: 2.8, width: 2, back: 3, tilt: 0.12, casing: 2, toss: 1.25, smoke: 7, hit: 1.7 },
  // 가볍고 빠르다: 점 같은 불꽃, 가늘고 짧은 궤적, 반동 없음
  carbine: { ...BASE, shape: 'tiny', flash: 0.55, trail: 0.55, width: 0, back: 0, casings: 0.7, toss: 0.7, hit: 0.7 },
  // 무거운 한 방이 민다: 큰 부채꼴과 짙은 파면
  pumpShotgun: { ...BASE, flash: 1.3, trail: 1.5, back: 3, tilt: 0.2, casing: 2, toss: 1.2, cone: 1.45, coneAlpha: 1.25, smoke: 12, hit: 1.2 },
  // 쉬지 않고 뿌린다: 작은 부채꼴, 옅고 작은 파면, 탄피가 줄줄이
  autoShotgun: { ...BASE, flash: 0.6, trail: 0.85, width: 0, back: 1, tilt: 0.05, rattle: true, casing: 1.5, toss: 0.85, cone: 0.6, coneAlpha: 0.5, smoke: 0, hit: 0.75 },
  // 긴 빛줄기 한 발
  sniperRifle: { ...BASE, back: 4, tilt: 0.14, casing: 2, toss: 1.2, smoke: 9 },
  // 빠른 반자동: 가늘고 빨리 사라지는 줄기가 탄 뒤로만 남는다
  dmr: { ...BASE, flash: 0.5, back: 2, tilt: 0.05, casing: 1.5, beam: 0.45, beamFade: 0.4, beamTail: 130, smoke: 0, hit: 0.5 },
  // 걸으며 쏜다: 가벼운 불꽃, 짧은 예광
  lmg: { ...BASE, flash: 0.7, trail: 0.9, width: 0, back: 1, rattle: true, casings: 1, hit: 0.9 },
  // 거치해 쏟아붓는다: 십자 불꽃, 굵고 긴 궤적, 탄피와 탄띠 고리
  hmg: { ...BASE, shape: 'cross', flash: 1.4, trail: 2, width: 2, back: 2, rattle: true, casing: 1.5, casings: 2, toss: 1.1, hit: 1.25 },
  // 기갑병의 회전식 기관포는 mech 쪽에서 따로 그린다. 탄은 계열 기본 모습
  rotaryCannon: BASE,
};

export function gunLook(gun: GunId | null | undefined): GunLook | null {
  return gun ? (GUN_LOOK[gun] ?? null) : null;
}
