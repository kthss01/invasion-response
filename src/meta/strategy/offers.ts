// 전략층 지상 미션 생성: 납치 3곳 묶음, 테러 (04 3.6). 무작위는 캠페인 시드(nextRng)에서만 만든다.
// - 납치: 위성 없는(또는 이번 달 발사한) 이탈하지 않은 지역 중 서로 다른 권역의 3곳. 해당 지역이 1곳 이하이면 생기지 않는다.
// - 테러: 이탈하지 않은 지역 하나 (공포가 높을수록 잘 뽑힌다 [잠정]).
// - 협약 특수 임무: 공포 2 이상 지역 우선, 성공 보상에 인력이 붙는다.
// - 착륙지: 요격하지 않은 착륙 목적 비행체가 내린 지역. 비행체 부품 100% 회수.
// - 미션 종류는 시뮬레이션이 지원하는 종류(SUPPORTED_MISSION_KINDS) 안에서 고른다(구조 → 대체 종류, 04 3.6).
// - 현장 이름은 기존 도시권 현장(content/missions.ts REGIONS)을 쓴다(04 3.2 안 A).
import { GENERAL_MISSIONS, OPERATION_NAME_PARTS, REGIONS as SITES } from '../../content/missions';
import { PANIC, STRATEGY_EVENTS, findStrategyRegion } from '../../content/strategy';
import { CRASH_SITES, UFO_NAMES } from '../../content/ufos';
import { Rng } from '../../core/rng';
import type { MaterialId, MissionKind, MissionOffer } from '../../squad/contract';
import { SUPPORTED_MISSION_KINDS } from '../../squad/contract';
import { mixSeed, nextRng, pick, randInt } from '../random';
import type { CampaignState, UfoContactState } from '../types';
import { areaOf, currentMonth } from './state';
import { nowHour } from '../clock';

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

type AbductionTheme = 'materials' | 'funds' | 'scientists' | 'engineers';
const THEMES: readonly AbductionTheme[] = ['materials', 'funds', 'scientists', 'engineers'];
const THEME_SALT = 0x5ac1d;

/** 납치 한 곳의 보상을 성격에 맞게 바꾼다 (결정 74). 핵심 부품은 어느 성격이든 그대로 둔다 */
function themedRewards(base: Partial<Record<MaterialId, number>>, theme: AbductionTheme): Pick<MissionOffer, 'rewards' | 'staffReward'> {
  if (theme === 'materials') return { rewards: base };
  const core = base.core ? { core: base.core } : {};
  if (theme === 'funds') {
    return { rewards: { sample: Math.round(((base.sample ?? 0) + (base.alloy ?? 0) * STRATEGY_EVENTS.abductionAlloyValue) * STRATEGY_EVENTS.abductionFundsMul), ...core } };
  }
  const part = (n: number | undefined): number => Math.round((n ?? 0) * STRATEGY_EVENTS.abductionStaffMaterialMul);
  const rewards: Partial<Record<MaterialId, number>> = { ...core };
  if (base.sample) rewards.sample = part(base.sample);
  if (base.alloy) rewards.alloy = part(base.alloy);
  return { rewards, staffReward: { kind: theme, count: STRATEGY_EVENTS.abductionStaff } };
}

/**
 * 지상 미션 난이도 [잠정]: 스토리 3챕터마다 +1, 30% 확률 +1 (1~3).
 * 외계 진척으로는 올리지 않는다 — 진척은 위협도에 이미 들어가고, 스토리 6장을 마치면 어차피 3이라 스토리가 늦은 사람만 더 어려워졌다 (08 2절)
 */
export function missionDifficulty(c: CampaignState, rng: Rng): 1 | 2 | 3 {
  let d = 1 + Math.floor(c.storyProgress / 3);
  if (rng.next() < 0.3) d += 1;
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
 * 납치 3곳 묶음을 만든다(복사본에만). 대응 시한은 지금 시각 + deadlineHours 시간. 만들 수 없으면 빈 배열.
 * threatOnIgnore 에는 미대응 시 그 지역 공포 상승량을 넣는다(계약 호환).
 */
export function createAbductionGroup(c: CampaignState, deadlineHours: number = STRATEGY_EVENTS.abductionDeadlineHours): MissionOffer[] {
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
  // 보상 성격은 다른 무작위를 흔들지 않게 따로 뽑는다
  const themes = new Rng(mixSeed(mixSeed(c.seed, THEME_SALT), c.strategy.abductionSerial)).shuffle(THEMES.slice());
  const groupId = `abd_${c.strategy.abductionSerial++}`;
  const kinds = rng.shuffle(supportedOf(ABDUCTION_KINDS));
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
      ...themedRewards(missionRewards(kind, difficulty), themes[i % themes.length]),
      threatOnIgnore: PANIC.abductionIgnored,
      seed: randSeed(rng),
      origin: 'abduction',
      regionId,
      groupId,
      expiresAtHour: nowHour(c) + Math.max(1, deadlineHours),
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
    expiresAtHour: nowHour(c) + STRATEGY_EVENTS.terrorDeadlineHours,
  };
  c.nextMissionSerial += 1;
  return offer;
}

const COUNCIL_KINDS: readonly MissionKind[] = ['rescue', 'destroy', 'defuse', 'escort', 'defend', 'recover'];
/** 납치 현장에 나오는 종류. 호송은 협약이 따로 맡기는 일이라 뺀다 (11 문서 3.1) */
const ABDUCTION_KINDS: readonly MissionKind[] = ['recover', 'capture', 'eliminate', 'destroy', 'defuse'];
/** 착륙지: 온전한 비행체가 있으므로 돌입이 절반이다. 소형 정찰선은 안에 들어갈 만한 크기가 아니라 뺀다 (11 문서 3.4) [잠정] */
const LANDED_KINDS: readonly MissionKind[] = ['raid', 'raid', 'eliminate', 'capture'];

/** 시뮬레이션이 지원하는 종류만 남긴다. 하나도 없으면 지원 목록 전체 (04 3.6 대체 종류) */
function supportedOf(kinds: readonly MissionKind[]): readonly MissionKind[] {
  const ok = kinds.filter((k) => SUPPORTED_MISSION_KINDS.includes(k));
  return ok.length > 0 ? ok : SUPPORTED_MISSION_KINDS;
}

/** 협약 특수 임무 하나를 만든다(복사본에만). 공포 2 이상 지역을 우선 고른다. 이탈하지 않은 지역이 없으면 null */
export function createCouncilMission(c: CampaignState): MissionOffer | null {
  const live = c.strategy.regions.filter((r) => !r.left);
  if (live.length === 0) return null;
  const rng = nextRng(c);
  const hot = live.filter((r) => r.panic >= STRATEGY_EVENTS.councilPreferPanic);
  const region = pick(rng, hot.length > 0 ? hot : live);
  const kind = pick(rng, supportedOf(COUNCIL_KINDS));
  const difficulty = missionDifficulty(c, rng);
  const name = findStrategyRegion(region.id)?.name ?? region.id;
  const offer: MissionOffer = {
    id: `council_${c.nextMissionSerial}`,
    kind,
    title: `협약 특수 임무 — ${name}`,
    region: `${name} · ${siteName(rng, new Set())}`,
    difficulty,
    story: false,
    rewards: missionRewards(kind, difficulty),
    threatOnIgnore: PANIC.councilIgnored,
    seed: randSeed(rng),
    origin: 'council',
    regionId: region.id,
    expiresAtHour: nowHour(c) + STRATEGY_EVENTS.councilDeadlineHours,
    staffReward: { kind: rng.next() < 0.5 ? 'scientists' : 'engineers', count: STRATEGY_EVENTS.councilStaffReward },
  };
  c.nextMissionSerial += 1;
  return offer;
}

/** 착륙지 작전 (복사본에만): 요격하지 않은 착륙 목적 비행체의 지역에 생긴다. 승무원 전원, 부품 100% (04 4.11) */
export function createLandedMission(c: CampaignState, contact: UfoContactState): MissionOffer | null {
  if (!contact.regionId) return null;
  const rng = nextRng(c);
  const def = CRASH_SITES[contact.ufoClass];
  const kind = pick(rng, supportedOf(contact.ufoClass === 'scoutSmall' ? LANDED_KINDS.filter((k) => k !== 'raid') : LANDED_KINDS));
  const name = findStrategyRegion(contact.regionId)?.name ?? contact.regionId;
  const offer: MissionOffer = {
    id: `landed_${c.nextMissionSerial}`,
    kind,
    title: `착륙지 강습 — ${UFO_NAMES[contact.ufoClass]}`,
    region: `${name} · 착륙 지점`,
    // 추락으로 줄지 않은 온전한 승무원: 추락지보다 한 단계 어렵다
    difficulty: Math.min(3, def.difficulty + 1) as 1 | 2 | 3,
    story: false,
    rewards: { alloy: def.alloy },
    threatOnIgnore: PANIC.ufoMissed,
    seed: randSeed(rng),
    origin: 'landed',
    regionId: contact.regionId,
    ufoClass: contact.ufoClass,
    expiresAtHour: nowHour(c) + STRATEGY_EVENTS.landedDeadlineHours,
    salvageFrac: 1,
  };
  c.nextMissionSerial += 1;
  return offer;
}

/** 한 달의 사건 날짜 (캠페인 시드와 월 번호만으로 정해진다, rngCounter 를 쓰지 않는다) */
export function strategySchedule(
  seed: number,
  month: number,
  afterAlienBase: boolean,
): { abductionDays: number[]; terrorDay: number | null; councilDays: number[] } {
  // 지역·보상은 사건이 생길 때 nextRng 로 고르고, 날짜만 여기서 정한다
  const rng = new Rng(mixSeed(mixSeed(seed, SCHEDULE_SALT), month));
  const start = month * 30;
  const abductionDays = STRATEGY_EVENTS.abductionDays.map(([lo, hi]) => start + randInt(rng, lo, hi));
  const terrorMonth = month >= STRATEGY_EVENTS.terrorFirstMonth && (afterAlienBase || month % 2 === 1);
  const [tlo, thi] = STRATEGY_EVENTS.terrorDays;
  const terrorDay = terrorMonth ? start + randInt(rng, tlo, thi) : null;
  // 협약 특수 임무 (앞의 날짜 뽑기 뒤에 뽑아서 납치·테러 날짜는 바뀌지 않는다)
  const councilDays: number[] = [];
  if (month >= STRATEGY_EVENTS.councilFirstMonth) {
    const n = afterAlienBase ? STRATEGY_EVENTS.councilPerMonthAfterBase : STRATEGY_EVENTS.councilPerMonth;
    const [clo, chi] = STRATEGY_EVENTS.councilDays;
    for (let i = 0; i < n * 4 && councilDays.length < n; i++) {
      const d = start + randInt(rng, clo, chi);
      if (!councilDays.includes(d)) councilDays.push(d);
    }
    councilDays.sort((a, b) => a - b);
  }
  return { abductionDays, terrorDay, councilDays };
}
