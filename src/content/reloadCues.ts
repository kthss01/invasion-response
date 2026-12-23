// 장전 동작의 시간표 (결정 73): 소리(audio/sounds.ts)와 그림(presentation/soldier/reloadMotion.ts)이 같은 값을 쓴다.
// 한쪽만 고치면 탄창이 끼워지는 순간과 딸깍 소리가 어긋나므로 시점은 여기서만 바꾼다. 단위는 초, 수치는 [잠정].
// 실제 장전 시간이 dur 와 다르면 소리는 재생 배율로, 그림은 진행 비율로 함께 늘고 준다.
import type { WeaponTier } from '../squad/contract';

export type ReloadCueId = 'mag' | 'sniper' | 'belt' | 'cell';

export interface ReloadCue {
  /** 기준 길이 */
  dur: number;
  /** 멈치를 누름 (기관총은 덮개 열기) */
  release: number;
  /** 탄창·탄통·전지가 빠짐 */
  out: number;
  /** 새 탄창이 끼워짐 (기관총은 덮개 닫힘) */
  in: number;
  /** 노리쇠·볼트를 당기기 시작 / 앞으로 보내 쏠 준비 끝 (전지는 충전 시작 / 끝) */
  rack: number;
  ready: number;
}

export const RELOAD_CUES: Readonly<Record<ReloadCueId, ReloadCue>> = {
  mag: { dur: 1.6, release: 0.15, out: 0.22, in: 0.95, rack: 1.32, ready: 1.42 },
  sniper: { dur: 2.2, release: 0.1, out: 0.2, in: 1.2, rack: 1.7, ready: 1.98 },
  belt: { dur: 3.5, release: 0.2, out: 0.55, in: 2.3, rack: 2.95, ready: 3.12 },
  cell: { dur: 1.6, release: 0.08, out: 0.15, in: 0.9, rack: 1.0, ready: 1.45 },
};

/** 기관총 탄띠를 거는 구간 (초, belt 기준) */
export const BELT_FEED = { from: 0.9, to: 1.7 };

/** 한 발씩 넣는 총: 한 발의 진행 중 탄이 밀려 들어가는 시점 (소리는 다 들어간 순간 = 1) */
export const SHELL_PUSH = 0.7;

/** 펌프 당김 → 밀기에 걸리는 시간 (초, reload_pump 소리와 같다) */
export const PUMP_TIME = 0.3;

/** 총 계열(표시 이름 또는 시뮬레이션 이름)과 단계로 시간표를 고른다. 한 발씩 넣는 총은 시간표를 쓰지 않는다 */
export function reloadCueOf(weapon: string | undefined, tier: WeaponTier | string | undefined): ReloadCueId {
  if (tier === 'laser' || tier === 'pulse') return 'cell';
  if (weapon === 'mg') return 'belt';
  if (weapon === 'sniper' || weapon === 'sniperRifle') return 'sniper';
  return 'mag';
}

/** 한 발씩 넣는 총의 한 발 기준 길이 (초, balance 의 펌프 산탄총 reloadTime 과 같다) */
export const SHELL_TIME = 0.4;

/**
 * 장전 단계. 그림이 바뀌는 순간과 같고, 소리는 이 순간에 맞춘다 (분대 설계 12.12).
 * - 탄창·탄띠·전지: release → out → (feed) → in → rack → ready
 * - 한 발씩: 발마다 push → shell, 끝까지 채우면 pump
 * - stop: 쓰러짐·업기·소형 장비 사용·사격 재개로 멈춤. 이어지던 소리를 끊는다
 */
export type ReloadStep = 'release' | 'out' | 'feed' | 'in' | 'rack' | 'ready' | 'push' | 'shell' | 'pump' | 'stop';

/** 탄창을 통째로 가는 총의 단계와 시점 (기준 길이 안의 초, 앞선 것부터) */
export function reloadStepsOf(id: ReloadCueId): readonly { step: ReloadStep; at: number }[] {
  const c = RELOAD_CUES[id];
  return [
    { step: 'release', at: c.release },
    { step: 'out', at: c.out },
    ...(id === 'belt' ? [{ step: 'feed' as const, at: BELT_FEED.from }] : []),
    { step: 'in', at: c.in },
    { step: 'rack', at: c.rack },
    { step: 'ready', at: c.ready },
  ];
}
