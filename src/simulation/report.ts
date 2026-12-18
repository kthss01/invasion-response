// 런 → 기지 결과 보고 (MissionReport, 공통 계약 src/squad/contract.ts). 작전이 끝난 상태에서 만든다.
// 설계: docs/design/02-squad-system.md 6절(생존·부상·전사), 4.2(전리품), 8절(성공·철수·실패).
import type { MissionReport, RunLoot, SoldierRunOutcome, SoldierRunResult } from '../squad/contract';
import type { RunState } from './state';

/**
 * 작전 결과 → 보고 결과.
 * - success: 목표 달성 후 탈출 / aborted: 목표 전 철수, 또는 시간 초과(생존 대원은 강제 후송) / failed: 전멸
 */
export function reportOutcome(state: RunState): MissionReport['outcome'] {
  const o = state.outcome;
  if (!o) throw new Error('작전이 끝나지 않았다');
  if (o.result === 'victory') return 'success';
  return o.reason === 'death' ? 'failed' : 'aborted';
}

/** 대원 결과: 전사(kia), 작전 중 한 번이라도 쓰러졌다 돌아오면 부상(wounded), 그 밖은 ok */
function soldierOutcome(state: RunState, i: number): SoldierRunOutcome {
  const s = state.squad[i];
  if (s.state === 'dead') return 'kia';
  return s.downedCount > 0 ? 'wounded' : 'ok';
}

/**
 * MissionReport 생성. 작전이 끝난(state.outcome 이 있는) 상태에서만 부른다.
 * 경험치·진급·부상 기간·보상 자원 계산은 메타(작업 B applyMissionReport)가 한다. 이 보고는 런에서 일어난 사실만 담는다.
 * 전리품 드롭·줍기(설계 4.2)는 아직 없어 materialsGained·loot.items 는 비어 있다. 처치 기록과 포로만 채운다.
 */
export function buildMissionReport(state: RunState): MissionReport {
  const outcome = reportOutcome(state);
  const soldiers: SoldierRunResult[] = state.squad.map((s, i) => ({
    id: s.id,
    outcome: soldierOutcome(state, i),
    kills: s.kills,
    damageTaken: s.damageTaken,
    downedCount: s.downedCount,
    shotsFired: s.shotsFired,
    shotsHit: s.shotsHit,
  }));
  // 포로: 포획 작전에 성공하면 확보한 지휘 개체를 데려온다 (철수·전멸이면 없음)
  const captives: string[] = [];
  if (outcome === 'success' && state.objective.kind === 'capture' && state.objective.captured) captives.push('warden');
  const loot: RunLoot = {
    killsByEnemy: { ...state.killLog.killsByEnemy },
    explosiveKillsByEnemy: { ...state.killLog.explosiveKillsByEnemy },
    captives,
    items: {},
  };
  return {
    missionId: state.launch.mission.id,
    outcome,
    soldiers,
    materialsGained: {},
    timeSec: Math.round(state.time * 100) / 100,
    loot,
  };
}
