// 테스트 모드 설정 → 기존 런 시작 입력(RunLaunch·AirLaunch). 시뮬레이션·공중전 규칙은 그대로 쓰고 입력만 직접 만든다.
// 캠페인 상태(CampaignState)를 만들거나 읽지 않는다 (결정 40 분리 원칙).
import { grantFinalPsi } from '../content/psi';
import { abilityOptions, classRule, RECRUIT_STATS, STAT_CAP } from '../content/classes';
import { CLASS_NAMES, RANK_NAMES } from '../content/content';
import { CRASH_SITES, DEBRIS_FIELDS } from '../content/ufos';
import { findFoundryProject } from '../content/foundry';
import { MECH_NAME, type MechSuitTier } from '../content/mech';
import { makeInterceptor } from '../content/aircraft';
import { GARRISON } from '../content/garrison';
import { INTERIORS } from '../content/interiors';
import { PILOT_CALLSIGNS, PILOT_RANKS, STARTING_SKILL_POINTS } from '../content/pilots';
import { findChapter } from '../content/chapters';
import { crowdFamilyForChapter, type CrowdFamily } from '../content/visuals';
import { COVERT_OPERATIONS, type CovertMode } from '../content/covertMissions';
import { MISSION_KIND_OF, storyOffer } from '../simulation/launch';
import type { AirLaunch, CampaignMods, InterceptorRecord, DeployedSoldier, MissionKind, MissionOffer, PilotRecord, PilotSkills, PsiLevel, RankIndex, RunLaunch } from '../squad/contract';
import { geneAugments } from './augments';
import { sandboxArena, SANDBOX_DEFEND_NAMES } from './bases';
import { REGIONS } from '../content/missions';
import { SQUAD_EMBLEMS } from '../content/squads';
import { SQUAD_SPECIALTY_IDS } from '../content/squadSpecialties';
import { placeForMission, SITE_PLACES } from '../terrain/places';
import { defendIdOf, shiftAvailable, type SandboxAirConfig, type SandboxPlace, type SandboxGroundConfig, type SandboxSoldierConfig } from './config';

const mid = (r: readonly [number, number]): number => (r[0] + r[1]) / 2;

/**
 * 대원 능력치: 신병 범위의 가운데 + 병과 특성 + 진급마다 병과 성장 범위의 가운데 (메타 진급 규칙의 기대값, 무작위 없음).
 * 메타의 실제 대원은 진급마다 무작위로 오르므로 같은 계급이라도 조금씩 다르다.
 */
export function soldierStats(classId: SandboxSoldierConfig['classId'], rank: RankIndex): Pick<DeployedSoldier, 'aim' | 'maxHp' | 'mobility' | 'will' | 'defense'> {
  const rule = classRule(classId);
  const g = rule.growth;
  const t = classId === 'rookie' ? { maxHp: 0, mobility: 0, defense: 0 } : rule.trait;
  return {
    aim: Math.min(STAT_CAP.aim, Math.round(mid(RECRUIT_STATS.aim) + mid(g.aim) * rank)),
    maxHp: Math.round(mid(RECRUIT_STATS.maxHp) + t.maxHp + mid(g.maxHp) * rank),
    mobility: Math.round(mid(RECRUIT_STATS.mobility) + t.mobility + mid(g.mobility) * rank),
    will: Math.min(STAT_CAP.will, Math.round(mid(RECRUIT_STATS.will) + mid(g.will) * rank)),
    defense: RECRUIT_STATS.defense + t.defense,
  };
}

/** 대원의 능력 목록: 계급 1~rank 의 고정 능력 + 선택 계급에서 고른 능력(고르지 않았으면 첫 번째) */
export function soldierAbilities(s: SandboxSoldierConfig): string[] {
  const out: string[] = [];
  for (let k = 1; k <= s.rank; k++) {
    const opts = abilityOptions(s.classId, k as RankIndex);
    if (opts.length === 0) continue;
    const pick = opts.find((a) => s.picks.includes(a.id)) ?? opts[0];
    out.push(pick.id);
  }
  return out;
}

/** 테스트 대원 → 출격 대원 */
export function toDeployedSoldier(s: SandboxSoldierConfig, index: number): DeployedSoldier {
  const psi = s.augments?.psi;
  const mech = s.augments?.mech;
  const genes = mech ? undefined : geneAugments(s.augments); // 기갑병은 유전자 강화를 쓸 수 없다
  return {
    id: `sandbox-${index + 1}`,
    name: `시험 ${index + 1} · ${mech ? MECH_NAME : CLASS_NAMES[s.classId]} ${RANK_NAMES[s.rank]}`,
    classId: s.classId,
    rank: s.rank,
    ...soldierStats(s.classId, s.rank),
    abilities: soldierAbilities(s),
    targetPriority: s.targetPriority,
    loadout: { weaponTier: s.tier, gun: s.gun, armor: s.armor, items: s.items.slice() },
    ...(psi ? { psi: { level: psi.tier as PsiLevel, picks: psi.picks.slice() } } : {}),
    ...(genes ? { genes } : {}),
    ...(mech ? { mech: { suit: mech.tier as MechSuitTier, picks: mech.picks.slice() } } : {}),
  };
}

/**
 * 켠 개량 공방 과제 → 런 보정(campaignMods). 메타 foundryMods(캠페인 상태 기준)와 같은 규칙을 과제 ID 목록에 적용한다.
 * 켠 과제가 없으면 undefined (기존 런과 같은 입력)
 */
export function sandboxCampaignMods(foundryIds: readonly string[]): CampaignMods | undefined {
  const on = foundryIds.map((id) => findFoundryProject(id)).filter((d) => d !== undefined);
  if (on.length === 0) return undefined;
  const out: CampaignMods = { foundry: on.map((d) => d.id) };
  let reload = 1;
  let magazine = 1;
  let command = 1;
  let bleed = 0;
  for (const d of on) {
    const e = d.effect;
    if (e.salvage) out.salvage = true;
    reload *= e.reloadMul ?? 1;
    magazine *= e.magazineMul ?? 1;
    command *= e.commandBonusMul ?? 1;
    bleed += e.bleedOutBonusSec ?? 0;
  }
  if (reload !== 1) out.reloadMul = reload;
  if (magazine !== 1) out.magazineMul = magazine;
  if (command !== 1) out.commandBonusMul = command;
  if (bleed > 0) out.bleedOutBonusSec = bleed;
  return out;
}

const GENERAL_TITLE: Record<'recover' | 'capture' | 'eliminate' | 'destroy' | 'defuse' | 'escort' | 'rescue' | 'raid', string> = {
  recover: '시험 작전 · 회수',
  capture: '시험 작전 · 포획',
  eliminate: '시험 작전 · 섬멸',
  destroy: '시험 작전 · 거점 파괴',
  defuse: '시험 작전 · 확산 저지',
  escort: '시험 작전 · 호송',
  raid: '시험 작전 · 비행체 돌입',
  rescue: '시험 작전 · 구조',
};

/**
 * 장소를 고른 시험장 이름: 그 장소로 정해진 현장 이름을 붙인다 (terrain/places.ts 가 현장 이름으로 장소를 찾는다).
 * auto 면 '시험장' 그대로라 장소를 시드로 고른다
 */
export function sandboxRegion(place: SandboxPlace): string {
  if (place === 'auto') return '시험장';
  // 이름 끝이 다른 현장과 겹칠 수 있어, 실제로 그 장소로 풀리는 현장을 고른다
  for (const id of Object.keys(SITE_PLACES)) {
    if (SITE_PLACES[id] !== place) continue;
    const name = REGIONS.find((r) => r.id === id)?.name;
    const region = `시험장 · ${name}`;
    if (name && placeForMission({ story: false, region }, 0) === place) return region;
  }
  return '시험장';
}

/** 작전 항목 (MissionOffer). 보상은 없다 (결과는 어디에도 반영하지 않는다) */
export function sandboxOffer(g: SandboxGroundConfig): MissionOffer {
  const base = {
    region: sandboxRegion(g.place),
    difficulty: g.difficulty,
    rewards: {},
    threatOnIgnore: 0,
    seed: g.seed,
  };
  if (g.mission.startsWith('story:')) {
    const ch = findChapter(g.mission.slice('story:'.length));
    if (ch) return { ...storyOffer(ch, g.seed), id: 'sandbox-mission', region: '시험장', difficulty: g.difficulty };
  }
  const defend = defendIdOf(g.mission);
  if (defend) return { ...base, id: 'sandbox-mission', kind: 'defend', title: SANDBOX_DEFEND_NAMES[defend], story: false };
  if (g.mission === 'crash' || g.mission === 'debris' || g.mission === 'grounded') {
    // 추락지와 잔해 지대는 회수, 불시착은 돌입 작전이다 (04 4.11, 19 문서 12절). 난이도는 비행체 등급표를 따른다
    const debris = g.mission === 'debris';
    return {
      ...base,
      difficulty: (debris ? DEBRIS_FIELDS : CRASH_SITES)[g.ufoClass].difficulty,
      id: 'sandbox-mission',
      kind: (g.mission === 'grounded' ? 'raid' : 'recover') satisfies MissionKind,
      title: `시험 작전 · ${{ crash: '추락지 회수', debris: '잔해 회수', grounded: '불시착 강습' }[g.mission]}`,
      story: false,
      origin: g.mission,
      ufoClass: g.ufoClass,
      ...(debris ? {} : { salvageFrac: g.mission === 'grounded' ? 1 : 0.5 }),
    };
  }
  if (g.mission.startsWith('covert:')) {
    const op = COVERT_OPERATIONS[g.mission.slice('covert:'.length) as CovertMode];
    return { ...base, id: 'sandbox-mission', kind: MISSION_KIND_OF.covert, title: op.title, story: false, chapterId: op.id };
  }
  const kind = (g.mission.startsWith('general:') ? g.mission.slice('general:'.length) : 'eliminate') as keyof typeof GENERAL_TITLE;
  return { ...base, id: 'sandbox-mission', kind, title: GENERAL_TITLE[kind] ?? GENERAL_TITLE.eliminate, story: false };
}

/** 테스트 지상 작전 → RunLaunch (기존 createRunState 경로로 넘긴다) */
export function buildRunLaunch(g: SandboxGroundConfig): RunLaunch {
  const launch: RunLaunch = {
    mission: sandboxOffer(g),
    squad: grantFinalPsi(g.squad.map(toDeployedSoldier), g.mission.startsWith('story:') ? g.mission.slice('story:'.length) : undefined),
    threat: g.threat,
  };
  const defend = defendIdOf(g.mission);
  const mods = sandboxCampaignMods(g.foundry);
  if (mods) launch.campaignMods = mods;
  if (g.hpCells) launch.hpCells = true; // 체력 칸 규칙 시험 (설계 17)
  if (g.bystanders) launch.bystanders = true; // 전장의 일반인 (결정 85)
  if (g.commandOrders) launch.commandOrders = true; // 장교의 지휘 명령 (18 문서 4절)
  // 분대 특기와 누적 레벨 (18 문서 2·3절)
  if (g.specialty !== 'none') launch.squadPlan = { squadId: 'sandbox', name: '시험 분대', emblem: SQUAD_EMBLEMS[SQUAD_SPECIALTY_IDS.indexOf(g.specialty) % SQUAD_EMBLEMS.length].id, specialty: g.specialty, level: g.squadGrade };
  // 실내전 시험 (결정 70): 맵을 밖에서 지어 넘긴다 (기지 방어전과 같은 길, RunLaunch.interior)
  if (defend) {
    // 기지 방어전은 자기 전장(interior)과 방어 배치(defense)를 쓴다
    const { interior, defense } = sandboxArena(defend, g.seed);
    launch.interior = interior;
    launch.defense = { ...defense, ...(g.garrison ? { garrison: GARRISON[defense.scenario] } : {}), ...(g.horde ? { horde: true } : {}) };
  }
  else if (g.interior !== 'none') launch.interior = INTERIORS[g.interior](g.seed);
  if (g.survivorShift && shiftAvailable(g)) launch.survivorShift = {}; // 뱀서 전환 (결정 79)
  return launch;
}

/**
 * 렌더러 군중 계통: 고른 스킨, auto 면 캠페인과 같은 규칙 (스토리 작전은 null = 렌더러가 챕터 번호로, 그 밖은 챕터 진행도).
 */
export function crowdFamilyFor(g: SandboxGroundConfig): CrowdFamily | null {
  if (g.skin !== 'auto') return g.skin;
  return g.mission.startsWith('story:') ? null : crowdFamilyForChapter(g.chapter);
}

/** 테스트 공중전 → AirLaunch (기존 startAirRun 경로로 넘긴다) */
/**
 * 시험 파일럿 (결정 47). 숙련만 의미가 있고, 계급은 표시용으로 숙련 합에서 정한다
 * (시작 숙련 합 + 진급마다 1점, content/pilots.ts 규칙의 역산).
 */
export function sandboxPilot(skills: PilotSkills, index: number, interceptorId: string): PilotRecord {
  const total = skills.aim + skills.maneuver + skills.composure;
  return {
    id: `sandbox-pilot-${index + 1}`,
    name: `시험 조종사 ${index + 1}`,
    callsign: PILOT_CALLSIGNS[index % PILOT_CALLSIGNS.length],
    rank: Math.max(0, Math.min(PILOT_RANKS.length - 1, total - STARTING_SKILL_POINTS)),
    xp: 0,
    skills: { ...skills },
    sorties: 0,
    kills: 0,
    escortKills: 0,
    status: 'ready',
    restDays: 0,
    interceptorId,
  };
}

export function buildAirLaunch(a: SandboxAirConfig): AirLaunch {
  const missile = (id: string) => (id === 'none' ? null : id);
  // 도중 시작 (결정 75): 기체 내구 비율
  const worn = (r: InterceptorRecord): InterceptorRecord => (a.scene.hull >= 100 ? r : { ...r, hull: Math.max(1, Math.round((r.hullMax * a.scene.hull) / 100)) });
  return {
    contact: { id: 'sandbox-contact', ufoClass: a.ufoClass, bossHpFrac: a.scene.bossHp / 100 },
    interceptor: worn(makeInterceptor('sandbox-interceptor', '시험기 1', a.hullType, a.weaponPart, a.moduleParts, missile(a.missilePart))),
    pilot: sandboxPilot(a.skills, 0, 'sandbox-interceptor'),
    wing: a.wing.map((w, i) => ({
      interceptor: worn(makeInterceptor(`sandbox-wing-${i + 1}`, `시험기 ${i + 2}`, a.hullType, w.weaponPart, a.moduleParts, missile(w.missilePart))),
      pilot: sandboxPilot(w.skills, i + 1, `sandbox-wing-${i + 1}`),
    })),
    alienStage: a.alienStage,
    ...(a.foundry.length ? { foundry: [...a.foundry] } : {}),
    seed: a.seed,
  };
}
