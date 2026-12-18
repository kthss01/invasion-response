// 전략층 지상 미션 생성: 납치 3곳 묶음, 테러 (04 3.6). 무작위는 캠페인 시드(nextRng)에서만 만든다.
// - 납치: 위성 없는(또는 이번 달 발사한) 이탈하지 않은 지역 중 서로 다른 권역의 3곳. 해당 지역이 1곳 이하이면 생기지 않는다.
// - 테러: 이탈하지 않은 지역 하나 (공포가 높을수록 잘 뽑힌다 [잠정]).
// - 미션 종류는 시뮬레이션이 지원하는 종류(SUPPORTED_MISSION_KINDS) 안에서 고른다(구조 → 대체 종류, 04 3.6).
// - 현장 이름은 기존 도시권 현장(content/missions.ts REGIONS)을 쓴다(04 3.2 안 A).
import { GENERAL_MISSIONS, OPERATION_NAME_PARTS, REGIONS as SITES } from '../../content/missions';
import { PANIC, STRATEGY_EVENTS, findStrategyRegion } from '../../content/strategy';
import { Rng } from '../../core/rng';
import type { MaterialId, MissionKind, MissionOffer } from '../../squad/contract';
import { SUPPORTED_MISSION_KINDS } from '../../squad/contract';
import { mixSeed, nextRng, pick, randInt } from '../random';
import type { CampaignState } from '../types';
import { areaOf, currentMonth, strategyAlienStage } from './state';

const MATERIALS: readonly MaterialId[] = ['sample', 'alloy', 'core'];
const SCHEDULE_SALT = 0x57a7e;

/** 지상 미션 보상 (종류별 기본값 × 난이도, 난이도 3 포획·섬멸은 동력 핵 +1) */
export function missionRewards(kind: MissionKind, difficulty: 1 | 2 | 3): Partial<Record<MaterialId, number>> {
  const base = GENERAL_MISSIONS.rewardsPerDifficulty[kind];
  const out: Partial<Record<MaterialId, number>> = {};
  for (const m of MATERIALS) {
    const v = base[m];
    if (v) out[m] = v * difficulty;
  }
  if (difficulty >= GENERAL_MISSIONS.coreAtDifficulty && (kind === 'capture' || kind === 'eliminate')) {
    out.core = (out.core ?? 0) + 1;
  }
  return out;
}

/** 지상 미션 난이도 [잠정]: 스토리 3챕터마다 +1, 30% 확률 +1, 외계 진척 4단계 이상 +1 (1~3) */
export function missionDifficulty(c: CampaignState, rng: Rng): 1 | 2 | 3 {
  let d = 1 + Math.floor(c.storyProgress / 3);
  if (rng.next() < 0.3) d += 1;
  if (strategyAlienStage(c) >= 4) d += 1;
  return Math.min(3, Math.max(1, d)) as 1 | 2 | 3;
}

function randSeed(rng: Rng): number {
  return Math.floor(rng.next() * 4294967296) >>> 0;
}

function siteName(rng: Rng, used: Set<string>): string {
  const free = SITES.filter((s) => !used.has(s.name));
  const site = pick(rng, free.length > 0 ? free : SITES).name;
  used.add(site);
  return site;
}

/** 납치가 생길 수 있는 지역 (04 3.4 ④) */
export function abductionCandidates(c: CampaignState): string[] {
  const month = currentMonth(c);
  return c.strategy.regions.filter((r) => !r.left && (r.satellite === 'none' || r.launchedMonth === month)).map((r) => r.id);
}

/**
 * 납치 3곳 묶음을 만든다(복사본에만). 대응 시한은 deadlineDays 일 뒤 0시. 만들 수 없으면 빈 배열.
 * threatOnIgnore 에는 미대응 시 그 지역 공포 상승량을 넣는다(계약 호환).
 */
export function createAbductionGroup(c: CampaignState, deadlineDays: number = STRATEGY_EVENTS.abductionDeadlineDays): MissionOffer[] {
  const candidates = abductionCandidates(c);
  if (candidates.length <= 1) return [];
  const rng = nextRng(c);
  const picked: string[] = [];
  const areas = new Set<string>();
  for (const id of rng.shuffle(candidates)) {
    const area = areaOf(id);
    if (!area || areas.has(area)) continue;
    areas.add(area);
    picked.push(id);
    if (picked.length >= STRATEGY_EVENTS.abductionSites) break;
  }
  const groupId = `abd_${c.strategy.abductionSerial++}`;
  const kinds = rng.shuffle(SUPPORTED_MISSION_KINDS);
  const used = new Set<string>();
  return picked.map((regionId, i) => {
    const kind = kinds[i % kinds.length];
    const difficulty = missionDifficulty(c, rng);
    const offer: MissionOffer = {
      id: `op_${c.nextMissionSerial}`,
      kind,
      title: `${pick(rng, OPERATION_NAME_PARTS.first)} ${pick(rng, OPERATION_NAME_PARTS.second)} 작전`,
      region: `${findStrategyRegion(regionId)?.name ?? regionId} · ${siteName(rng, used)}`,
      difficulty,
      story: false,
      rewards: missionRewards(kind, difficulty),
      threatOnIgnore: PANIC.abductionIgnored,
      seed: randSeed(rng),
      origin: 'abduction',
      regionId,
      groupId,
      expiresAtHour: (c.day + Math.max(1, deadlineDays)) * 24,
    };
    c.nextMissionSerial += 1;
    return offer;
  });
}

/** 테러 미션 하나를 만든다(복사본에만). 이탈하지 않은 지역이 없으면 null */
export function createTerrorMission(c: CampaignState): MissionOffer | null {
  const live = c.strategy.regions.filter((r) => !r.left);
  if (live.length === 0) return null;
  const rng = nextRng(c);
  // 공포가 높을수록 잘 뽑힌다: 가중치 = 1 + 공포
  const total = live.reduce((s, r) => s + 1 + r.panic, 0);
  let roll = rng.next() * total;
  let region = live[live.length - 1];
  for (const r of live) {
    roll -= 1 + r.panic;
    if (roll < 0) {
      region = r;
      break;
    }
  }
  const difficulty = Math.min(3, missionDifficulty(c, rng) + 1) as 1 | 2 | 3;
  const offer: MissionOffer = {
    id: `terror_${c.nextMissionSerial}`,
    kind: 'eliminate',
    title: `테러 진압 — ${findStrategyRegion(region.id)?.name ?? region.id}`,
    region: `${findStrategyRegion(region.id)?.name ?? region.id} · ${siteName(rng, new Set())}`,
    difficulty,
    story: false,
    rewards: missionRewards('eliminate', difficulty),
    threatOnIgnore: PANIC.terrorArea,
    seed: randSeed(rng),
    origin: 'terror',
    regionId: region.id,
    expiresAtHour: (c.day + STRATEGY_EVENTS.terrorDeadlineDays) * 24,
  };
  c.nextMissionSerial += 1;
  return offer;
}

/** 한 달의 사건 날짜 (캠페인 시드와 월 번호만으로 정해진다, rngCounter 를 쓰지 않는다) */
export function strategySchedule(seed: number, month: number, afterAlienBase: boolean): { abductionDays: number[]; terrorDay: number | null } {
  // 지역·보상은 사건이 생길 때 nextRng 로 고르고, 날짜만 여기서 정한다
  const rng = new Rng(mixSeed(mixSeed(seed, SCHEDULE_SALT), month));
  const start = month * 30;
  const abductionDays = STRATEGY_EVENTS.abductionDays.map(([lo, hi]) => start + randInt(rng, lo, hi));
  const terrorMonth = month >= STRATEGY_EVENTS.terrorFirstMonth && (afterAlienBase || month % 2 === 1);
  const [tlo, thi] = STRATEGY_EVENTS.terrorDays;
  const terrorDay = terrorMonth ? start + randInt(rng, tlo, thi) : null;
  return { abductionDays, terrorDay };
}
