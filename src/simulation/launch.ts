// 기지 → 런 시작 입력(RunLaunch) 해석. 미션 → 작전(챕터) 정의, 기본 분대.
// 공통 계약: src/squad/contract.ts. 모든 수치·명칭은 [잠정]이다.
import { CHAPTERS, DEFAULT_CHAPTER, type ChapterDef, type ObjectiveKind } from '../content/chapters';
import { findCovertOperation } from '../content/covertMissions';
import { defenseChapter } from '../content/baseDefense';
import { CRASH_OPERATION } from '../content/crashMission';
import { DEBRIS_OPERATION } from '../content/debrisMission';
import { landingOperation } from '../content/landingMission';
import { GENERAL_OPERATIONS } from '../content/operations';
import type { DeployedSoldier, MissionKind, MissionOffer, RunLaunch } from '../squad/contract';
import { BALANCE, type Balance, type SpawnKind } from '../content/balance';
import { resolveHorde } from './horde';

/** 작전 목표 종류 → 미션 종류 */
export const MISSION_KIND_OF: Record<ObjectiveKind, MissionKind> = {
  survive: 'eliminate',
  recover: 'recover',
  capture: 'capture',
  rescue: 'rescue',
  destroy: 'destroy',
  defuse: 'defuse',
  escort: 'escort',
  covert: 'defend', // 캠페인에 아직 없는 종류라 미션 종류를 늘리지 않는다 (계획 12 의 4단계에서 정한다)
  defend: 'defend',
  raid: 'raid',
};

/** 기본 분대 (기지 연동 전 테스트·도구·현재 앱 흐름용): 재래식 장비의 신병 4명 [잠정] */
export function defaultSquad(size = 4): DeployedSoldier[] {
  const out: DeployedSoldier[] = [];
  for (let i = 0; i < size; i++) {
    out.push({
      id: `rookie-${i + 1}`,
      name: `신병 ${i + 1}`, // [잠정] 이름 생성은 메타(작업 B) 담당
      classId: 'rookie',
      rank: 0,
      aim: BALANCE.squad.defaultAim,
      maxHp: BALANCE.squad.defaultHp,
      mobility: BALANCE.squad.speed,
      will: BALANCE.squad.defaultWill,
      defense: 0,
      abilities: [],
      loadout: { weaponTier: 'conventional', armor: 'armor_basic', items: [] },
    });
  }
  return out;
}

/** 스토리 작전(챕터)을 미션 항목으로 만든다. */
export function storyOffer(chapter: ChapterDef, seed: number): MissionOffer {
  return {
    id: `story-${chapter.id}`,
    kind: MISSION_KIND_OF[chapter.objective.kind],
    title: chapter.title,
    region: '',
    difficulty: 1,
    story: true,
    chapterId: chapter.id,
    rewards: {},
    threatOnIgnore: 0,
    seed,
  };
}

/** 스토리 작전 출격 입력 */
export function storyLaunch(chapter: ChapterDef, seed: number, squad: DeployedSoldier[] = defaultSquad(), threat = 0): RunLaunch {
  return { mission: storyOffer(chapter, seed), squad, threat };
}

/**
 * 미션의 작전 정의. 스토리 미션은 chapterId 의 챕터를 쓰고, 일반 미션은 종류별 기본 작전을 쓴다.
 * 일반 미션은 전용 정의(content/operations.ts)를 먼저 쓰고, 없으면 같은 목표의 챕터를 빌린다.
 * 같은 회수라도 떨어진 비행체는 자기 정의가 있다: 추락 현장(content/crashMission.ts), 공중 폭파의 잔해(content/debrisMission.ts), 불시착(content/landingMission.ts).
 */
export function missionChapter(mission: MissionOffer): ChapterDef {
  if (mission.chapterId) {
    const ch = CHAPTERS.find((c) => c.id === mission.chapterId) ?? findCovertOperation(mission.chapterId);
    if (ch) return ch;
  }
  if (mission.origin === 'debris') return DEBRIS_OPERATION;
  if (mission.origin === 'crash' && mission.kind === 'recover') return CRASH_OPERATION;
  if (mission.origin === 'grounded' && mission.kind === 'raid') return landingOperation(mission.ufoClass ?? 'scoutSmall');
  const own = GENERAL_OPERATIONS[mission.kind];
  if (own) return own;
  const byKind = CHAPTERS.find((c) => MISSION_KIND_OF[c.objective.kind] === mission.kind);
  return byKind ?? DEFAULT_CHAPTER;
}

function isLaunch(x: RunLaunch | ChapterDef): x is RunLaunch {
  return 'mission' in x && 'squad' in x;
}

/** createRunState 입력 해석: RunLaunch 그대로, 챕터만 주면 기본 분대 스토리 출격, 생략하면 챕터 1 */
export function resolveLaunch(input: RunLaunch | ChapterDef | undefined, seed: number): { launch: RunLaunch; chapter: ChapterDef } {
  if (!input) return { launch: storyLaunch(DEFAULT_CHAPTER, seed), chapter: DEFAULT_CHAPTER };
  if (isLaunch(input)) {
    if (input.squad.length === 0) throw new Error('출격 분대가 비어 있습니다');
    return { launch: input, chapter: input.defense ? defenseChapter(input.defense) : missionChapter(input.mission) };
  }
  return { launch: storyLaunch(input, seed), chapter: input };
}

/**
 * 미션 규모 보정 (balance.missionScale). 분대 인원·위협도로 적 생성 속도를, 난이도로 적 HP 를 올린다.
 * 1인 분대·위협도 0·난이도 1이면 원본을 그대로 돌려준다(테스트·도구의 단일 대원 기준 유지).
 */
export function resolveMissionBalance(balance: Balance, launch: RunLaunch): Balance {
  const m = balance.missionScale;
  const n = launch.squad.length;
  const raw = Math.max(0, launch.threat);
  // 실효 위협도: 곡선이 1 이면 그대로 (기존 수치 보존)
  const curve = m.kindCurve[launch.mission.kind] ?? m.threatCurve;
  const curved = (curve === 1 ? raw : raw ** curve / m.threatRef ** (curve - 1)) + m.surgePerThreat * Math.max(0, raw - m.surgeFrom);
  // 미션 종류별 가중 (작전 길이·목표 차이 보정)
  const threat = curved * (m.kindThreat[launch.mission.kind] ?? 1);
  // 추락지 회수 작전: 비행체 등급별 승무원 (04 4.11)
  // 불시착은 승무원이 거의 그대로라 더 단단하다 (19 문서 12절)
  const crews = launch.mission.origin === 'crash' ? balance.crashSite : launch.mission.origin === 'grounded' ? balance.landingSite : undefined;
  const crash = launch.mission.ufoClass ? crews?.[launch.mission.ufoClass] : undefined;
  // 첫 스토리 작전 완화 (chapters.ts storyEase). 실제 출격은 위협도가 1 이상이다. 위협도 0(테스트·도구의 기준 출격)은 원본 수치를 지킨다
  const ease = launch.mission.story && raw > 0 ? missionChapter(launch.mission).storyEase : undefined;
  const rateMul = m.baseRate * (1 + m.perExtraSoldier * Math.max(0, n - 1)) * (1 + m.perThreat * threat) * (m.kindRate[launch.mission.kind] ?? 1) * (crash?.rateMul ?? 1) * (ease?.rateMul ?? 1);
  const hpMul = m.difficultyHp[Math.min(3, Math.max(1, launch.mission.difficulty)) - 1] * (1 + m.hpPerThreat * threat) * (crash?.hpMul ?? 1);
  // 상한은 미션·위협도로 더해지는 몫에만 건다 (기본값이 이미 상한보다 높으면 그대로)
  const baseElite = balance.spawn.eliteChance;
  const dmgMul = (1 + m.damagePerThreat * threat) * (ease?.damageMul ?? 1);
  const eliteChance = Math.min(Math.max(m.eliteMax, baseElite), baseElite + m.elitePerThreat * Math.max(0, threat - m.eliteFromThreat) + (crash?.eliteChance ?? 0));
  const commanders = crash?.commanders ?? [];
  const flatRate = m.flatRatePerThreat * threat;
  // 기본 군중 HP 는 위협도 그대로에 건다 (같은 단계 무기로 쓰러뜨리는 발 수를 일정하게)
  const crowdHpMul = (hpMul / (1 + m.hpPerThreat * threat)) * (1 + m.crowdHpPerThreat * raw);
  const horde = resolveHorde(balance, launch, missionChapter(launch.mission)); // 많은 적 (결정 82)
  const cap = Math.min(m.capMax, balance.spawn.maxActive + m.capPerThreat * raw);
  const heavyMul = 1 + m.heavyWeightPerThreat * threat;
  const forward = Math.min(m.forwardMax, m.forwardPerThreat * threat);
  if (rateMul === 1 && flatRate === 0 && hpMul === 1 && crowdHpMul === 1 && dmgMul === 1 && eliteChance === balance.spawn.eliteChance && commanders.length === 0 && cap === balance.spawn.maxActive && !horde) return balance;
  const b = structuredClone(balance);
  b.spawn.maxActive = Math.max(balance.spawn.maxActive, cap, horde?.maxActive ?? 0);
  if (horde) b.spawn.horde = { count: horde.count, hp: horde.hp, damage: horde.damage, open: horde.open, burst: horde.burst, pass: horde.pass };
  b.spawn.forwardBias = forward;
  b.spawn.forwardCone = m.forwardCone;
  for (const seg of b.spawn.schedule) {
    seg.rate = seg.rate * rateMul + flatRate;
    if (heavyMul !== 1) for (const k of m.heavyKinds) if (seg.weights[k] !== undefined) seg.weights[k] = seg.weights[k]! * heavyMul;
  }
  b.spawn.objectiveHpMul = (hpMul / (1 + m.hpPerThreat * threat)) * (1 + m.hpPerThreat * threat * m.objectiveHpShare);
  b.spawn.eliteChance = eliteChance;
  b.spawn.threatDamageMul = dmgMul;
  // 적 수가 느는 만큼 처치당 전리품 확률을 낮춘다 (작전당 기대량 유지)
  const lootMul = 1 / (1 + m.lootPerThreat * threat);
  if (lootMul !== 1) {
    for (const row of Object.values(b.loot.table)) {
      for (const [key, [chance, amount]] of Object.entries(row)) if (chance < 1) row[key as keyof typeof row] = [chance * lootMul, amount];
    }
  }
  if (dmgMul !== 1) {
    for (const e of Object.values(b.enemies)) e.contactDamage = Math.round(e.contactDamage * dmgMul);
    for (const r of Object.values(b.ranged)) {
      r.contactDamage = Math.round(r.contactDamage * dmgMul);
      r.shotDamage = Math.round(r.shotDamage * dmgMul);
    }
    b.boss.contactDamage = Math.round(b.boss.contactDamage * dmgMul);
    b.commander.contactDamage = Math.round(b.commander.contactDamage * dmgMul);
  }
  if (commanders.length > 0) b.spawn.commanderTimes = commanders.slice();
  if (hpMul !== 1 || crowdHpMul !== 1) {
    for (const [k, e] of Object.entries(b.enemies)) e.hp = Math.round(e.hp * (m.crowdKinds.includes(k as SpawnKind) ? crowdHpMul : hpMul));
    for (const [k, r] of Object.entries(b.ranged)) r.hp = Math.round(r.hp * (m.crowdKinds.includes(k as SpawnKind) ? crowdHpMul : hpMul));
    b.boss.hp = Math.round(b.boss.hp * (hpMul / (1 + m.hpPerThreat * threat)) * (1 + m.hpPerThreat * threat * m.bossHpShare));
  }
  return b;
}
