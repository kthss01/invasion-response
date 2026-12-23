// 테스트 모드 상황 카드 (결정 75): 바로 해 볼 수 있는 상황 묶음. 카드마다 한 줄 설명과 "무엇을 봐야 하는지"를 둔다.
// 카드는 설정 전체(지상 또는 공중)를 정하고, 도중 시작 상황(scene)을 함께 넣는다. 보조 기능(무적·배속)은 그대로 둔다.
// 분대·적 수·시각은 [잠정] 시험용 값이다.
import { CLASS_DEFAULT_GUN, type ClassId, type RankIndex, type WeaponTier } from '../squad/contract';
import { defaultConfig, defaultSoldier, normalizeAir, normalizeConfig, normalizeGround, normalizeSoldier, type SandboxConfig, type SandboxSoldierConfig } from './config';
import { defaultAirScene, defaultScene, type SandboxScene, type SceneEnemy } from './scenes';

export interface SandboxScenario {
  id: string;
  lab: 'ground' | 'air';
  /** 묶음 (카드 줄 제목) */
  group: 'pressure' | 'enemies' | 'missions' | 'indoor' | 'air' | 'soon';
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
  pressure: '위기 상황',
  enemies: '적 조합',
  missions: '새 임무',
  indoor: '실내전 (결정 70)',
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

/** 후반 분대 6명 (계급 5, 레이저) */
function lateSquad(): SandboxSoldierConfig[] {
  return [
    soldier('assault', 5, 'laser', { armor: 'armor_alloy', items: ['grenade'] }),
    soldier('heavy', 5, 'laser', { armor: 'armor_alloy', items: ['grenade'] }),
    soldier('sniper', 5, 'laser', { armor: 'armor_reinforced', items: ['scope'] }),
    soldier('support', 5, 'laser', { armor: 'armor_reinforced', items: ['medkit'] }),
    soldier('assault', 4, 'laser', { armor: 'armor_alloy' }),
    soldier('heavy', 4, 'laser', { armor: 'armor_alloy' }),
  ];
}

const g = (kind: SceneEnemy['kind'], count: number, dist: SceneEnemy['dist'] = 'mid', elite = false): SceneEnemy => ({ kind, count, dist, elite });

interface GroundSpec {
  squad: SandboxSoldierConfig[];
  mission: SandboxConfig['ground']['mission'];
  chapter?: number;
  difficulty?: 1 | 2 | 3;
  threat?: number;
  rival?: SandboxConfig['ground']['rival'];
  interior?: SandboxConfig['ground']['interior'];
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
      chapter: s.chapter ?? 1,
      difficulty: s.difficulty ?? 1,
      threat: s.threat ?? 0,
      rival: s.rival ?? 'off',
      interior: s.interior ?? 'none',
      scene: { ...defaultScene(), ...s.scene },
    }),
  });
}

/** 공중 카드 */
function air(c: SandboxConfig, id: string, a: Record<string, unknown>): SandboxConfig {
  const d = defaultConfig().air;
  return normalizeConfig({ ...c, lab: 'air', scenario: id, air: normalizeAir({ ...d, seed: c.air.seed, scene: defaultAirScene(), ...a }) });
}

export const SANDBOX_SCENARIOS: readonly SandboxScenario[] = [
  // ─── 위기 상황 ───
  {
    id: 'surrounded',
    lab: 'ground',
    group: 'pressure',
    name: '포위당한 분대',
    line: '3분째, 척후체 30마리가 분대를 둘러쌌고 갑주 돌격체와 사수가 뒤를 받친다.',
    watch: ['대원이 포위를 뚫고 빠져나오는지', '갑주 돌격체가 진형을 깨는지', '사수 탄이 엄폐물에 막히는지'],
    apply: (c) => ground(c, 'surrounded', { squad: midSquad(), mission: 'general:eliminate', chapter: 2, threat: 4, scene: { startSec: 180, enemies: [g('chaser', 30, 'near'), g('brute', 4), g('spitter', 6)] } }),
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
    apply: (c) => ground(c, 'extraction-edge', { squad: midSquad(), mission: 'general:eliminate', chapter: 2, threat: 3, scene: { startSec: 270, hp: 40, ammo: 30, extraction: true, enemies: [g('chaser', 24), g('runner', 8, 'far')] } }),
  },
  {
    id: 'downed-rescue',
    lab: 'ground',
    group: 'pressure',
    name: '쓰러진 대원 구하기',
    line: '대원 둘이 쓰러졌다. 출혈 시간이 흐르는 동안 적이 다가온다.',
    watch: ['출혈 시간 표시', '쓰러진 대원을 업고 움직이는지', '의무병 응급 처치와 구급 키트'],
    apply: (c) => ground(c, 'downed-rescue', { squad: midSquad(), mission: 'general:eliminate', chapter: 1, threat: 2, scene: { startSec: 60, hp: 70, downed: 2, enemies: [g('chaser', 12), g('spitter', 3, 'far')] } }),
  },
  {
    id: 'low-ammo',
    lab: 'ground',
    group: 'pressure',
    name: '탄약 부족',
    line: '탄창이 모두 비었다. 바로 곁에 척후체 20마리.',
    watch: ['모두가 한꺼번에 장전하는 공백', '수류탄과 능력으로 버티는지', '장전 표시'],
    apply: (c) => ground(c, 'low-ammo', { squad: midSquad(), mission: 'general:eliminate', chapter: 1, threat: 2, scene: { startSec: 90, hp: 80, ammo: 0, enemies: [g('chaser', 20, 'near'), g('brute', 2)] } }),
  },
  // ─── 적 조합 ───
  {
    id: 'packs-armor',
    lab: 'ground',
    group: 'enemies',
    name: '무리장과 갑주 돌격체',
    line: '무리장 둘이 무리를 이끌고, 갑주 돌격체 다섯이 함께 밀고 온다.',
    watch: ['무리장을 잡으면 무리가 잠깐 굳는지', '갑주가 HP 절반까지 피해를 덜 받는지', '갑주가 깨지면 빨라지는지'],
    apply: (c) => ground(c, 'packs-armor', { squad: midSquad(), mission: 'general:eliminate', chapter: 3, threat: 3, scene: { startSec: 120, enemies: [g('packLeader', 2), g('brute', 5)] } }),
  },
  {
    id: 'commander-linker',
    lab: 'ground',
    group: 'enemies',
    name: '지휘 개체와 연결체',
    line: '지휘 개체 곁에 연결체 두 쌍이 붙어 갑주 돌격체를 강화한다.',
    watch: ['연결선이 큰 적을 강화하는지', '연결체를 먼저 끊으면 약해지는지', '지휘 개체 보호막이 다시 차는지'],
    apply: (c) => ground(c, 'commander-linker', { squad: lateSquad(), mission: 'general:eliminate', chapter: 5, threat: 4, scene: { startSec: 120, enemies: [g('commander', 1), g('linker', 2), g('brute', 3)] } }),
  },
  {
    id: 'rival-cell',
    lab: 'ground',
    group: 'enemies',
    name: '응답회 한 조',
    line: '외계 무리 없이 인간 적 응답회 한 조와 맞선다.',
    watch: ['응답회가 엄폐하며 쏘는지', '인간 적 명중·피해 판정', '분대가 엄폐물을 쓰는지'],
    apply: (c) => ground(c, 'rival-cell', { squad: midSquad(), mission: 'general:eliminate', chapter: 2, threat: 2, rival: '0' }),
  },
  // ─── 새 임무 ───
  {
    id: 'mission-destroy',
    lab: 'ground',
    group: 'missions',
    name: '거점 파괴',
    line: '외계 구조물을 모두 부순다. 보스·연결체 없는 전용 작전.',
    watch: ['구조물 위치 안내', '구조물을 부술 때 몰려오는 적', '모두 부순 뒤 탈출'],
    apply: (c) => ground(c, 'mission-destroy', { squad: midSquad(), mission: 'general:destroy', chapter: 2, threat: 2 }),
  },
  {
    id: 'mission-defuse',
    lab: 'ground',
    group: 'missions',
    name: '확산 저지',
    line: '줄어드는 시간 안에 전원 장치 셋을 끄고 본체를 멈춘다.',
    watch: ['확산 시계', '장치를 끄는 동안 서 있어야 하는 시간', '본체가 멈추는 순간'],
    apply: (c) => ground(c, 'mission-defuse', { squad: midSquad(), mission: 'general:defuse', chapter: 2, threat: 2 }),
  },
  {
    id: 'mission-escort',
    lab: 'ground',
    group: 'missions',
    name: '호송',
    line: '스스로 가는 차량을 지키고 막힌 길을 치운다.',
    watch: ['차량이 멈추는 곳', '막힌 길을 치우는 방법', '차량 HP'],
    apply: (c) => ground(c, 'mission-escort', { squad: midSquad(), mission: 'general:escort', chapter: 2, threat: 2 }),
  },
  {
    id: 'mission-rescue',
    lab: 'ground',
    group: 'missions',
    name: '구조',
    line: '생존자를 찾아 수송기에 태운다. 일부만 태우고 떠날 수도 있다.',
    watch: ['생존자가 따라오는지', '수송기에 실제로 탄 사람만 구조로 세는지', '일부만 태우고 떠나기'],
    apply: (c) => ground(c, 'mission-rescue', { squad: midSquad(), mission: 'general:rescue', chapter: 2, threat: 2 }),
  },
  {
    id: 'mission-capture',
    lab: 'ground',
    group: 'missions',
    name: '포획',
    line: '표적 외계체를 죽이지 않고 제압해 붙잡는다.',
    watch: ['포획 HP 표시', '너무 세게 쏘면 죽는지', '붙잡은 뒤 탈출'],
    apply: (c) => ground(c, 'mission-capture', { squad: midSquad(), mission: 'general:capture', chapter: 2, threat: 2 }),
  },
  {
    id: 'mission-recover',
    lab: 'ground',
    group: 'missions',
    name: '잔해 회수',
    line: '흩어진 잔해를 모아 후송기 도착을 기다린다.',
    watch: ['잔해 방향 안내', '모으는 동안의 적 압박', '후송기 도착 시각'],
    apply: (c) => ground(c, 'mission-recover', { squad: midSquad(), mission: 'general:recover', chapter: 2, threat: 2 }),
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
