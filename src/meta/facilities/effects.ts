// 시설 효과 조회: 연구·제작·위성·분대 규칙이 읽어 가는 값을 한 곳에서 계산한다.
import { ADJACENCY_BONUS, FACILITIES, GRID_FLOORS, SATELLITE_CAPACITY, facilityDef, type FacilityId } from '../../content/facilities';
import type { ResearchStaffing } from '../../squad/contract';
import { adjacencyPairs, cellAt, liftBuilt, sameGroupNeighbors } from './layout';
import type { BaseLayout, FacilityEffects } from './types';

/** 발전 시설 한 칸의 출력 (인접 발전 시설마다 +2) */
export function generatorOutput(layout: BaseLayout, floor: number, col: number): number {
  const id = cellAt(layout, floor, col)?.facility;
  if (!id) return 0;
  const def = facilityDef(id);
  if (def.power <= 0) return 0;
  return def.power + ADJACENCY_BONUS.powerNeighbor * sameGroupNeighbors(layout, floor, col, 'power');
}

/** 발전 공급 합계 (완공분만) */
export function powerSupply(layout: BaseLayout): number {
  let sum = 0;
  for (const c of layout.cells) sum += generatorOutput(layout, c.floor, c.col);
  return sum;
}

/** 전력 소비: 완공 시설 + 건설 중·대기 중인 시설 (착공하면 전력을 예약한다) */
export function powerUsed(layout: BaseLayout): number {
  let sum = 0;
  for (const c of layout.cells) if (c.facility) sum += Math.max(0, -facilityDef(c.facility).power);
  for (const j of layout.jobs) if (j.kind === 'build' && j.facility) sum += Math.max(0, -facilityDef(j.facility).power);
  return sum;
}

export function facilityEffects(layout: BaseLayout): FacilityEffects {
  const counts: Partial<Record<FacilityId, number>> = {};
  let upkeep = 0;
  for (const c of layout.cells) {
    if (!c.facility) continue;
    counts[c.facility] = (counts[c.facility] ?? 0) + 1;
    upkeep += facilityDef(c.facility).upkeep;
  }
  const n = (id: FacilityId): number => counts[id] ?? 0;
  const labs = n('lab');
  const labAdjacency = adjacencyPairs(layout, 'lab');
  const workshops = n('workshop');
  const workshopAdjacency = adjacencyPairs(layout, 'workshop');
  const uplinkAdjacency = adjacencyPairs(layout, 'uplink');
  let satelliteCapacity = uplinkAdjacency * ADJACENCY_BONUS.uplinkPair;
  for (const f of FACILITIES) satelliteCapacity += (SATELLITE_CAPACITY[f.id] ?? 0) * n(f.id);
  const supply = powerSupply(layout);
  const used = powerUsed(layout);
  let deepest = 1;
  while (deepest < GRID_FLOORS && liftBuilt(layout, deepest)) deepest++;
  return {
    counts,
    labs,
    labAdjacency,
    researchMultiplier: round4(1 + ADJACENCY_BONUS.labEach * labs + ADJACENCY_BONUS.labPair * labAdjacency),
    workshops,
    workshopAdjacency,
    workshopRefundRate: round4(Math.min(ADJACENCY_BONUS.workshopCap, ADJACENCY_BONUS.workshopPair * workshopAdjacency)),
    engineersBonus: ADJACENCY_BONUS.workshopEngineers * workshops,
    satelliteCapacity,
    uplinkAdjacency,
    powerSupply: supply,
    powerUsed: used,
    powerFree: supply - used,
    upkeep,
    officerSchool: n('officer-school') > 0,
    foundry: n('foundry') > 0,
    containment: n('containment') > 0,
    signalDecoder: n('signal-decoder') > 0,
    gateChamber: n('gate-chamber') > 0,
    psiLab: n('psi-lab') > 0,
    deepestDiggable: deepest,
  };
}

/** 05 연구 속도 입력 (src/squad/contract.ts ResearchStaffing) */
export function researchStaffing(layout: BaseLayout, scientists: number): ResearchStaffing {
  const e = facilityEffects(layout);
  return { scientists, labs: e.labs, labAdjacency: e.labAdjacency };
}

/** 06 제작 입력 (06 10.3절 EngineeringStaffing 과 같은 모양). staffEngineers 는 공작동 보너스를 뺀 인원 */
export function engineeringStaffing(
  layout: BaseLayout,
  staffEngineers: number,
): { engineers: number; workshops: number; workshopAdjacency: number } {
  const e = facilityEffects(layout);
  return { engineers: staffEngineers + e.engineersBonus, workshops: e.workshops, workshopAdjacency: e.workshopAdjacency };
}

/** 공작동 인접 환급 (자금, 내림). 06 3.3절: 시설 건설비는 완공 순간 환급한다 */
export function workshopRefund(layout: BaseLayout, funds: number): number {
  return Math.floor(funds * facilityEffects(layout).workshopRefundRate);
}

function round4(v: number): number {
  return Math.round(v * 10000) / 10000;
}
