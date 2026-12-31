// 테스트 모드 상황 카드 (결정 75): 바로 해 볼 수 있는 상황 묶음. 카드마다 한 줄 설명과 "무엇을 봐야 하는지"를 둔다.
// 카드는 설정 전체(지상 또는 공중)를 정하고, 도중 시작 상황(scene)을 함께 넣는다. 보조 기능(무적·배속)은 그대로 둔다.
// 분대·적 수·시각은 [잠정] 시험용 값이다.
import { CLASS_LINES, COMBAT_CLASSES, abilityOptions, type CombatClassId } from '../content/classes';
import { CLASS_NAMES } from '../content/content';
import { josa } from '../core/josa';
import { COMMAND_ORDER_LIST, type CommandOrderDef } from '../content/commandOrders';
import { SQUAD_SPECIALTIES, type SquadSpecialtyId } from '../content/squadSpecialties';
import type { TacticId } from '../content/survivorShift';
import { CLASS_DEFAULT_GUN, type ClassId, type RankIndex, type WeaponTier } from '../squad/contract';
import { geneConfig } from './augments';
import { defaultConfig, defaultSoldier, normalizeAir, normalizeConfig, normalizeGround, normalizeSoldier, storyMissionIds, type SandboxConfig, type SandboxSoldierConfig } from './config';
import { SANDBOX_PRESETS } from './presets';
import { defaultAirScene, defaultScene, type SandboxScene, type SceneEnemy } from './scenes';

export interface SandboxScenario {
  id: string;
  lab: 'ground' | 'air';
  /** 묶음 (카드 줄 제목) */
  group: 'classes' | 'squad' | 'command' | 'shift' | 'pressure' | 'enemies' | 'rival' | 'missions' | 'indoor' | 'defense' | 'air' | 'soon';
  name: string;
  /** 한 줄 설명 */
  line: string;
  /** 해 보면서 볼 것 */
  watch: readonly string[];
  /** 아직 해 볼 수 없는 카드 (기반이 main 에 없을 때) */
  pending?: string;
  apply(c: SandboxConfig): SandboxConfig;
}

export const SCENARIO_GROUP_NAMES: Record<SandboxScenario['group'], string> = {
  classes: '일곱 병과 — 두 갈래를 끝까지 고른 소령',
  squad: '본부 지원 — 분대 특기마다 하나 (결정 108)',
  command: '장교의 지휘 명령 — 병과마다 하나 (결정 105)',
  shift: '뱀서 전환',
  pressure: '위기 상황',
  enemies: '적 조합',
  rival: '응답회와 비밀 작전',
  missions: '새 임무',
  indoor: '실내전 (결정 70)',
  defense: '기지 방어전',
  air: '공중전',
  soon: '준비 중',
};

function soldier(classId: ClassId, rank: RankIndex, tier: WeaponTier, extra: Partial<SandboxSoldierConfig> = {}): SandboxSoldierConfig {
  return normalizeSoldier({ ...defaultSoldier(classId, rank), tier, gun: CLASS_DEFAULT_GUN[classId], ...extra });
}

/** 중반 분대 4명 (계급 3, 재래식 무장) */
function midSquad(tier: WeaponTier = 'conventional'): SandboxSoldierConfig[] {
  return [
    soldier('assault', 3, tier, { items: ['grenade'] }),
    soldier('heavy', 3, tier, { items: ['grenade'] }),
    soldier('sniper', 3, tier, { items: ['scope'] }),
    soldier('support', 3, tier, { items: ['medkit'] }),
  ];
}

/** 감응병 분대 4명 (09 6절): 돌격병이 3단계 감응병이고 2·3단계 능력은 카드가 정한다 */
function psiSquad(picks: string[]): SandboxSoldierConfig[] {
  const [assault, ...rest] = midSquad();
  return [...rest, normalizeSoldier({ ...assault, augments: { psi: { tier: 3, picks } } })];
}

/** 강화 병사를 모두 넣은 후반 분대 6명: 기갑병 1, 감응병 2, 유전자 강화 3 (결정 78) */
function enhancedSquad(): SandboxSoldierConfig[] {
  const augments: SandboxSoldierConfig['augments'][] = [
    { mech: { tier: 3, picks: ['mech_charge_punch', 'mech_grenade', 'mech_mines'] } },
    geneConfig('second_heart', 'far_eye', 'marrow_legs'),
    { psi: { tier: 3, picks: ['psi_dread', 'psi_dominate'] } },
    geneConfig('battle_rush', 'sensing_skin', 'marrow_legs'),
    { psi: { tier: 3, picks: ['psi_courage', 'psi_ward'] } },
    geneConfig('second_heart', 'tracking_eye', 'spring_legs'),
  ];
  return lateSquad().map((s, i) => normalizeSoldier({ ...s, augments: augments[i] }));
}

/** 후반 분대 6명 (계급 5, 레이저) */
function lateSquad(): SandboxSoldierConfig[] {
  return [
    soldier('assault', 5, 'laser', { armor: 'armor_alloy', items: ['grenade'] }),
    soldier('heavy', 5, 'laser', { armor: 'armor_alloy', items: ['grenade'] }),
    soldier('sniper', 5, 'laser', { armor: 'armor_reinforced', items: ['scope'] }),
    soldier('support', 5, 'laser', { armor: 'armor_reinforced', items: ['medkit'] }),
    soldier('rocketeer', 4, 'laser', { armor: 'armor_alloy' }),
    soldier('engineer', 4, 'laser', { armor: 'armor_alloy' }),
  ];
}

/** 이 전술의 최고 단계 */
const full = (id: TacticId): TacticId[] => [id, id, id];

const g = (kind: SceneEnemy['kind'], count: number, dist: SceneEnemy['dist'] = 'mid', elite = false): SceneEnemy => ({ kind, count, dist, elite });

interface GroundSpec {
  squad: SandboxSoldierConfig[];
  mission: SandboxConfig['ground']['mission'];
  /** 떨어진 비행체의 등급 (추락 현장·잔해 지대·불시착) */
  ufoClass?: SandboxConfig['ground']['ufoClass'];
  chapter?: number;
  difficulty?: 1 | 2 | 3;
  threat?: number;
  rival?: SandboxConfig['ground']['rival'];
  /** 응답회 조 편성과 유인 신호기 수 (계획 12) */
  rivalTeam?: SandboxConfig['ground']['rivalTeam'];
  rivalBeacons?: number;
  interior?: SandboxConfig['ground']['interior'];
  /** 뱀서 전환 (결정 79) */
  shift?: boolean;
  /** 야외 전장 장소 (그림과 런이 같은 곳). 없으면 시드 */
  place?: SandboxConfig['ground']['place'];
  /** 전장의 일반인 (결정 85) */
  bystanders?: boolean;
  /** 체력 칸 규칙 (설계 17) */
  hpCells?: boolean;
  /** 분대 특기와 누적 레벨 (18 문서 2·3절) */
  specialty?: SquadSpecialtyId;
  squadGrade?: number;
  /** 장교의 지휘 명령 (18 문서 4절) */
  commandOrders?: boolean;
  scene?: Partial<SandboxScene>;
}

/** 지상 카드: 지상 설정 전체를 새로 정한다 (시드·보조 기능은 그대로) */
function ground(c: SandboxConfig, id: string, s: GroundSpec): SandboxConfig {
  const d = defaultConfig().ground;
  return normalizeConfig({
    ...c,
    lab: 'ground',
    scenario: id,
    ground: normalizeGround({
      ...d,
      seed: c.ground.seed,
      squad: s.squad,
      mission: s.mission,
      ufoClass: s.ufoClass ?? d.ufoClass,
      chapter: s.chapter ?? 1,
      difficulty: s.difficulty ?? 1,
      threat: s.threat ?? 0,
      rival: s.rival ?? 'off',
      rivalTeam: s.rivalTeam ?? d.rivalTeam,
      rivalBeacons: s.rivalBeacons ?? d.rivalBeacons,
      interior: s.interior ?? 'none',
      place: s.place ?? 'auto',
      bystanders: s.bystanders ?? false,
      survivorShift: s.shift ?? false,
      hpCells: s.hpCells ?? false,
      specialty: s.specialty ?? d.specialty,
      squadGrade: s.squadGrade ?? d.squadGrade,
      commandOrders: s.commandOrders ?? false,
      scene: { ...defaultScene(), ...s.scene },
    }),
  });
}

/** 기지 방어 카드: 같은 이름의 프리셋(분대·전장)을 쓰고 도중 시작만 바꾼다 */
function defense(c: SandboxConfig, preset: string, scene: Partial<SandboxScene> = {}, id = preset): SandboxConfig {
  const p = SANDBOX_PRESETS.find((x) => x.id === preset)!.apply(c);
  return normalizeConfig({ ...p, scenario: id, assist: c.assist, ground: { ...p.ground, scene: { ...defaultScene(), ...scene } } });
}

/** 공중 카드 */
function air(c: SandboxConfig, id: string, a: Record<string, unknown>): SandboxConfig {
  const d = defaultConfig().air;
  return normalizeConfig({ ...c, lab: 'air', scenario: id, air: normalizeAir({ ...d, seed: c.air.seed, scene: defaultAirScene(), ...a }) });
}

/** 쓸어버리기 카드의 시작 무리 */
const SWARM: SceneEnemy[] = [g('chaser', 60, 'near'), g('chaser', 60), g('runner', 60), g('chaser', 60, 'far'), g('brute', 10), g('spitter', 8, 'far')];

/** 특기와 명령 카드의 전장. 카드마다 다르게 보이도록 차례로 쓴다 */
const CARD_PLACES = ['farmland', 'downtown', 'suburb', 'industrial', 'forest', 'research'] as const;

/** 스킬이 곧 나가는 무리: 둘러싼 척후체와 정예 하나 */
const SKILL_CROWD: SceneEnemy[] = [g('chaser', 40, 'near'), g('chaser', 60), g('chaser', 60, 'far'), g('chaser', 60, 'far'), g('brute', 1, 'mid', true)];

/** 코앞까지 몰려 다치는 무리: 둘러싸이거나 다쳐야 나가는 스킬과 명령이 쓴다 */
const PRESS_CROWD: SceneEnemy[] = [g('chaser', 60, 'near'), g('chaser', 60, 'near'), g('chaser', 60), g('runner', 60), g('brute', 8), g('chaser', 60, 'far')];

/** 정예가 이어서 오는 무리: 강한 적을 노리는 명령이 쓴다 */
const ELITE_CROWD: SceneEnemy[] = [g('chaser', 40, 'near'), g('chaser', 40), g('brute', 3, 'mid', true), g('brute', 4, 'far', true)];

/** 본부 지원 여섯 장 (19 문서 4절)과 실내 한 장. 누적 레벨 7이라 스킬이 3단계다 */
const SPECIALTY_CARDS: SandboxScenario[] = SQUAD_SPECIALTIES.map((s, i) => ({
  id: `squad-${s.id}`,
  lab: 'ground',
  group: 'squad',
  name: `${s.name} 분대 — ${s.skill.name}`,
  line: `${s.line}. ${s.skill.when} "${s.skill.name}"${josa(s.skill.name, '이')} 저절로 나가고, 준비되면 F 키나 단추로 먼저 부른다.`,
  watch: ['무전, 바닥 예고, 본 효과, 흔적의 순서로 보이는지', 'F 키와 왼쪽 아래 단추로 먼저 부를 수 있고 남은 시간이 보이는지', '시험 규칙에서 분대 누적 레벨을 1·4·7로 바꾸면 스킬이 자라는지'],
  apply: (c) => ground(c, `squad-${s.id}`, {
    place: CARD_PLACES[i], squad: midSquad(s.id === 'breach' || s.id === 'frost' ? 'conventional' : 'laser'), mission: 'general:eliminate', chapter: 3, difficulty: 2, threat: 4, shift: true, hpCells: true,
    specialty: s.id, squadGrade: 7, scene: { startSec: 60, enemies: s.id === 'breach' || s.id === 'frost' ? PRESS_CROWD : SKILL_CROWD },
  }),
}));

/** 병과 카드 (19 문서 2절): 병과와 갈래마다 한 장. 그 갈래만 고른 소령 하나와 병장 셋이 싸운다 */
const CLASS_CARDS: SandboxScenario[] = COMBAT_CLASSES.flatMap((classId, i) =>
  ([0, 1] as const).map((line): SandboxScenario => {
    const picks = ([2, 3, 4, 5, 6, 7] as RankIndex[]).flatMap((r) => abilityOptions(classId, r).filter((a) => a.line === line));
    const id = `class-${classId}-${line}`;
    return {
      id,
      lab: 'ground',
      group: 'classes',
      name: `${CLASS_NAMES[classId]} — ${CLASS_LINES[classId][line]}`,
      line: `${abilityOptions(classId, 1)[0].name}. 이 갈래로 ${picks.map((a) => a.name).join(', ')}까지 고른 소령이다.`,
      watch: ['이 병과가 무엇을 하는지 바로 보이는지', '같은 병과의 다른 갈래와 싸우는 방법이 달라지는지', '능력을 하나씩 바꿔 끼우면 차이가 보이는지'],
      apply: (c) => ground(c, id, {
        place: CARD_PLACES[(i * 2 + line) % CARD_PLACES.length], squad: classSquad(classId, picks.map((a) => a.id)), mission: 'general:eliminate', chapter: 3, difficulty: 2, threat: 4, shift: true, hpCells: true,
        scene: { startSec: 60, enemies: [...SKILL_CROWD, g('spitter', 6, 'far')] },
      }),
    };
  }),
);

/** 시험할 소령 하나와 다른 병과의 병장 셋 */
function classSquad(classId: CombatClassId, picks: string[]): SandboxSoldierConfig[] {
  const others = midSquad('laser').filter((s) => s.classId !== classId).slice(0, 3);
  return [soldier(classId, 7, 'laser', { armor: 'armor_alloy', picks }), ...others];
}
/** 실내의 본부 지원: 하늘에서 오는 지원이 드론으로 바뀐다 */
const SPECIALTY_INDOOR_CARD: SandboxScenario = {
  id: 'squad-indoor',
  lab: 'ground',
  group: 'squad',
  name: '실내의 본부 지원 — 공중 폭격',
  line: '비행체 안에서는 공격기 대신 폭격 드론이 문을 뚫고 들어온다. 시험 규칙에서 분대 특기를 바꾸면 다른 지원도 실내 모습으로 볼 수 있다.',
  watch: ['지원이 벽을 뚫고 터지지 않는지', '좁은 곳에서 분대가 가려지지 않는지', '특기를 바꿔도 실내에 어울리는 모습인지'],
  apply: (c) => ground(c, 'squad-indoor', {
    squad: midSquad('laser'), mission: 'general:eliminate', chapter: 3, difficulty: 2, threat: 4, shift: true, hpCells: true, interior: 'ship',
    specialty: 'storm', squadGrade: 7, scene: { startSec: 30, enemies: [g('chaser', 40, 'mid'), g('chaser', 60, 'far'), g('brute', 2, 'far', true)] },
  }),
};

/** 그 명령을 내리는 대위와 병장 셋. 분대장이 쓰러지면 병장이 이어받는다 */
function commandSquad(o: CommandOrderDef): SandboxSoldierConfig[] {
  const [assault, heavy, sniper, support] = midSquad('laser');
  const captain = (classId: ClassId, augments?: SandboxSoldierConfig['augments']): SandboxSoldierConfig => soldier(classId, 6, 'laser', { armor: 'armor_alloy', ...(augments ? { augments } : {}) });
  switch (o.role) {
    case 'assault': return [captain('assault'), heavy, sniper, support];
    case 'infantry': return [captain('infantry'), heavy, sniper, support];
    case 'rocketeer': return [captain('rocketeer'), assault, sniper, support];
    case 'engineer': return [captain('engineer'), assault, heavy, support];
    case 'heavy': return [captain('heavy'), assault, sniper, support];
    case 'sniper': return [captain('sniper'), assault, heavy, support];
    case 'support': return [captain('support'), assault, heavy, sniper];
    case 'mech': return [captain('assault', { mech: { tier: 2, picks: ['mech_charge_punch', 'mech_grenade'] } }), heavy, sniper, support];
    case 'psi': return [captain('support', { psi: { tier: 3, picks: ['psi_dread', 'psi_dominate'] } }), assault, heavy, sniper];
  }
}

/** 지휘 명령 아홉 장 (18 문서 4절). "버텨라"는 분대가 위태로워야 나가므로 체력을 깎고 시작한다 */
const COMMAND_CARDS: SandboxScenario[] = COMMAND_ORDER_LIST.map((o, i) => ({
  id: `command-${o.role}`,
  lab: 'ground',
  group: 'command',
  name: `${{ ...CLASS_NAMES, mech: '기갑병', psi: '감응병' }[o.role]} 대위 — ${o.name}`,
  line: `${o.when} 명령을 내린다. ${o.text}.`,
  watch: ['누가 어떤 명령을 내렸는지 보이는지', '명령이 걸린 몇 초 동안 분대가 달라지는지', '분대장이 쓰러지면 병장이 지휘를 이어받는지'],
  apply: (c) => ground(c, `command-${o.role}`, {
    place: CARD_PLACES[(i + 3) % CARD_PLACES.length], squad: commandSquad(o), mission: 'general:eliminate', chapter: 3, difficulty: 2, threat: 4, shift: true, hpCells: true,
    commandOrders: true, scene: { startSec: 60, hp: o.role === 'support' ? 34 : 100, enemies: o.role === 'support' ? PRESS_CROWD : o.role === 'sniper' ? ELITE_CROWD : SKILL_CROWD },
  }),
}));

export const SANDBOX_SCENARIOS: readonly SandboxScenario[] = [
  ...CLASS_CARDS,
  ...SPECIALTY_CARDS,
  SPECIALTY_INDOOR_CARD,
  ...COMMAND_CARDS,
  // ─── 뱀서 전환 (결정 79): 설정에서 끄면 같은 상황을 지금 방식으로 한다 ───
  {
    id: 'shift-first',
    lab: 'ground',
    group: 'shift',
    name: '뱀서 전환 — 첫 작전',
    line: '신병 네 명이 처음부터 끝까지. 약한 무리가 많이 오고, 잡을수록 분대 레벨이 오른다. 시드를 바꾸면 전술 후보가 달라진다.',
    watch: ['뒤로 갈수록 쓸어버리는 느낌이 나는지', '전술을 고르는 횟수가 알맞고 전투가 자주 끊기지 않는지', '설정에서 끄고 같은 상황을 해 보면 어느 쪽이 나은지'],
    apply: (c) => ground(c, 'shift-first', { squad: [soldier('rookie', 0, 'conventional'), soldier('rookie', 0, 'conventional'), soldier('rookie', 0, 'conventional'), soldier('rookie', 0, 'conventional')], mission: storyMissionIds()[0], chapter: 1, threat: 1, shift: true }),
  },
  {
    id: 'shift-month3',
    lab: 'ground',
    group: 'shift',
    name: '뱀서 전환 — 3개월 차',
    line: '병장 네 명과 레이저. 무리 사이로 갑주 돌격체와 정예가 섞여 온다.',
    watch: ['위험한 적이 무리에 묻히지 않고 보이는지', '조각을 주우러 움직이게 되는지', '마음에 드는 전술과 쓸모없는 전술'],
    apply: (c) => ground(c, 'shift-month3', { place: 'suburb', squad: midSquad('laser'), mission: 'general:eliminate', chapter: 3, difficulty: 2, threat: 4, shift: true }),
  },
  {
    id: 'shift-late',
    lab: 'ground',
    group: 'shift',
    name: '뱀서 전환 — 후반',
    line: '여섯 명 분대가 수백 마리를 상대한다. 가장 많은 적을 볼 수 있다.',
    watch: ['적이 가장 많을 때 화면이 끊기지 않는지', '분대가 어디 있는지 놓치지 않는지', '후반에도 전술이 힘이 되는지'],
    apply: (c) => ground(c, 'shift-late', { place: 'downtown', squad: lateSquad(), mission: 'general:eliminate', chapter: 6, difficulty: 3, threat: 7, shift: true }),
  },
  {
    id: 'shift-sweep',
    lab: 'ground',
    group: 'shift',
    name: '지상전 성장 — 화력 지원',
    line: '3분 20초, 분대 레벨 18. 박격포·유도 미사일·무장 드론·기총 소사가 최고 단계이고, 짝 강화 셋으로 모두 진화해 있다.',
    watch: ['화면이 쓸려 나가는 느낌이 나는지', '네 가지가 때리는 모양이 서로 다른지', '효과가 많아도 분대와 적의 공격 예고가 보이는지'],
    apply: (c) => ground(c, 'shift-sweep', {
      place: 'farmland', squad: lateSquad(), mission: 'general:eliminate', chapter: 6, difficulty: 3, threat: 7, shift: true, hpCells: true,
      scene: { startSec: 200, squadLevel: 18, tactics: [...full('barrage'), ...full('seekers'), ...full('arcBolt'), ...full('escortDrone'), 'chainBlast', 'gearCycle', 'fireRate'], enemies: SWARM },
    }),
  },
  {
    id: 'shift-sweep-fire',
    lab: 'ground',
    group: 'shift',
    name: '지상전 성장 — 불과 연막',
    line: '같은 3분 20초에 소이탄·충격 수류탄·미끼 신호기·최루 연막이 최고 단계로 진화해 있고, 지뢰와 지향성 폭약도 있다.',
    watch: ['타는 바닥과 연막 속에서도 단단한 적이 보이는지', '미끼 신호기에 적이 몰리는 것이 보이는지', '위 카드와 비교해 어느 쪽이 더 재미있는지'],
    apply: (c) => ground(c, 'shift-sweep-fire', {
      place: 'forest', squad: lateSquad(), mission: 'general:eliminate', chapter: 6, difficulty: 3, threat: 7, shift: true, hpCells: true,
      scene: { startSec: 200, squadLevel: 18, tactics: [...full('flameRing'), ...full('shockwave'), ...full('gravityWell'), ...full('cryoField'), 'mineTrail', 'lanceBeam', 'mobility', 'fieldAid', 'recovery', 'gearCycle'], enemies: SWARM },
    }),
  },
  {
    id: 'shift-evolve',
    lab: 'ground',
    group: 'shift',
    name: '지상전 성장 — 진화 직전',
    line: '분대 레벨 8, 1분. 박격포와 저격 지원이 최고 단계이고 강화는 없다. 짝 강화를 고르면 진화한다.',
    watch: ['고르는 창에서 지원 화기와 강화가 한눈에 나뉘는지', '진화의 짝을 그림만 보고 알 수 있는지', '진화한 순간 달라진 것이 느껴지는지'],
    apply: (c) => ground(c, 'shift-evolve', {
      place: 'suburb', squad: midSquad('laser'), mission: 'general:eliminate', chapter: 3, difficulty: 2, threat: 4, shift: true, hpCells: true,
      scene: { startSec: 60, squadLevel: 8, tactics: [...full('barrage'), ...full('jointFire'), 'seekers', 'mineTrail'], enemies: SWARM },
    }),
  },
  {
    id: 'shift-supplies',
    lab: 'ground',
    group: 'shift',
    name: '지상전 성장 — 맵에서 줍는 물건',
    line: '회수 신호기·응급 키트·탄약 상자·무전기와 부술 수 있는 군용 물건이 둘레에 있고, 보급 상자가 내려오고 있다. 분대는 다친 채 시작한다.',
    watch: ['무엇을 주웠는지 바로 아는지', '미니맵과 화면 가장자리를 보고 찾아갈 수 있는지', '조각이 빨려 오고 상자가 열리는 순간이 시원한지'],
    apply: (c) => ground(c, 'shift-supplies', {
      place: 'downtown', squad: midSquad('laser'), mission: 'general:eliminate', chapter: 3, difficulty: 2, threat: 4, shift: true, hpCells: true,
      scene: { startSec: 60, squadLevel: 8, tactics: [...full('barrage'), 'seekers', 'fireRate'], hp: 50, enemies: SWARM, supplies: true },
    }),
  },
  {
    id: 'shift-enhanced',
    lab: 'ground',
    group: 'shift',
    name: '뱀서 전환 — 강화 병사 분대',
    line: '기갑병, 감응병 둘, 유전자 강화 대원 셋이 후반의 무리를 상대한다.',
    watch: ['기갑병이 무리를 받아 내는 동안 나머지가 안전한지', '감응 능력이 많은 적에게 쓸모 있는지', '강화와 전술이 겹쳐 너무 쉬워지지 않는지'],
    apply: (c) => ground(c, 'shift-enhanced', { place: 'industrial', squad: enhancedSquad(), mission: 'general:eliminate', chapter: 6, difficulty: 3, threat: 7, shift: true }),
  },
  {
    id: 'shift-gadgets',
    lab: 'ground',
    group: 'shift',
    name: '뱀서 전환 — 폭탄과 섬광탄',
    line: '무리에 둘러싸인 채 시작한다. 수류탄·투척탄·섬광탄·연막탄을 쿨타임마다 마음껏 쓴다. Q 는 폭탄, E 는 섬광탄과 연막탄.',
    watch: ['수류탄이 가는 길을 열어 주는지', '섬광탄에 적이 멈추고 공격 예고가 끊기는지', '연막에서 무리가 분대를 놓치고 헤매는 것이 보이는지'],
    apply: (c) =>
      ground(c, 'shift-gadgets', {
        place: 'suburb',
        squad: [
          soldier('assault', 3, 'laser', { items: ['grenade', 'flashbang'] }),
          soldier('heavy', 3, 'laser', { items: ['grenade', 'alien_grenade'] }),
          soldier('sniper', 3, 'laser', { items: ['stealth_smoke', 'grenade'] }),
          soldier('support', 3, 'laser', { items: ['flashbang', 'medkit'] }),
        ],
        mission: 'general:eliminate',
        chapter: 3,
        difficulty: 2,
        threat: 4,
        shift: true,
        scene: { startSec: 120, enemies: [g('chaser', 60, 'near'), g('chaser', 60), g('runner', 30), g('brute', 5), g('spitter', 4)] },
      }),
  },
  {
    id: 'shift-gear',
    lab: 'ground',
    group: 'shift',
    name: '뱀서 전환 — 방어 장비',
    line: '들고만 있어도 도는 장비와 바닥에 놓는 장비를 모두 들었다. 보호막·드론·갑판은 저절로 움직이고, 장갑판은 E, 감지기는 숫자 키로 쓴다.',
    watch: ['육각 보호막이 한 번을 막고 45초 뒤 다시 차는지', '장갑판이 무리와 탄을 막는 동안 숨을 돌릴 수 있는지', '드론이 고칠 때와 갑판이 막을 때가 눈에 띄는지'],
    apply: (c) =>
      ground(c, 'shift-gear', {
        place: 'research',
        squad: [
          soldier('assault', 4, 'laser', { items: ['impact_plate', 'personal_shield'] }),
          soldier('heavy', 4, 'laser', { items: ['deploy_plate', 'toxin_liner'] }),
          soldier('sniper', 4, 'laser', { items: ['mimic_sensor', 'rebreather'] }),
          soldier('support', 4, 'laser', { items: ['repair_drone', 'deploy_plate'] }),
        ],
        mission: 'general:eliminate',
        chapter: 3,
        difficulty: 2,
        threat: 4,
        shift: true,
        hpCells: true,
        scene: { startSec: 120, enemies: [g('chaser', 60, 'near'), g('chaser', 40), g('brute', 5), g('spitter', 6)] },
      }),
  },
  {
    id: 'gear-shield',
    lab: 'ground',
    group: 'shift',
    name: '뱀서 전환 — 방패',
    line: '돌격병이 방탄 방패, 중화기병이 갑주 방패를 들었다. 사수가 많은 무리가 몰려온다. 1·2번은 앞의 무리를 크게 밀치고, 3번은 가는 쪽으로 튀어 나간다.',
    watch: ['방패를 든 대원이 위협 쪽 앞에 서서 탄을 막는지', '방패가 깨지고 다시 드는 것이 보이는지', '밀친 뒤 앞이 열리는지', '단추가 빛나는 때와 결과 글이 맞는지'],
    apply: (c) =>
      ground(c, 'gear-shield', {
        place: 'suburb',
        squad: [
          soldier('assault', 3, 'laser', { items: ['riot_shield'] }),
          soldier('heavy', 3, 'laser', { items: ['carapace_shield'] }),
          soldier('sniper', 3, 'laser', { items: ['thrust_pack'] }),
          soldier('support', 3, 'laser', { items: ['flashbang'] }),
        ],
        mission: 'general:eliminate',
        chapter: 3,
        difficulty: 2,
        threat: 4,
        shift: true,
        hpCells: true,
        scene: { startSec: 120, enemies: [g('chaser', 50, 'near'), g('chaser', 50), g('brute', 4), g('spitter', 14)] },
      }),
  },
  {
    id: 'gear-brood',
    lab: 'ground',
    group: 'shift',
    name: '뱀서 전환 — 번식 억제제',
    line: '시민을 감염시키는 번식체가 나오는 구조 작전이다. 억제제를 숙주나 시민 쪽에 던지면 감염과 부화가 멈춘다.',
    watch: ['구름 안에서 적이 느려지는지', '구름 안의 숙주가 터지지 않는지', '시민 곁에 던지면 번식체가 닿아도 감염되지 않는지'],
    apply: (c) =>
      ground(c, 'gear-brood', {
        squad: [
          soldier('assault', 4, 'laser', { items: ['brood_inhibitor', 'personal_shield'] }),
          soldier('heavy', 4, 'laser', { items: ['impact_plate', 'frag'] }),
          soldier('sniper', 4, 'laser', { items: ['mind_shield', 'rebreather'] }),
          soldier('support', 4, 'laser', { items: ['brood_inhibitor', 'repair_drone'] }),
        ],
        mission: 'story:ch4-night-of-fear',
        chapter: 4,
        difficulty: 2,
        threat: 3,
        shift: true,
        hpCells: true,
        scene: { startSec: 90, enemies: [g('chaser', 30), g('runner', 10)] },
      }),
  },
  // ─── 위기 상황 ───
  {
    id: 'surrounded',
    lab: 'ground',
    group: 'pressure',
    name: '포위당한 분대',
    line: '3분째, 척후체 30마리가 분대를 둘러쌌고 갑주 돌격체와 사수가 뒤를 받친다.',
    watch: ['대원이 포위를 뚫고 빠져나오는지', '갑주 돌격체가 진형을 깨는지', '사수 탄이 엄폐물에 막히는지'],
    apply: (c) => ground(c, 'surrounded', { place: 'downtown', squad: midSquad(), mission: 'general:eliminate', chapter: 2, threat: 4, scene: { startSec: 180, enemies: [g('chaser', 30, 'near'), g('brute', 4), g('spitter', 6)] } }),
  },
  {
    id: 'boss-final',
    lab: 'ground',
    group: 'pressure',
    name: '보스전 마지막 국면',
    line: '번식 모체가 HP 20%만 남았다. 분대도 HP 60%로 지쳐 있다.',
    watch: ['보스의 마지막 국면 행동', '보스 HP 막대와 처치 뒤 승리 처리', '번식체가 분대를 묶는지'],
    apply: (c) => ground(c, 'boss-final', { squad: lateSquad(), mission: 'story:ch4-night-of-fear', chapter: 4, threat: 3, scene: { startSec: 160, hp: 60, bossHp: 20, enemies: [g('chaser', 12)] } }),
  },
  {
    id: 'extraction-edge',
    lab: 'ground',
    group: 'pressure',
    name: '탈출 직전',
    line: '4분 반, 수송기를 불렀다. HP 40%·탄약 30%로 착륙 지점까지 버텨야 한다.',
    watch: ['수송기가 오는 동안 버티는지', '착륙 지점까지 길을 여는지', '탑승 판정과 남겨진 대원'],
    apply: (c) => ground(c, 'extraction-edge', { place: 'farmland', squad: midSquad(), mission: 'general:eliminate', chapter: 2, threat: 3, scene: { startSec: 270, hp: 40, ammo: 30, extraction: true, enemies: [g('chaser', 24), g('runner', 8, 'far')] } }),
  },
  {
    id: 'extraction-cover',
    lab: 'ground',
    group: 'pressure',
    name: '적 떼 속 탈출 (엄호 사격)',
    line: '무리에 완전히 둘러싸인 채 수송기를 불렀다. 도착 10초 전부터 수송기가 기관포로 착륙 지점까지 길을 연다.',
    watch: ['엄호 사격이 시작되면 착륙 지점 쪽 길이 열리는지', '포화와 먼지 속에서도 분대와 탑승 구역이 보이는지', '탑승하는 동안 달라붙는 적을 떼어 주는지'],
    apply: (c) =>
      ground(c, 'extraction-cover', {
        place: 'research',
        squad: midSquad('laser'),
        mission: 'general:eliminate',
        chapter: 3,
        difficulty: 2,
        threat: 4,
        shift: true,
        hpCells: true,
        scene: { startSec: 240, hp: 70, extraction: true, enemies: [g('chaser', 50, 'near'), g('chaser', 60), g('runner', 40), g('brute', 5), g('spitter', 4, 'far')] },
      }),
  },
  {
    id: 'downed-rescue',
    lab: 'ground',
    group: 'pressure',
    name: '쓰러진 대원 구하기',
    line: '대원 둘이 쓰러졌다. 출혈 시간이 흐르는 동안 적이 다가온다.',
    watch: ['출혈 시간 표시', '쓰러진 대원을 업고 움직이는지', '의무병 응급 처치와 구급 키트'],
    apply: (c) => ground(c, 'downed-rescue', { place: 'industrial', squad: midSquad(), mission: 'general:eliminate', chapter: 1, threat: 2, scene: { startSec: 60, hp: 70, downed: 2, enemies: [g('chaser', 12), g('spitter', 3, 'far')] } }),
  },
  {
    id: 'low-ammo',
    lab: 'ground',
    group: 'pressure',
    name: '탄약 부족',
    line: '탄창이 모두 비었다. 바로 곁에 척후체 20마리.',
    watch: ['모두가 한꺼번에 장전하는 공백', '수류탄과 능력으로 버티는지', '장전 표시'],
    apply: (c) => ground(c, 'low-ammo', { place: 'forest', squad: midSquad(), mission: 'general:eliminate', chapter: 1, threat: 2, scene: { startSec: 90, hp: 80, ammo: 0, enemies: [g('chaser', 20, 'near'), g('brute', 2)] } }),
  },
  {
    id: 'mech-front',
    lab: 'ground',
    group: 'pressure',
    name: '기갑병 시험',
    line: '3단계 슈트를 입은 기갑병이 앞에 서서 몰려오는 무리를 막고, 막은 힘으로 되받아친다.',
    watch: ['막을 때마다 어깨 등이 켜지고 차면 땅을 내리치는지', '돌진 주먹·유탄·기뢰가 저절로 나가는지', '다른 병과와 한눈에 구별되는지'],
    apply: (c) => ground(c, 'mech-front', {
      place: 'suburb',
      squad: [
        soldier('assault', 4, 'pulse', { augments: { mech: { tier: 3, picks: ['mech_charge_punch', 'mech_grenade', 'mech_mines'] } } }),
        soldier('heavy', 4, 'laser', { items: ['grenade'] }),
        soldier('sniper', 4, 'laser', { items: ['scope'] }),
        soldier('support', 4, 'laser', { items: ['medkit'] }),
      ],
      mission: 'general:eliminate', chapter: 3, difficulty: 2, threat: 4, shift: true, hpCells: true, scene: { startSec: 120, enemies: [g('chaser', 40, 'near'), g('chaser', 50), g('brute', 4), g('spitter', 4, 'far')] },
    }),
  },
  {
    id: 'hp-cells',
    lab: 'ground',
    group: 'pressure',
    name: '체력 칸 시험',
    line: '대원 체력이 숫자 대신 칸이다. 한 번 맞으면 1칸, "2칸" 표시가 뜬 공격은 2칸이 닳는다.',
    watch: ['칸이 닳는 순간과 마지막 한 칸이 눈에 띄는지', '맞은 직후 무적과 밀어내기로 빠져나올 수 있는지', '의무병이 칸을 채우고 보호막을 거는지'],
    apply: (c) => ground(c, 'hp-cells', { place: 'research', hpCells: true, squad: midSquad(), mission: 'general:eliminate', chapter: 2, threat: 4, scene: { startSec: 30, enemies: [g('chaser', 14), g('spitter', 2, 'far')] } }),
  },
  {
    id: 'hp-cells-shift',
    lab: 'ground',
    group: 'pressure',
    name: '체력 칸 + 뱀서 전환',
    line: '많은 적과 분대 레벨에 체력 칸을 함께 켠다. 많은 적에게 닿을 때는 막기가 쌓여 칸이 천천히 닳는다.',
    watch: ['많은 적 속에서 3칸이 너무 빨리 닳지 않는지', '레벨이 올라 버틸 힘이 생기는지', '쓰러진 대원을 구할 틈이 있는지'],
    apply: (c) => ground(c, 'hp-cells-shift', { place: 'downtown', hpCells: true, shift: true, squad: midSquad(), mission: 'general:eliminate', chapter: 1, threat: 2 }),
  },
  // ─── 적 조합 ───
  {
    id: 'packs-armor',
    lab: 'ground',
    group: 'enemies',
    name: '무리장과 갑주 돌격체',
    line: '무리장 둘이 무리를 이끌고, 갑주 돌격체 다섯이 함께 밀고 온다.',
    watch: ['무리장을 잡으면 무리가 잠깐 굳는지', '갑주가 HP 절반까지 피해를 덜 받는지', '갑주가 깨지면 빨라지는지'],
    apply: (c) => ground(c, 'packs-armor', { place: 'forest', squad: midSquad(), mission: 'general:eliminate', chapter: 3, threat: 3, scene: { startSec: 120, enemies: [g('packLeader', 2), g('brute', 5)] } }),
  },
  {
    id: 'commander-linker',
    lab: 'ground',
    group: 'enemies',
    name: '지휘 개체와 연결체',
    line: '지휘 개체 곁에 연결체 두 쌍이 붙어 갑주 돌격체를 강화한다.',
    watch: ['연결선이 큰 적을 강화하는지', '연결체를 먼저 끊으면 약해지는지', '지휘 개체 보호막이 다시 차는지'],
    apply: (c) => ground(c, 'commander-linker', { place: 'research', squad: lateSquad(), mission: 'general:eliminate', chapter: 5, threat: 4, scene: { startSec: 120, enemies: [g('commander', 1), g('linker', 2), g('brute', 3)] } }),
  },
  {
    id: 'psi-scatter',
    lab: 'ground',
    group: 'enemies',
    name: '감응병: 흩고 지배한다',
    line: '감응병 하나가 낀 분대에 무리와 정예가 함께 몰려온다. 공포의 파동과 지배를 고른 구성이다.',
    watch: ['정신 파열이 무리를 띄웠다가 내리꽂는지', '무리가 가까이 오면 공포의 파동으로 흩어지는지', '정예와 둘레의 무리가 아군이 되어 싸우는지'],
    apply: (c) => ground(c, 'psi-scatter', { place: 'suburb', squad: psiSquad(['psi_dread', 'psi_dominate']), mission: 'general:eliminate', chapter: 3, difficulty: 2, threat: 4, shift: true, hpCells: true, scene: { startSec: 120, enemies: [g('brute', 2, 'mid', true), g('chaser', 60), g('runner', 30, 'far'), g('spitter', 3)] } }),
  },
  {
    id: 'psi-shelter',
    lab: 'ground',
    group: 'enemies',
    name: '감응병: 버티고 막는다',
    line: '사수가 여러 방향에서 쏘고 척후체가 곁에 붙었다. 용기의 파동과 방어 구역을 고른 구성이다.',
    watch: ['돔이 밖에서 온 탄과 걸어오는 무리를 막는지', '돔 안에서 버틸지 옮길지', '붙은 적이 용기의 파동에 밀려나는지'],
    apply: (c) => ground(c, 'psi-shelter', { place: 'farmland', squad: psiSquad(['psi_courage', 'psi_ward']), mission: 'general:eliminate', chapter: 3, difficulty: 2, threat: 4, shift: true, hpCells: true, scene: { startSec: 120, enemies: [g('spitter', 10), g('chaser', 40, 'near'), g('chaser', 40), g('brute', 2)] } }),
  },
  {
    id: 'gene-endure',
    lab: 'ground',
    group: 'enemies',
    name: '유전자 강화: 버티는 몸',
    line: '네 명 모두 예비 심장과 재생 골수를 가졌다. 체력이 낮은 채 무리 한가운데서 시작한다.',
    watch: ['쓰러진 대원이 8초 뒤 스스로 일어나는지', '맞지 않는 동안 체력이 천천히 차는지', '두 번째로 쓰러지면 일어나지 않는지'],
    apply: (c) => ground(c, 'gene-endure', {
      place: 'suburb',
      squad: midSquad().map((s) => normalizeSoldier({ ...s, augments: geneConfig('second_heart', 'marrow_legs', 'sensing_skin') })),
      mission: 'general:eliminate', chapter: 3, threat: 3, scene: { startSec: 120, hp: 35, enemies: [g('chaser', 24, 'near'), g('spitter', 5), g('brute', 2)] },
    }),
  },
  {
    id: 'gene-hunt',
    lab: 'ground',
    group: 'enemies',
    name: '유전자 강화: 사냥하는 눈',
    line: '원시 망막과 투쟁 분비샘, 보호색 피부를 가진 분대가 멀리서 오는 무리를 맞는다.',
    watch: ['먼 적에게 네 번째 탄마다 큰 피해가 나는지', '15명을 처치할 때마다 주변 대원의 피해가 오르는지', '멈춰 선 대원 대신 움직이는 대원을 노리는지'],
    apply: (c) => ground(c, 'gene-hunt', {
      place: 'farmland',
      squad: midSquad('laser').map((s) => normalizeSoldier({ ...s, augments: geneConfig('far_eye', 'battle_rush', 'camo_skin') })),
      mission: 'general:eliminate', chapter: 3, threat: 3, scene: { startSec: 120, enemies: [g('chaser', 30, 'far'), g('spitter', 4, 'far'), g('brute', 3, 'far')] },
    }),
  },
  {
    id: 'rival-cell',
    lab: 'ground',
    group: 'rival',
    name: '응답회 한 조',
    line: '외계 무리 없이 인간 적 응답회의 침투원 네 명과 맞선다.',
    watch: ['둘이 쏘는 동안 나머지가 자리를 옮기는지', '한 대원에게 모이는 집중 사격을 보고 피할 수 있는지', '절반이 쓰러지면 달아나는지'],
    apply: (c) => ground(c, 'rival-cell', { place: 'suburb', squad: midSquad(), mission: 'general:recover', chapter: 2, threat: 2, rival: '0', rivalTeam: 'agents' }),
  },
  {
    id: 'rival-mixed',
    lab: 'ground',
    group: 'rival',
    name: '응답회 섞인 조',
    line: '조장이 방패수, 제압수, 관측 사수, 응급수를 이끌고 외계 무리와 함께 온다.',
    watch: ['방패수 앞쪽에서 총알이 막히는지', '제압수의 부채꼴과 관측 사수의 조준선을 피할 수 있는지', '응급수를 먼저 쓰러뜨리면 치료가 끊기는지'],
    apply: (c) => ground(c, 'rival-mixed', { place: 'industrial', squad: midSquad(), mission: 'general:recover', chapter: 2, threat: 2, rival: '40', rivalTeam: 'mixed' }),
  },
  {
    id: 'rival-beacons',
    lab: 'ground',
    group: 'rival',
    name: '유인 신호기 부수기',
    line: '신호기 세 개가 외계 무리를 부른다. 부순 쪽의 무리는 끊긴다.',
    watch: ['신호기를 부수면 그쪽 무리가 끊기는지', '신호기부터 부술지 사람부터 잡을지 고민되는지', '모두 끄면 전장이 조용해지는지'],
    apply: (c) => ground(c, 'rival-beacons', { place: 'research', squad: midSquad(), mission: 'general:recover', chapter: 2, threat: 2, rival: '40', rivalTeam: 'mixed', rivalBeacons: 3 }),
  },
  {
    id: 'covert-extract',
    lab: 'ground',
    group: 'rival',
    name: '비밀 작전: 자료 빼내기',
    line: '숨은 요원과 만나 신호기 두 곳에서 자료를 빼고 함께 탈출한다.',
    watch: ['90초 안에 요원에게 닿는지', '요원이 신호기 곁에 있을 때만 진행되는지', '탈출할 때 마지막 조가 요원을 노리는지'],
    apply: (c) => ground(c, 'covert-extract', { squad: midSquad(), mission: 'covert:extract', chapter: 2, threat: 2 }),
  },
  {
    id: 'covert-defend',
    lab: 'ground',
    group: 'rival',
    name: '비밀 작전: 자료 지키기',
    line: '중계 장치를 되찾으러 오는 응답회 세 조를 막는다.',
    watch: ['장치 곁을 비우면 빼앗기는지', '첫 장치를 잃으면 예비 장치로 옮겨 가는지', '요원이 쓰러져도 전송이 이어지는지'],
    apply: (c) => ground(c, 'covert-defend', { squad: midSquad(), mission: 'covert:defend', chapter: 2, threat: 2 }),
  },
  {
    id: 'covert-base',
    lab: 'ground',
    group: 'rival',
    name: '비밀 작전: 본부 습격',
    line: '신호기 둘을 끄고 기록실을 지나 수신실의 수석 응답자를 제압한다.',
    watch: ['바깥 신호기부터 끄게 되는지', '수석 응답자가 신호기를 켰을 때와 껐을 때의 차이', '정예 조가 물러나지 않고 버티는지'],
    apply: (c) => ground(c, 'covert-base', { squad: midSquad(), mission: 'covert:base', chapter: 3, threat: 3 }),
  },
  // ─── 새 임무 ───
  {
    id: 'mission-destroy',
    lab: 'ground',
    group: 'missions',
    name: '거점 파괴',
    line: '외계 구조물을 모두 부순다. 보스·연결체 없는 전용 작전.',
    watch: ['구조물 위치 안내', '구조물을 부술 때 몰려오는 적', '모두 부순 뒤 탈출'],
    apply: (c) => ground(c, 'mission-destroy', { place: 'farmland', squad: midSquad(), mission: 'general:destroy', chapter: 2, threat: 2 }),
  },
  {
    id: 'mission-defuse',
    lab: 'ground',
    group: 'missions',
    name: '확산 저지',
    line: '줄어드는 시간 안에 전원 장치 셋을 끄고 본체를 멈춘다.',
    watch: ['확산 시계', '장치를 끄는 동안 서 있어야 하는 시간', '본체가 멈추는 순간'],
    apply: (c) => ground(c, 'mission-defuse', { place: 'research', squad: midSquad(), mission: 'general:defuse', chapter: 2, threat: 2 }),
  },
  {
    id: 'mission-escort',
    lab: 'ground',
    group: 'missions',
    name: '호송',
    line: '스스로 가는 차량을 지키고 막힌 길을 치운다.',
    watch: ['차량이 멈추는 곳', '막힌 길을 치우는 방법', '차량 HP'],
    apply: (c) => ground(c, 'mission-escort', { place: 'suburb', squad: midSquad(), mission: 'general:escort', chapter: 2, threat: 2 }),
  },
  {
    id: 'mission-rescue',
    lab: 'ground',
    group: 'missions',
    name: '구조',
    line: '생존자를 찾아 수송기에 태운다. 일부만 태우고 떠날 수도 있다.',
    watch: ['숨은 곳에서 나와 따라오는지', '수송기에 실제로 탄 사람만 구조로 세는지', '일부만 태우고 떠나기'],
    apply: (c) => ground(c, 'mission-rescue', { place: 'downtown', squad: midSquad(), mission: 'general:rescue', chapter: 2, threat: 2 }),
  },
  {
    id: 'rescue-escort',
    lab: 'ground',
    group: 'missions',
    name: '시민 호위',
    line: '시민 셋이 이미 따라온다. 적과 사수가 몰려온다. 두 번 맞은 시민은 죽는다.',
    watch: ['한 줄로 따라오고, 멈추면 대원들 사이로 모이는지', '맞으면 다치고 더 맞으면 쓰러지는지', '무전과 화면 위의 사람 표시가 바뀌는지', '수송기에 올라타는지'],
    apply: (c) => ground(c, 'rescue-escort', { place: 'downtown', squad: midSquad(), mission: 'general:rescue', chapter: 2, threat: 5, scene: { startSec: 40, escorting: 3, enemies: [g('chaser', 24), g('runner', 10), g('spitter', 8)] } }),
  },
  {
    id: 'mission-capture',
    lab: 'ground',
    group: 'missions',
    name: '포획',
    line: '50초째, 곧 나타날 표적 외계체를 죽이지 않고 제압해 붙잡는다.',
    watch: ['적 떼 속에서도 대원 절반이 표적을 겨누는지', '보호막이 깨지면 무리가 밀려나는지', '세게 쏴도 죽지 않고 무력화되는지', '붙잡은 뒤 탈출'],
    apply: (c) => ground(c, 'mission-capture', { place: 'forest', squad: midSquad(), mission: 'general:capture', chapter: 2, threat: 2, shift: true, scene: { startSec: 50 } }), // 표적은 1분에 나온다 (기다리지 않게)
  },
  {
    id: 'mission-recover',
    lab: 'ground',
    group: 'missions',
    name: '회수',
    line: '흩어진 조각을 모아 수송기 도착을 기다린다.',
    watch: ['조각 방향 안내', '모으는 동안의 적 압박', '수송기 도착 시각'],
    apply: (c) => ground(c, 'mission-recover', { place: 'industrial', squad: midSquad(), mission: 'general:recover', chapter: 2, threat: 2 }),
  },
  {
    id: 'bystander-street',
    lab: 'ground',
    group: 'missions',
    name: '일반인이 있는 거리',
    line: '도심에서 사람들이 외계인에게 쫓겨 달아난다. 구해도 보상이 없고 잃어도 불이익이 없다.',
    watch: ['달리고, 웅크리고, 넘어지는 사람이 구별되는지', '곁에 가면 용기를 얻어 빠져나가는지', '전장이 살아 있는 느낌인지, 싸움에 방해가 되는지'],
    apply: (c) => ground(c, 'bystander-street', { place: 'downtown', bystanders: true, squad: midSquad(), mission: 'general:eliminate', chapter: 2, threat: 3, scene: { startSec: 20, enemies: [g('chaser', 14), g('runner', 6)] } }),
  },
  {
    id: 'mission-raid',
    lab: 'ground',
    group: 'missions',
    name: '비행체 돌입',
    line: '내려앉은 비행체 안. 제어반 둘을 끄고 조종실의 지휘 개체를 쓰러뜨린 뒤 착륙장으로 나온다.',
    watch: ['제어반에 머무는 동안 환기구에서 나오는 경비', '격문이 열리는 순간', '지휘 개체가 조종실에 들어가기 전까지 자리를 지키는지'],
    // 맵은 작전이 스스로 고른다 (결정 61·62). "맵" 설정은 야외 그대로 둔다
    apply: (c) => ground(c, 'mission-raid', { squad: midSquad(), mission: 'general:raid', chapter: 2, threat: 2 }),
  },
  // ─── 비행체가 떨어진 세 전장 (19 문서 12절, 결정 120). "격추한 비행체" 설정으로 등급을 바꾸면 맵이 달라진다 ───
  {
    id: 'wreck-debris',
    lab: 'ground',
    group: 'missions',
    name: '잔해 지대',
    line: '미사일로 터뜨린 포획선. 조각이 한 방향으로 길게 흩어졌다. 아홉 개 중 다섯 개면 떠날 수 있다.',
    watch: ['큰 토막과 불 자국이 이어지는 방향', '큰 토막 뒤에서 적탄이 막히는지', '먼 조각까지 거둘지 고르는 재미'],
    apply: (c) => ground(c, 'wreck-debris', { squad: midSquad(), mission: 'debris', ufoClass: 'abductor', chapter: 2, threat: 3 }),
  },
  {
    id: 'wreck-crash',
    lab: 'ground',
    group: 'missions',
    name: '추락 현장',
    line: '포로 떨어뜨린 수송선. 긴 고랑 끝에 부서진 선체가 박혀 있다. 부품은 선체 둘레와 고랑에 있다.',
    watch: ['선체가 화면에 크게 보이는지', '선체를 끼고 적탄을 피하는 맛', '적이 선체를 돌아서 오는지'],
    apply: (c) => ground(c, 'wreck-crash', { squad: midSquad(), mission: 'crash', ufoClass: 'transport', chapter: 3, threat: 4 }),
  },
  {
    id: 'wreck-landing',
    lab: 'ground',
    group: 'missions',
    name: '불시착한 비행체',
    line: '온전하게 내려앉은 포획선. 바깥 경비를 뚫고 출입구를 연 뒤, 안에서 제어반을 끄고 지휘 개체를 쓰러뜨린다.',
    watch: ['바깥에서 안으로 걸어 들어가는 느낌', '선체 모양과 안의 방이 맞는지', '좁은 안에서 몰리는 정도'],
    apply: (c) => ground(c, 'wreck-landing', { squad: midSquad(), mission: 'grounded', ufoClass: 'abductor', chapter: 3, threat: 3 }),
  },
  // ─── 기지 방어전 (결정 65, 계획 13): 표본 기지에서 싸운다. 시드가 노려지는 시설을 정한다 ───
  {
    id: 'defend-room',
    lab: 'ground',
    group: 'defense',
    name: '방 하나 지키기',
    line: '지휘실 벽이 뚫린다. 장치를 90초 동안 지킨다. 가장 짧은 시험.',
    watch: ['적이 물결로 몰려올 때 버틸 만한지', '40초에 도착하는 대기조가 도움이 되는지', '아군과 분대가 한눈에 구별되는지'],
    apply: (c) => defense(c, 'defend-room'),
  },
  {
    id: 'defend-base',
    lab: 'ground',
    group: 'defense',
    name: '기지 방어 — 처음부터',
    line: '지하 2층 기지. 격납고 → 시설 두 곳 → 지휘실, 침공 대장까지 약 6분.',
    watch: ['아군이 버티는 방과 내가 갈 방을 고르는 재미', '적의 수와 문·통로의 밀도', '쓰러진 아군을 일으키러 갈 만한지'],
    apply: (c) => defense(c, 'defend-base'),
  },
  {
    id: 'defend-final',
    lab: 'ground',
    group: 'defense',
    name: '지휘실 마지막 방어',
    line: '3막부터 시작. 지휘실 세 방향이 뚫리고 45초 뒤 침공 대장이 온다.',
    watch: ['침입 지점 세 곳을 막는 자리', '침공 대장이 장치로 가는지', '대장을 쓰러뜨리면 바로 이기는지'],
    apply: (c) => defense(c, 'defend-base', { startSec: 232, hp: 80 }, 'defend-final'),
  },
  {
    id: 'defend-deep',
    lab: 'ground',
    group: 'defense',
    name: '깊은 기지 방어',
    line: '지하 4층까지 지은 기지. 시설까지 가는 길이 멀다.',
    watch: ['먼 시설까지 제때 닿는지', '구역 지도와 화살표만 보고 길을 찾는지', '한 곳을 포기해도 되는지'],
    apply: (c) => defense(c, 'defend-deep'),
  },
  // ─── 공중전 ───
  {
    id: 'air-warship',
    lab: 'air',
    group: 'air',
    name: '전투함 요격',
    line: '상위 요격기 한 대로 전투함에 붙는다. 포탑과 적 미사일이 거세다.',
    watch: ['적 미사일 회피와 플레어', '포탑 부위를 먼저 부수는지', '교전 → 격화 → 최후 단계 전환'],
    apply: (c) => air(c, 'air-warship', { hullType: 'interceptor-adv', weaponPart: 'air-laser', missilePart: 'air-missile', moduleParts: ['mod-plating', 'mod-fcs'], wing: [], ufoClass: 'warship', alienStage: 4 }),
  },
  {
    id: 'air-warship-final',
    lab: 'air',
    group: 'air',
    name: '전투함 마지막 단계',
    line: '전투함 HP 25%, 내 기체 내구 50%. 최후 단계 패턴부터 본다.',
    watch: ['최후 단계(33% 아래) 공격 패턴', '내구가 낮을 때의 회피 여유', '격추 연출과 결과'],
    apply: (c) => air(c, 'air-warship-final', { hullType: 'interceptor-adv', weaponPart: 'air-laser', missilePart: 'air-missile', moduleParts: ['mod-plating', 'mod-fcs'], wing: [], ufoClass: 'warship', alienStage: 4, scene: { bossHp: 25, hull: 50 } }),
  },
  {
    id: 'air-squadron',
    lab: 'air',
    group: 'air',
    name: '편대전',
    line: '요격기 3기 편대로 지휘함을 친다. 편대 명령을 바꿔 가며 본다.',
    watch: ['편대 명령 1 집중 / 2 호위기 / 3 방어', '동료 기체의 기여 비율', '편대장이 격추되면 조종이 넘어가는지'],
    apply: (c) =>
      air(c, 'air-squadron', {
        hullType: 'interceptor-adv',
        weaponPart: 'air-laser',
        missilePart: 'air-missile-heavy',
        moduleParts: ['mod-fcs'],
        wing: [
          { weaponPart: 'air-cannon', missilePart: 'air-missile-multi', skills: { aim: 5, maneuver: 5, composure: 5 } },
          { weaponPart: 'air-pulse', missilePart: 'air-missile', skills: { aim: 5, maneuver: 5, composure: 5 } },
        ],
        ufoClass: 'command',
        alienStage: 6,
      }),
  },
  // ─── 준비 중 ───
  {
    id: 'indoor',
    lab: 'ground',
    group: 'indoor',
    name: '실내전 (시험)',
    line: '내려앉은 비행체 안. 벽과 문 너머에서 적이 길을 찾아온다. 모두 잡으면 끝.',
    watch: ['대원이 벽·문에 끼는지', '적이 길을 찾아오는지', '총알이 벽에 막히는지', '화면 밖으로 끊기지 않는지'],
    apply: (c) =>
      ground(c, 'indoor', { squad: midSquad(), mission: 'general:eliminate', chapter: 2, threat: 2, interior: 'ship', scene: { enemies: [g('chaser', 14, 'far'), g('brute', 3, 'far'), g('spitter', 4, 'far')], clearToWin: true } }),
  },
];

export function findScenario(id: string | null): SandboxScenario | undefined {
  return id ? SANDBOX_SCENARIOS.find((s) => s.id === id) : undefined;
}
