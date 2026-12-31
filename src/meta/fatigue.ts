// 대원 피로도 규칙 (16 문서 3절): 출격하면 쌓이고, 출격하지 않은 날이 지나면 풀린다. 무작위를 쓰지 않는다.
import { FATIGUE, FATIGUE_STAGES, fatigueStage } from '../content/fatigue';
import type { DeployedSoldier, SoldierRecord } from '../squad/contract';
import type { CampaignState } from './types';

/** 피로 값을 넣는다. 0이면 필드를 지워 강화·피로가 없는 기록과 모양이 같게 한다 */
function setFatigue(s: SoldierRecord, value: number): void {
  const v = Math.min(FATIGUE.max, Math.max(0, Math.round(value)));
  if (v > 0) s.fatigue = v;
  else delete s.fatigue;
}

/**
 * 출격 데이터에 피로 불이익을 반영한다. 정상 단계면 아무것도 바꾸지 않는다.
 * 체력 칸 규칙(cells)에서는 최대 체력을 줄이지 않는다. 10%가 줄면 체력 130 언저리의 대원만 칸 하나(넷 중 하나)를 잃고
 * 나머지는 그대로라, 같은 탈진이 대원마다 다르게 걸리기 때문이다 (결정 91).
 */
export function applyFatigue(d: DeployedSoldier, fatigue: number | undefined, cells = false): void {
  const stage = fatigueStage(fatigue);
  if (stage.id === 'fresh') return;
  d.aim = Math.max(0, d.aim + stage.aim);
  d.mobility = Math.round(d.mobility * stage.mobilityMul);
  if (!cells) d.maxHp = Math.max(1, Math.round(d.maxHp * stage.maxHpMul));
  d.tired = true;
}

/** 출격에서 돌아온 대원에게 피로를 쌓는다 (복사본에만) */
export function addSortieFatigue(s: SoldierRecord, downedCount: number, mul = 1): void {
  setFatigue(s, (s.fatigue ?? 0) + (FATIGUE.perSortie + (downedCount > 0 ? FATIGUE.downed : 0)) * mul);
}

/** 하루 회복 (복사본에만). 출격 중인 대원은 쉬지 못한다 */
export function advanceFatigueDay(c: CampaignState): void {
  for (const s of c.roster) {
    if (s.fatigue === undefined || c.activeMission?.squadIds.includes(s.id)) continue;
    setFatigue(s, s.fatigue - FATIGUE.recoverPerDay);
  }
}

/** 쉬면 며칠 뒤 회복되는가: normal 은 불이익이 없어지는 날, clear 는 피로가 모두 풀리는 날 (0 = 이미 그렇다) */
export interface RestForecast {
  normal: number;
  clear: number;
}

export function restForecast(fatigue: number | undefined): RestForecast {
  const f = fatigue ?? 0;
  const days = (to: number): number => Math.max(0, Math.ceil((f - to) / FATIGUE.recoverPerDay));
  // 단계는 from 부터이므로 그 아래로 내려가야 정상이다
  return { normal: days(FATIGUE_STAGES[1].from - 1), clear: days(0) };
}
