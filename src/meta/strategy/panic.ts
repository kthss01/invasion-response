// 공포 사건 (04 3.3 표). 사건마다 지역·같은 권역 나머지의 공포 변화와 방치 표시를 정한다. 결정적이다.
import { DEFECTION, PANIC } from '../../content/strategy';
import type { CampaignState } from '../types';
import { areaOf, regionState, regionsInArea, regionsLeft, syncThreat } from './state';
import type { StrategyEvent, StrategyState } from './types';

export type PanicEvent =
  /**
   * answeredArea: 같은 권역의 다른 납치에 대응했다.
   * uncounted: 월말 등급의 부정 사건·월간 사건 수에 세지 않는다. 납치는 묶음 단위로 센다(결정 51 후속, level-design·campaign-flow 동의):
   * 묶음에서 하나라도 대응하면 0건, 셋 다 놓치면 1건. 지역 공포는 그대로 오른다.
   */
  | { kind: 'abductionIgnored'; regionId: string; answeredArea?: boolean; uncounted?: boolean }
  | { kind: 'abductionSuccess'; regionId: string }
  | { kind: 'abductionFailed'; regionId: string }
  /** 테러 미대응·실패: 지역은 즉시 이탈, 같은 권역 +2 */
  | { kind: 'terrorLost'; regionId: string }
  | { kind: 'terrorSuccess'; regionId: string }
  | { kind: 'ufoMissed'; regionId: string }
  | { kind: 'ufoEscaped'; regionId: string }
  | { kind: 'ufoShotDown'; regionId: string }
  | { kind: 'satelliteLost'; regionId: string }
  | { kind: 'satelliteLaunched'; regionId: string }
  | { kind: 'alienBaseCleared' }
  | { kind: 'councilIgnored'; regionId: string }
  | { kind: 'councilFailed'; regionId: string }
  | { kind: 'councilSuccess'; regionId: string }
  /** 착륙지 미대응·실패 = 탐지된 비행체 미요격과 같다 (+2·방치·부정 사건) */
  | { kind: 'landedLost'; regionId: string }
  /** 착륙지 강습 성공 = 격추와 같다 (−1·방치 해제) */
  | { kind: 'landedCleared'; regionId: string }
  | { kind: 'requestFulfilled'; regionId: string }
  /** 상황 사건의 선택 (결정 74): 데이터가 정한 만큼 그 지역만 */
  | { kind: 'incident'; regionId: string; delta: number }
  /** 구조한 시민이 집으로 돌아갔다 (결정 50) */
  | { kind: 'civilianReturned'; regionId: string }
  /** 구조 요청에서 시민을 거의 다 잃었다 (결정 116) */
  | { kind: 'civiliansLost'; regionId: string };

interface PanicEffect {
  deltas: Record<string, number>;
  neglect?: 'set' | 'clear';
  leave?: boolean;
  /** 평가 등급의 부정 사건인가 */
  negative?: boolean;
}

function regional(s: StrategyState, regionId: string, own: number, rest: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (own !== 0) out[regionId] = own;
  const area = areaOf(regionId);
  if (area && rest !== 0) {
    for (const r of regionsInArea(s, area)) if (r.id !== regionId && !r.left) out[r.id] = rest;
  }
  return out;
}

function effectOf(s: StrategyState, e: PanicEvent): PanicEffect {
  switch (e.kind) {
    case 'abductionIgnored':
      return {
        deltas: regional(s, e.regionId, e.answeredArea ? PANIC.abductionIgnoredAnswered : PANIC.abductionIgnored, PANIC.abductionIgnoredArea),
        neglect: 'set',
        negative: true,
      };
    case 'abductionSuccess':
      return { deltas: regional(s, e.regionId, PANIC.abductionSuccess, 0) };
    case 'abductionFailed':
      return { deltas: regional(s, e.regionId, PANIC.abductionFailed, 0), neglect: 'set' };
    case 'terrorLost':
      return { deltas: regional(s, e.regionId, 0, PANIC.terrorArea), leave: true, negative: true };
    case 'terrorSuccess':
      return { deltas: regional(s, e.regionId, PANIC.terrorSuccess, PANIC.terrorSuccessArea), neglect: 'clear' };
    case 'ufoMissed':
      return { deltas: regional(s, e.regionId, PANIC.ufoMissed, 0), neglect: 'set', negative: true };
    case 'ufoEscaped':
      return { deltas: regional(s, e.regionId, PANIC.ufoEscaped, 0) };
    case 'ufoShotDown':
      return { deltas: regional(s, e.regionId, PANIC.ufoShotDown, 0), neglect: 'clear' };
    case 'satelliteLost':
      return { deltas: regional(s, e.regionId, PANIC.satelliteLost, PANIC.satelliteLostArea), neglect: 'set', negative: true };
    case 'satelliteLaunched':
      return { deltas: regional(s, e.regionId, PANIC.satelliteLaunched, 0), neglect: 'clear' };
    case 'councilIgnored':
      return { deltas: regional(s, e.regionId, PANIC.councilIgnored, 0) };
    case 'councilFailed':
      return { deltas: regional(s, e.regionId, PANIC.councilFailed, 0) };
    case 'councilSuccess':
      return { deltas: regional(s, e.regionId, PANIC.councilSuccess, 0) };
    case 'landedLost':
      return { deltas: regional(s, e.regionId, PANIC.ufoMissed, 0), neglect: 'set', negative: true };
    case 'landedCleared':
      return { deltas: regional(s, e.regionId, PANIC.ufoShotDown, 0), neglect: 'clear' };
    case 'requestFulfilled':
      return { deltas: regional(s, e.regionId, PANIC.requestFulfilled, 0) };
    case 'incident':
      return { deltas: regional(s, e.regionId, e.delta, 0) };
    case 'civilianReturned':
      return { deltas: regional(s, e.regionId, PANIC.civilianReturned, 0) };
    case 'civiliansLost':
      return { deltas: regional(s, e.regionId, PANIC.civiliansLost, 0) };
    case 'alienBaseCleared': {
      const deltas: Record<string, number> = {};
      for (const r of s.regions) if (!r.left) deltas[r.id] = PANIC.alienBaseCleared;
      return { deltas };
    }
  }
}

/** 사건의 공포 변화 미리보기 (지휘소 작전 핀 panicIfIgnored). 상태를 바꾸지 않는다 */
export function previewPanic(s: StrategyState, e: PanicEvent): Record<string, number> {
  return { ...effectOf(s, e).deltas };
}

export function clampPanic(n: number): number {
  return Math.max(0, Math.min(PANIC.max, Math.round(n)));
}

/** 지역 이탈 (위성은 회수되고 관제 용량을 돌려받는다). 패배 판정 사건을 events 에 더한다 */
export function leaveRegion(c: CampaignState, regionId: string, cause: 'terror' | 'panic', events: StrategyEvent[]): boolean {
  const s = c.strategy;
  const r = regionState(s, regionId);
  if (!r || r.left) return false;
  r.left = true;
  r.satellite = 'none';
  delete r.onlineDay;
  r.neglected = false;
  s.negatives += 1;
  events.push({ kind: 'regionLeft', regionId, cause });
  if (!s.lost && regionsLeft(s) >= DEFECTION.loseAt) {
    s.lost = true;
    events.push({ kind: 'campaignLost' });
  }
  return true;
}

/**
 * 공포 사건을 반영한다 (복사본에만). 이탈 지역은 공포가 바뀌지 않는다. 바뀐 값(지역 → 실제 변화)을 돌려준다.
 * 생긴 이탈·패배 사건은 events 에 더하고, 끝에 c.threat(호환 값)를 다시 계산한다.
 */
export function applyPanic(c: CampaignState, e: PanicEvent, events: StrategyEvent[] = []): Record<string, number> {
  const s = c.strategy;
  const eff = effectOf(s, e);
  const counted = !('uncounted' in e && e.uncounted);
  if (counted) s.monthEvents[e.kind] = (s.monthEvents[e.kind] ?? 0) + 1;
  const changed: Record<string, number> = {};
  for (const [id, d] of Object.entries(eff.deltas)) {
    const r = regionState(s, id);
    if (!r || r.left) continue;
    const before = r.panic;
    r.panic = clampPanic(r.panic + d);
    if (r.panic !== before) changed[id] = r.panic - before;
  }
  if ('regionId' in e) {
    const r = regionState(s, e.regionId);
    if (r && !r.left) {
      if (eff.neglect === 'set') r.neglected = true;
      else if (eff.neglect === 'clear') r.neglected = false;
    }
    if (eff.negative && counted) s.negatives += 1;
    if (eff.leave) leaveRegion(c, e.regionId, 'terror', events);
  }
  syncThreat(c);
  return changed;
}
