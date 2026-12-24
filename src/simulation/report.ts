// 런 → 기지 결과 보고 (MissionReport, 공통 계약 src/squad/contract.ts). 작전이 끝난 상태에서 만든다.
// 설계: docs/design/02-squad-system.md 6절(생존·부상·전사), 4.2(전리품), 8절(성공·철수·실패).
import type { MissionReport, RunLoot, SoldierRunOutcome, SoldierRunResult } from '../squad/contract';
import { findEnemyResearch } from '../content/research';
import { cellsOn, cellWoundMissions } from './healthCells';
import { recoveredLoot } from './loot';
import { evacRescue } from './objectives';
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

/** 성공하지 못한 까닭. 스스로 철수했으면 비운다 */
function failureOf(state: RunState): Pick<MissionReport, 'failure'> {
  const o = state.outcome;
  if (!o || o.result === 'victory') return {};
  if (o.reason === 'timeout') return { failure: 'timeout' };
  if (o.reason !== 'death') return {};
  return { failure: state.dropship?.phase === 'gone' ? 'missed_ship' : 'wiped' };
}

/** 대원 결과: 전사(kia), 작전 중 한 번이라도 쓰러졌다 돌아오면 부상(wounded), 그 밖은 ok */
function soldierOutcome(state: RunState, i: number): SoldierRunOutcome {
  const s = state.squad[i];
  if (s.state === 'dead') return 'kia';
  if (cellsOn(state)) return cellWoundMissions(state, s) > 0 ? 'wounded' : 'ok';
  return s.downedCount > 0 ? 'wounded' : 'ok';
}

/**
 * MissionReport 생성. 작전이 끝난(state.outcome 이 있는) 상태에서만 부른다.
 * 경험치·진급·부상 기간·보상 자원 계산은 메타(작업 B applyMissionReport)가 한다. 이 보고는 런에서 일어난 사실만 담는다.
 * 전리품: 기본 3종은 materialsGained, 연구 재료(fragment, rare, specimen:*, weapon:*)는 loot.items, 포로는 loot.captives.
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
    ...(cellsOn(state) && s.state !== 'dead' ? { woundMissions: cellWoundMissions(state, s) } : {}),
    ...(s.psi ? { psiUses: s.psi.uses } : {}),
    ...(s.mech && (s.mech.lost || s.state === 'dead') ? { suitLost: true as const } : {}),
  }));
  // 회수 규칙: 성공 = 확보분 + 현장 전부, 철수 = 확보분만, 전멸 = 없음 (분대 설계 4.2)
  const { materials, items } = recoveredLoot(state, outcome);
  // 포로: 포획 작전에 성공하면 확보한 지휘 개체를 데려온다 (철수·전멸이면 없음).
  // 무장한 적을 생포하면 노획 무기 weapon:<id> 도 함께 온다(03 3.3, 메타는 자동으로 더하지 않음).
  const captives: string[] = [];
  if (outcome === 'success' && state.objective.kind === 'capture' && state.objective.captured) captives.push('warden');
  for (const id of captives) if (findEnemyResearch(id)?.armed) items[`weapon:${id}`] = (items[`weapon:${id}`] ?? 0) + 1;
  const loot: RunLoot = {
    killsByEnemy: { ...state.killLog.killsByEnemy },
    explosiveKillsByEnemy: { ...state.killLog.explosiveKillsByEnemy },
    captives,
    items,
  };
  const evac = evacRescue(state);
  return {
    missionId: state.launch.mission.id,
    outcome,
    soldiers,
    materialsGained: materials,
    timeSec: Math.round(state.time * 100) / 100,
    ...(state.shift?.levels ? { squadLevel: state.shift.level } : {}),
    ...failureOf(state),
    loot,
    // 일반 구조 작전: 이륙한 수송기에 실제로 탄 생존자만 센다. 전멸하면 수송기가 돌아오지 못한 것으로 본다
    ...(evac
      ? {
          rescue: {
            total: evac.civilians.length,
            boarded: outcome === 'failed' ? [] : evac.boarded.slice(),
            lost: evac.civilians.filter((c) => c.state === 'dead').length,
          },
        }
      : {}),
  };
}
