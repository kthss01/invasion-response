// 병과·계급·능력·능력치·모집 규칙 데이터 (분대 메타). 설계: docs/design/02-squad-system.md 3·3.1·3.2·3.3·7절.
// XCOM: Enemy Unknown 의 구조(신병 → 첫 진급 때 병과 배정, 계급마다 능력 선택, 진급 때 능력치 상승, 사병 4 + 장교 4 계급,
// 병장이 되면 별명)만 참고했다. 병과·능력·별명은 자체 가안이며 원작 명칭을 쓰지 않는다. 모든 명칭과 수치는 [잠정]이다.
// 화면 표시명(병과·계급 이름)은 src/content/content.ts 가 원본이고, 여기서는 규칙 데이터만 둔다.
import type { ClassId, GunFamily, RankIndex, WeaponTier } from '../squad/contract';
import { OFFICER_MIN_RANK } from '../squad/contract';
import { BALANCE } from './balance';
import type { SquadWeaponKind } from './balance';
import { RANK_NAMES, weaponName } from './content';
import { findMechAbility } from './mech';

/** 첫 진급 때 배정되는 일곱 병과 (신병 제외, 결정 109). 화면에 늘어놓는 순서이기도 하다 */
export const COMBAT_CLASSES = ['assault', 'infantry', 'rocketeer', 'heavy', 'sniper', 'support', 'engineer'] as const satisfies readonly ClassId[];
export type CombatClassId = (typeof COMBAT_CLASSES)[number];

/** 이 계급에 오르는 데 필요한 누적 경험치 (인덱스 = 계급) [잠정] (07 3.2).
 * 한 작전 경험치는 보통 35 안팎(처치 15 + 성공 15 + 전사자 없음 5), 최대 일반 45·스토리 60으로 보고,
 * 일병 3작전, 소위(장교) 약 15작전, 소령 약 32작전에 오르도록 했다. 캠페인 40~50작전에서 주력 대원이 끝 무렵 소령에 닿는다. */
export const RANK_XP: readonly number[] = [0, 100, 220, 360, 520, 700, 900, 1120];

export const MAX_RANK: RankIndex = 7;

/** 첫 진급(일병)의 기본 능력은 고정이고 상병~소령은 2택 1이다 (19 문서 2.1) */
export const FIXED_ABILITY_RANKS: readonly RankIndex[] = [1];

/** 갈래 전문화에 세는 계급 (lineMastery.ts). 소령의 마지막 능력은 갈래가 있어도 세지 않는다 */
export const LINE_RANKS: readonly RankIndex[] = [2, 3, 4, 5, 6];

/** 별명이 붙는 계급 (병장) */
export const NICKNAME_RANK: RankIndex = 3;

/**
 * 능력 발동 조건 (육성 설계 07 10절의 판정 기준). 시뮬레이션이 판정한다.
 * 패시브에 붙은 조건(onKill·onHeal)은 "효과가 생기는 때"를 HUD·툴팁에 알리는 표시용이다.
 */
export type AbilityCondition =
  | 'always'
  | 'enemiesNear'
  | 'cluster'
  | 'targetInRange'
  | 'eliteInRange'
  | 'enemyClose'
  | 'woundedAllyNear'
  | 'squadHpLow'
  | 'rangedThreat'
  | 'stabilizedAllyNear'
  | 'lethalHit'
  | 'onKill'
  | 'onHeal'
  | 'massEnemies'
  /** 다른 대원이 맞았을 때 (돌격 수호, 기관총 사선 엄호) */
  | 'allyHit'
  /** 다른 대원이 장전 중일 때 (보병 엄호 사격) */
  | 'allyReloading'
  /** 이 대원이 피격됐을 때 (돌격 반격 충격, 결정 54) */
  | 'onHit'
  /** 대원 곁에 적이 붙었을 때 (저격 엄호 경계, 결정 54) */
  | 'enemyNearAlly'
  /** 쉬지 않고 사격 중일 때 (기관총 가속 사격, 결정 54) */
  | 'sustainedFire';

/** 능력 발동 방식 (07 2절). 모두 자동이며 플레이어 입력이 없다 */
export type AbilityTrigger =
  | { kind: 'passive'; condition?: AbilityCondition }
  | { kind: 'cooldown'; cooldownSec: number; condition: AbilityCondition; durationSec?: number }
  | { kind: 'perMission'; uses: number; condition: AbilityCondition; durationSec?: number };

export interface AbilityDef {
  id: string;
  classId: CombatClassId;
  /** 이 능력을 얻는 계급 (1~7) */
  rank: RankIndex;
  name: string; // [잠정]
  /** 효과 설명 (툴팁). 효과 수치는 시뮬레이션이 능력 ID 로 해석하고, 쿨다운·횟수·지속 시간은 trigger 를 읽는다 */
  description: string;
  trigger: AbilityTrigger;
  /** 자체 픽셀 아이콘 ID (07 9.1). 표현층이 아이콘 시트에서 찾는다 */
  icon: string;
  /** 갈래 (결정 54, 07 4절): 2~7계급의 0 = 앞 갈래, 1 = 뒤 갈래 (CLASS_LINES). 고정 계급은 없음 */
  line?: 0 | 1;
  /** 총기 궁합 (결정 54): 이 계열 총일 때만 효과가 온전하다. 없으면 총과 무관 */
  gunFit?: { families: readonly GunFamily[]; note: string };
  /** 바탕이 되는 능력을 고르지 않았으면 작전 동안 함께 주는 능력 (withGranted). unless 가운데 하나라도 있으면 주지 않는다 */
  grants?: { id: string; unless?: readonly string[] };
}

/** 병과별 두 갈래 이름 [잠정] (결정 54, 19 문서 2절). 2~7계급마다 갈래 하나씩 고르고 섞어 고를 수 있다 */
export const CLASS_LINES: Readonly<Record<CombatClassId, readonly [string, string]>> = {
  assault: ['돌파', '방호'],
  infantry: ['속사', '유탄'],
  rocketeer: ['광역 폭파', '대장갑'],
  heavy: ['탄막', '거치'],
  sniper: ['처단', '감시'],
  support: ['치료 드론', '공격 드론'],
  engineer: ['포탑', '폭발물'],
};

/** 갈래 설명 (스킬 트리 화면용) [잠정] */
export const CLASS_LINE_NOTES: Readonly<Record<CombatClassId, readonly [string, string]>> = {
  assault: ['몰려온 무리를 산탄으로 뚫어 길을 연다', '둘러싸여도 쓰러지지 않고 동료를 지킨다'],
  infantry: ['탄이 끊기지 않게 계속 쏜다', '몰린 곳마다 유탄을 떨어뜨린다'],
  rocketeer: ['로켓으로 무리가 몰린 자리를 지운다', '쫓아가는 미사일로 큰 적을 잡는다'],
  heavy: ['탄막으로 넓게 훑어 앞을 막는다', '자리를 잡고 방탄판 뒤에서 세게 쏜다'],
  sniper: ['큰 적을 한 발씩 지운다', '동료에게 붙는 적을 멈추고 끊어 낸다'],
  support: ['드론으로 다친 대원을 고치고 보호막을 건다', '드론을 늘려 스스로 싸우게 한다'],
  engineer: ['포탑을 늘리고 함께 움직인다', '폭약과 벽으로 적이 오는 길을 막는다'],
};

/** 끝까지 키우면 어떤 병사가 되는가 (병과 고르기 화면) [잠정] */
export const CLASS_LINE_SOLDIERS: Readonly<Record<CombatClassId, readonly [string, string]>> = {
  assault: ['길을 여는 돌파병', '분대를 지키는 방호병'],
  infantry: ['쉬지 않는 사수', '유탄 사수'],
  rocketeer: ['무리를 지우는 폭파병', '큰 적을 잡는 대장갑병'],
  heavy: ['앞을 쓸어 막는 탄막 사수', '자리를 지키는 거치 사수'],
  sniper: ['큰 적의 처형인', '분대의 파수꾼'],
  support: ['전원을 지키는 군의관', '드론 조종사'],
  engineer: ['포탑 운용병', '폭파 공병'],
};

type Range = readonly [number, number];

/** 진급 1회당 능력치 상승 [최소, 최대] (정수, 양 끝 포함) */
export interface StatGrowth {
  aim: Range;
  maxHp: Range;
  will: Range;
  mobility: Range;
}

export interface ClassRuleDef {
  id: ClassId;
  growth: StatGrowth;
  /** 첫 진급 때 병과 특성으로 더하는 값 (설계 3절 특성: 돌격 HP·이동↑, 기관총 이동↓, 저격 HP↓) */
  trait: { maxHp: number; mobility: number; defense: number };
}

export const CLASS_RULES: readonly ClassRuleDef[] = [
  { id: 'rookie', growth: { aim: [3, 4], maxHp: [3, 5], will: [2, 4], mobility: [0, 1] }, trait: { maxHp: 0, mobility: 0, defense: 0 } },
  { id: 'assault', growth: { aim: [2, 4], maxHp: [5, 7], will: [2, 4], mobility: [1, 2] }, trait: { maxHp: 10, mobility: 15, defense: 0 } },
  { id: 'infantry', growth: { aim: [3, 5], maxHp: [4, 6], will: [2, 4], mobility: [0, 1] }, trait: { maxHp: 5, mobility: 5, defense: 0 } },
  { id: 'rocketeer', growth: { aim: [2, 4], maxHp: [4, 6], will: [2, 4], mobility: [0, 1] }, trait: { maxHp: 5, mobility: -10, defense: 0 } },
  { id: 'heavy', growth: { aim: [2, 3], maxHp: [5, 7], will: [2, 3], mobility: [0, 1] }, trait: { maxHp: 10, mobility: -20, defense: 5 } },
  { id: 'sniper', growth: { aim: [4, 5], maxHp: [2, 4], will: [3, 5], mobility: [0, 1] }, trait: { maxHp: -10, mobility: 0, defense: 0 } },
  { id: 'support', growth: { aim: [3, 4], maxHp: [3, 5], will: [3, 5], mobility: [1, 1] }, trait: { maxHp: 0, mobility: 5, defense: 0 } },
  { id: 'engineer', growth: { aim: [2, 4], maxHp: [4, 6], will: [3, 4], mobility: [0, 1] }, trait: { maxHp: 5, mobility: 0, defense: 0 } },
];

/** 신병 능력치 범위 (정수, 양 끝 포함) [잠정]. 체력·기동력 기준은 현행 플레이어(HP 100, 220 wu/s) */
export const RECRUIT_STATS = {
  aim: [60, 70] as Range,
  maxHp: [90, 110] as Range,
  mobility: [210, 230] as Range,
  will: [30, 45] as Range,
  defense: 0,
} as const;

/** 능력치 상한 [잠정]. 조준 100이면 흩어짐 0 (설계 3.1) */
export const STAT_CAP = { aim: 100, will: 100 } as const;

/**
 * 병과 능력 트리 [잠정] (19 문서 2.3절의 선택표). 일병 능력은 고정, 2~7계급은 두 갈래(line) 중 1택이고 섞어 골라도 된다.
 * 짝수 계급(2·4·6)은 새 행동, 홀수 계급(3·5)은 가진 행동을 눈에 띄게 바꾸는 것, 7계급은 갈래의 마지막 능력이다. 수치만 바꾸는 능력은 두지 않는다.
 * 원작 능력 이름을 쓰지 않는 자체 가안이다. 모든 능력은 자동 발동이다(패시브·쿨다운·작전당 횟수).
 * 장교 계급(4~)의 분대장 보너스는 계급에서 나오며(COMMAND_BONUS) 능력과 별개다.
 */
export const ABILITIES: readonly AbilityDef[] = [
  // 돌격병 — 근접 제압 (산탄총). 갈래: 0 돌파 / 1 방호
  { id: 'assault_close_quarters', classId: 'assault', rank: 1, name: '근접 제압', description: '적 셋이 가까이 오면 대열을 지킨 채 산탄 네 발을 넓게 잇달아 쏘고, 앞의 무리를 밀어낸다. 탄을 쓰지 않고 장전 중에도 나간다', trigger: { kind: 'cooldown', cooldownSec: 9, condition: 'enemiesNear' }, icon: 'breach' },
  { id: 'assault_slug', classId: 'assault', rank: 2, line: 0, name: '관통 산탄', description: '굵은 탄 하나가 적이 가장 많이 늘어선 쪽을 일직선으로 꿰뚫고, 맞은 적을 양옆으로 밀쳐 길을 연다', trigger: { kind: 'cooldown', cooldownSec: 8, condition: 'targetInRange' }, icon: 'slug' },
  { id: 'assault_counter', classId: 'assault', rank: 2, line: 1, name: '반격 충격', description: '맞거나 막는 순간 둘레의 적을 다치게 하며 멀리 밀어낸다', trigger: { kind: 'cooldown', cooldownSec: 5, condition: 'onHit' }, icon: 'counter' },
  { id: 'assault_rapid_blast', classId: 'assault', rank: 3, line: 0, name: '연속 제압', description: '근접 제압이 네 발에서 일곱 발이 된다', trigger: { kind: 'passive' }, icon: 'rapid-blast' },
  { id: 'assault_sweep_blast', classId: 'assault', rank: 3, line: 1, name: '사방 제압', description: '근접 제압이 앞, 뒤, 옆을 돌아가며 온 둘레를 쓴다', trigger: { kind: 'passive' }, icon: 'sweep-blast' },
  { id: 'assault_dragon_breath', classId: 'assault', rank: 4, line: 0, name: '소이 산탄', description: '앞쪽 부채꼴에 불을 질러 3초 동안 지나는 적을 태운다', trigger: { kind: 'cooldown', cooldownSec: 12, condition: 'enemiesNear' }, icon: 'dragon-breath' },
  { id: 'assault_grit', classId: 'assault', rank: 4, line: 1, name: '투지', description: '반경 150 안의 적을 처치할 때마다 HP 2 회복', trigger: { kind: 'passive', condition: 'onKill' }, icon: 'heart' },
  { id: 'assault_buckshot', classId: 'assault', rank: 5, line: 0, name: '대구경 산탄', description: '알이 굵어져 더 아프고, 알마다 한 명을 더 뚫는다. 앞의 적에게 모인다', trigger: { kind: 'passive' }, icon: 'pellets', gunFit: { families: ['shotgun'], note: '산탄총에만 붙는다' } },
  { id: 'assault_wide_spread', classId: 'assault', rank: 5, line: 1, name: '넓은 살포', description: '알이 4개 늘고 넓게 퍼져 둘러싼 적을 한꺼번에 쏜다', trigger: { kind: 'passive' }, icon: 'cone', gunFit: { families: ['shotgun'], note: '산탄총에만 붙는다' } },
  { id: 'assault_frenzy', classId: 'assault', rank: 6, line: 0, name: '광란 사격', description: '잇달아 넷을 쓰러뜨리면 4초 동안 장전 없이 두 배 가까이 빠르게 쏟아붓는다. 자리는 지킨다', trigger: { kind: 'cooldown', cooldownSec: 12, condition: 'onKill', durationSec: 4 }, icon: 'fury' },
  { id: 'assault_hold_on', classId: 'assault', rank: 6, line: 1, name: '버티기', description: '쓰러질 피해를 HP 1로 버티고 둘레를 크게 밀어낸다. 맞은 뒤 무적이 2초 길어진다 (작전당 1회)', trigger: { kind: 'perMission', uses: 1, condition: 'lethalHit', durationSec: 2 }, icon: 'last-stand' },
  { id: 'assault_spearhead', classId: 'assault', rank: 7, line: 0, name: '선봉', description: '근접 제압을 쏠 때마다 분대 전원이 같은 곳을 함께 쏜다', trigger: { kind: 'passive' }, icon: 'spearhead' },
  { id: 'assault_guardian', classId: 'assault', rank: 7, line: 1, name: '수호', description: '동료가 맞으면 그 둘레의 적을 충격으로 떨쳐 낸다', trigger: { kind: 'cooldown', cooldownSec: 5, condition: 'allyHit' }, icon: 'guardian' },
  // 보병 — 쉬지 않는 소총 (돌격소총·전투소총). 갈래: 0 속사 / 1 유탄
  { id: 'infantry_focus_fire', classId: 'infantry', rank: 1, name: '집중 사격', description: '3초 동안 탄을 쓰지 않고 앞을 빠르게 쓸어 쏜다', trigger: { kind: 'cooldown', cooldownSec: 10, condition: 'targetInRange', durationSec: 3 }, icon: 'focus-fire' },
  { id: 'infantry_cover_fire', classId: 'infantry', rank: 2, line: 0, name: '엄호 사격', description: '동료가 장전하는 동안 그 몫까지 빠르게 쏜다', trigger: { kind: 'passive', condition: 'allyReloading' }, icon: 'cover-fire' },
  { id: 'infantry_grenade', classId: 'infantry', rank: 2, line: 1, name: '총열 유탄', description: '적이 몰린 곳에 유탄을 쏜다', trigger: { kind: 'cooldown', cooldownSec: 8, condition: 'cluster' }, icon: 'rifle-grenade' },
  { id: 'infantry_long_burst', classId: 'infantry', rank: 3, line: 0, name: '긴 연사', description: '집중 사격이 3초에서 5초로 길어진다', trigger: { kind: 'passive' }, icon: 'long-burst' },
  { id: 'infantry_finishing_grenade', classId: 'infantry', rank: 3, line: 1, name: '마무리 유탄', description: '집중 사격이 끝날 때마다 유탄을 한 발 쏜다', trigger: { kind: 'passive' }, icon: 'finishing-grenade' },
  { id: 'infantry_twin_target', classId: 'infantry', rank: 4, line: 0, name: '두 표적', description: '쏠 때마다 다른 적에게도 한 발이 간다', trigger: { kind: 'passive' }, icon: 'twin-target' },
  { id: 'infantry_flash_shell', classId: 'infantry', rank: 4, line: 1, name: '섬광 유탄', description: '다가온 무리의 눈을 멀게 해 잠깐 멈추고 한동안 느리게 한다', trigger: { kind: 'cooldown', cooldownSec: 14, condition: 'enemiesNear' }, icon: 'flash-shell' },
  { id: 'infantry_ap_rounds', classId: 'infantry', rank: 5, line: 0, name: '철갑탄', description: '총알이 굵어지고 두 명을 더 뚫는다', trigger: { kind: 'passive' }, icon: 'ap-rounds' },
  { id: 'infantry_cluster_shell', classId: 'infantry', rank: 5, line: 1, name: '확산탄', description: '유탄이 터지며 작은 탄 넷으로 갈라져 다시 터진다. 유탄이 없으면 집중 사격 끝에 한 발을 얻는다', trigger: { kind: 'passive' }, icon: 'cluster-shell', grants: { id: 'infantry_finishing_grenade', unless: ['infantry_grenade'] } },
  { id: 'infantry_hold_line', classId: 'infantry', rank: 6, line: 0, name: '저지선', description: '앞에 선을 긋고 5초 동안 넘어오는 적을 하나하나 쏴 멈춘다', trigger: { kind: 'cooldown', cooldownSec: 16, condition: 'enemiesNear', durationSec: 5 }, icon: 'hold-line' },
  { id: 'infantry_grenade_volley', classId: 'infantry', rank: 6, line: 1, name: '일제 유탄', description: '유탄 네 발을 부채꼴로 한꺼번에 쏜다', trigger: { kind: 'cooldown', cooldownSec: 20, condition: 'cluster' }, icon: 'grenade-volley' },
  { id: 'infantry_unbroken', classId: 'infantry', rank: 7, line: 0, name: '끊이지 않는 사격', description: '집중 사격 중에 적을 쓰러뜨릴수록 더 오래 쏜다 (한 번에 최대 4초 더)', trigger: { kind: 'passive', condition: 'onKill' }, icon: 'unbroken' },
  { id: 'infantry_thermobaric', classId: 'infantry', rank: 7, line: 1, name: '열압력탄', description: '유탄이 훨씬 크게 터지고 그 자리가 불탄다. 유탄이 없으면 집중 사격 끝에 한 발을 얻는다', trigger: { kind: 'passive' }, icon: 'thermobaric', grants: { id: 'infantry_finishing_grenade', unless: ['infantry_grenade'] } },
  // 로켓병 — 폭발 (카빈 + 로켓 발사기). 갈래: 0 광역 폭파 / 1 대장갑 유도탄. heavy_ 로 시작하는 ID 는 중화기병이던 때의 저장과 맞추려고 그대로 둔다
  { id: 'heavy_rocket_launcher', classId: 'rocketeer', rank: 1, name: '로켓 발사기', description: '적이 몰린 곳(반경 85에 적 5 이상)이나 보스에게 로켓을 쏜다. 폭발 처치는 무기 파편을 남기지 않는다', trigger: { kind: 'cooldown', cooldownSec: 6, condition: 'cluster' }, icon: 'rocket' },
  { id: 'heavy_extra_rocket', classId: 'rocketeer', rank: 2, line: 0, name: '예비 로켓', description: '로켓을 두 발 쏜다. 두 번째는 다음으로 적이 몰린 곳으로 가고, 그런 곳이 없으면 나란히 나간다', trigger: { kind: 'passive' }, icon: 'rocket-2' },
  { id: 'rocketeer_guided', classId: 'rocketeer', rank: 2, line: 1, name: '유도탄', description: '가장 큰 적을 쫓아가 꽂히는 미사일을 쏜다. 앞을 막는 무리는 지나친다', trigger: { kind: 'cooldown', cooldownSec: 9, condition: 'targetInRange' }, icon: 'guided' },
  { id: 'heavy_wide_blast', classId: 'rocketeer', rank: 3, line: 0, name: '광역 탄두', description: '로켓 폭발 반경 ×1.35', trigger: { kind: 'passive' }, icon: 'blast' },
  { id: 'heavy_corrode', classId: 'rocketeer', rank: 3, line: 1, name: '부식 탄두', description: '로켓과 미사일에 맞은 적이 녹아내려 5초 동안 받는 피해 +20%', trigger: { kind: 'passive' }, icon: 'acid' },
  { id: 'rocketeer_swarm', classId: 'rocketeer', rank: 4, line: 0, name: '벌집 로켓', description: '작은 로켓 여덟 발이 저마다 다른 적을 찾아간다', trigger: { kind: 'cooldown', cooldownSec: 12, condition: 'targetInRange' }, icon: 'swarm' },
  { id: 'rocketeer_backblast', classId: 'rocketeer', rank: 4, line: 1, name: '후폭풍', description: '로켓이나 미사일을 쏠 때 등 뒤로 뿜는 불길이 뒤에 붙은 적을 날려 보낸다', trigger: { kind: 'passive' }, icon: 'backblast' },
  { id: 'heavy_shockwave', classId: 'rocketeer', rank: 5, line: 0, name: '충격 탄두', description: '폭발이 반경 안의 무리를 바깥으로 날린다', trigger: { kind: 'passive' }, icon: 'shock' },
  { id: 'rocketeer_tandem', classId: 'rocketeer', rank: 5, line: 1, name: '이중 탄두', description: '로켓과 미사일이 잠시 뒤 같은 자리에서 한 번 더 터진다', trigger: { kind: 'passive' }, icon: 'tandem' },
  { id: 'heavy_barrage', classId: 'rocketeer', rank: 6, line: 0, name: '일제 포격', description: '사거리 안에 적 80 이상이나 보스가 있으면 로켓 여섯 발을 잇달아 쏟는다. 분대가 위태로우면 적 25부터 쏜다 (작전당 1회)', trigger: { kind: 'perMission', uses: 1, condition: 'massEnemies', durationSec: 1.5 }, icon: 'barrage' },
  { id: 'rocketeer_top_attack', classId: 'rocketeer', rank: 6, line: 1, name: '상공 강습탄', description: '정예, 지휘 개체, 보스의 머리 위로 솟구쳤다 내리꽂히는 큰 미사일을 쏜다', trigger: { kind: 'cooldown', cooldownSec: 22, condition: 'eliteInRange' }, icon: 'top-attack' },
  { id: 'heavy_firestorm', classId: 'rocketeer', rank: 7, line: 0, name: '화력 폭풍', description: '로켓 쿨다운 −25%, 폭발 자리에 3초 동안 불길이 남는다', trigger: { kind: 'passive' }, icon: 'firestorm' },
  { id: 'rocketeer_triple_guided', classId: 'rocketeer', rank: 7, line: 1, name: '삼중 유도', description: '유도탄 세 발이 서로 다른 큰 적을 고른다. 유도탄이 없으면 한 발을 얻는다', trigger: { kind: 'passive' }, icon: 'triple-guided', grants: { id: 'rocketeer_guided' } },
  // 기관총병 — 앞을 막는다 (중기관총·경기관총). 갈래: 0 탄막 / 1 거치
  { id: 'heavy_pinning_fire', classId: 'heavy', rank: 1, name: '제압 사격', description: '기관총에 맞은 적이 1.5초 동안 크게 느려지고, 원거리 적은 조준하지 못한다', trigger: { kind: 'passive' }, icon: 'pin', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_suppress', classId: 'heavy', rank: 2, line: 0, name: '탄막', description: '2초 동안 기관총이 좌우로 훑으며 두 배로 쏜다. 이때는 탄을 쓰지 않는다', trigger: { kind: 'cooldown', cooldownSec: 10, condition: 'targetInRange', durationSec: 2 }, icon: 'suppress', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_braced', classId: 'heavy', rank: 2, line: 1, name: '거치 사격', description: '걸으면서도 거치한 위력으로 쏜다. 탄이 한곳에 모인다', trigger: { kind: 'passive' }, icon: 'brace', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_spin_up', classId: 'heavy', rank: 3, line: 0, name: '가속 사격', description: '쉬지 않고 쏘면 총열이 달아오르며 2초에 걸쳐 연사가 +30%까지 오른다. 멈추거나 장전하면 처음부터', trigger: { kind: 'passive', condition: 'sustainedFire' }, icon: 'burst', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_ammo_belt', classId: 'heavy', rank: 3, line: 1, name: '탄띠 급탄', description: '두 번에 한 번은 장전 없이 새 탄띠를 이어 걸고 계속 쏜다', trigger: { kind: 'passive' }, icon: 'belt', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_he_rounds', classId: 'heavy', rank: 4, line: 0, name: '고폭탄 띠', description: '열두 발마다 섞인 탄이 맞은 자리에서 작게 터진다', trigger: { kind: 'passive' }, icon: 'he-rounds', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_gun_shield', classId: 'heavy', rank: 4, line: 1, name: '총 방패', description: '4초 동안 앞에 방탄판을 펴고 함께 걷는다. 적의 탄을 막고 무리를 밀어낸다', trigger: { kind: 'cooldown', cooldownSec: 11, condition: 'enemiesNear', durationSec: 4 }, icon: 'gun-shield' },
  { id: 'heavy_lockdown', classId: 'heavy', rank: 5, line: 0, name: '발 묶기', description: '기관총에 여섯 번 맞은 적이 1.2초 동안 아예 멈춰 선다', trigger: { kind: 'passive' }, icon: 'lockdown', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_long_barrel', classId: 'heavy', rank: 5, line: 1, name: '긴 총열', description: '탄이 더 멀리 가고 두 명을 더 뚫는다', trigger: { kind: 'passive' }, icon: 'long-barrel', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_ring_fire', classId: 'heavy', rank: 6, line: 0, name: '전방위 사격', description: '둘러싸이면 3초 동안 한 바퀴를 돌며 탄을 쓰지 않고 쏟아붓는다', trigger: { kind: 'cooldown', cooldownSec: 25, condition: 'enemiesNear', durationSec: 3 }, icon: 'ring-fire', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_ally_cover', classId: 'heavy', rank: 6, line: 1, name: '사선 엄호', description: '동료가 맞으면 5초 동안 그 동료 둘레의 적만 빠르게 쏜다', trigger: { kind: 'cooldown', cooldownSec: 10, condition: 'allyHit', durationSec: 5 }, icon: 'ally-cover' },
  { id: 'heavy_twin_sweep', classId: 'heavy', rank: 7, line: 0, name: '겹탄막', description: '탄막이 등 뒤로도 함께 훑는다. 탄막이 없으면 드물게 나가는 탄막을 얻는다', trigger: { kind: 'passive' }, icon: 'twin-sweep', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' }, grants: { id: 'heavy_suppress' } },
  { id: 'heavy_fortress', classId: 'heavy', rank: 7, line: 1, name: '요새', description: '방탄판 세 장이 분대를 둘러 펴지고, 그동안 모두가 거치한 듯 세게 쏜다. 총 방패가 없으면 드물게 나가는 총 방패를 얻는다', trigger: { kind: 'passive' }, icon: 'fortress', grants: { id: 'heavy_gun_shield' } },
  // 저격병 — 정예·지휘 개체·보스 (저격총·지정사수 소총). 갈래: 0 처단 / 1 감시
  { id: 'sniper_marksman', classId: 'sniper', rank: 1, name: '정밀 사수', description: '빗나가지 않는 한 발이 무리를 뚫고 큰 적에게 꽂힌다. 피해 ×2.5. 그런 적이 없으면 3초 기다렸다가 아무 적에게나 쏜다', trigger: { kind: 'cooldown', cooldownSec: 8, condition: 'targetInRange' }, icon: 'crosshair' },
  { id: 'sniper_mark', classId: 'sniper', rank: 2, line: 0, name: '표적 지정', description: '큰 적 하나에 표식을 붙여 6초 동안 분대에게 받는 피해 +25%', trigger: { kind: 'cooldown', cooldownSec: 10, condition: 'eliteInRange', durationSec: 6 }, icon: 'mark' },
  { id: 'sniper_close_guard', classId: 'sniper', rank: 2, line: 1, name: '엄호 경계', description: '적이 아무 대원에게나 붙으면 바로 그 적을 쏜다', trigger: { kind: 'cooldown', cooldownSec: 4, condition: 'enemyNearAlly' }, icon: 'guard' },
  { id: 'sniper_pierce', classId: 'sniper', rank: 3, line: 0, name: '관통 탄', description: '한 발이 줄지은 적을 두 명 더 꿰뚫는다', trigger: { kind: 'passive' }, icon: 'pierce' },
  { id: 'sniper_stagger', classId: 'sniper', rank: 3, line: 1, name: '경직탄', description: '저격이 맞은 자리 둘레 70 안의 적이 0.8초 동안 멈춘다. 맞고 살아남은 적은 1초 (보스 제외)', trigger: { kind: 'passive' }, icon: 'stagger', gunFit: { families: ['sniper'], note: '저격총·지정사수 소총의 사격만' } },
  { id: 'sniper_finisher', classId: 'sniper', rank: 4, line: 0, name: '마무리 사격', description: '큰 적의 체력이 40% 아래로 내려가면 3초마다 빗나가지 않는 한 발을 더 꽂는다', trigger: { kind: 'cooldown', cooldownSec: 3, condition: 'eliteInRange' }, icon: 'finisher' },
  { id: 'sniper_flare', classId: 'sniper', rank: 4, line: 1, name: '조명탄', description: '적이 몰려오는 쪽을 5초 동안 밝힌다. 빛 안의 적은 느려지고 더 다친다', trigger: { kind: 'cooldown', cooldownSec: 15, condition: 'cluster', durationSec: 5 }, icon: 'flare' },
  { id: 'sniper_execute', classId: 'sniper', rank: 5, line: 0, name: '급소 사격', description: '정밀 사수의 한 발이 지나간 적을 모두 쓰러뜨린다 (정예·지휘 개체·보스 제외)', trigger: { kind: 'passive' }, icon: 'execute', gunFit: { families: ['sniper'], note: '저격총·지정사수 소총의 사격만' } },
  { id: 'sniper_twin_shot', classId: 'sniper', rank: 5, line: 1, name: '쌍발', description: '한 번에 두 줄로 쏜다 (한 발 피해 ×0.6)', trigger: { kind: 'passive' }, icon: 'twin' },
  { id: 'sniper_breath', classId: 'sniper', rank: 6, line: 0, name: '숨 멎기', description: '빗나가지 않는 정밀 사격 다섯 발을 잇달아 쏜다. 큰 적부터 겨눈다', trigger: { kind: 'cooldown', cooldownSec: 24, condition: 'targetInRange' }, icon: 'breath' },
  { id: 'sniper_watch_zone', classId: 'sniper', rank: 6, line: 1, name: '감시 구역', description: '6초 동안 분대 둘레로 다가오는 적을 하나씩 끊어 낸다', trigger: { kind: 'cooldown', cooldownSec: 18, condition: 'enemiesNear', durationSec: 6 }, icon: 'watch-zone' },
  { id: 'sniper_chain_shot', classId: 'sniper', rank: 7, line: 0, name: '연쇄 저격', description: '쓰러뜨리면 곧바로 다음 적에게 한 발 더 쏜다 (사격 한 번에 한 번)', trigger: { kind: 'passive', condition: 'onKill' }, icon: 'chain' },
  { id: 'sniper_all_guard', classId: 'sniper', rank: 7, line: 1, name: '전방위 경계', description: '엄호 경계가 붙은 적 셋까지 한꺼번에 쏜다. 엄호 경계가 없으면 드물게 나가는 엄호 경계를 얻는다', trigger: { kind: 'passive' }, icon: 'all-guard', grants: { id: 'sniper_close_guard' } },
  // 의무병 — 드론 (카빈). 갈래: 0 치료 드론 / 1 공격 드론
  { id: 'support_medic_kit', classId: 'support', rank: 1, name: '의무 드론', description: '드론이 다친 대원에게 날아가 고친다. 의무병 곁의 쓰러진 대원은 안정된다', trigger: { kind: 'cooldown', cooldownSec: 8, condition: 'woundedAllyNear' }, icon: 'medic' },
  { id: 'support_combat_stim', classId: 'support', rank: 2, line: 0, name: '방호 자극제', description: '적이 다가오면 곁의 대원들이 4초 동안 연사 +25%, 장전 시간 −30%', trigger: { kind: 'cooldown', cooldownSec: 10, condition: 'enemiesNear', durationSec: 4 }, icon: 'stim' },
  { id: 'support_attack_drone', classId: 'support', rank: 2, line: 1, name: '공격 드론', description: '고칠 사람이 없으면 드론이 스스로 적을 쫓아가 쏜다', trigger: { kind: 'passive', condition: 'targetInRange' }, icon: 'attack-drone' },
  { id: 'support_field_care', classId: 'support', rank: 3, line: 0, name: '야전 처치', description: '드론이 한 번 나가서 두 명을 잇달아 고친다', trigger: { kind: 'passive' }, icon: 'heal-plus' },
  { id: 'support_drone_dive', classId: 'support', rank: 3, line: 1, name: '급강하', description: '드론이 무리에 들이받아 터뜨리고 다시 떠오른다', trigger: { kind: 'cooldown', cooldownSec: 7, condition: 'cluster' }, icon: 'drone-dive' },
  { id: 'support_long_smoke', classId: 'support', rank: 4, line: 0, name: '치료 연막', description: '분대가 위급하거나 원거리 적이 셋 이상이면 6초 연막: 연막 안 원거리 피해 −40% (작전당 2회)', trigger: { kind: 'perMission', uses: 2, condition: 'rangedThreat', durationSec: 6 }, icon: 'smoke' },
  { id: 'support_drone_emp', classId: 'support', rank: 4, line: 1, name: '교란 전파', description: '드론이 전파를 터뜨려 둘레의 적을 1.5초 동안 멈춘다', trigger: { kind: 'cooldown', cooldownSec: 14, condition: 'enemiesNear' }, icon: 'drone-emp' },
  { id: 'support_combat_care', classId: 'support', rank: 5, line: 0, name: '이중 방호', description: '고친 뒤 3초 동안 분대 이동 +15%, 연사 +10%', trigger: { kind: 'passive', condition: 'onHeal' }, icon: 'adrenaline' },
  { id: 'support_twin_drone', classId: 'support', rank: 5, line: 1, name: '쌍둥이 드론', description: '드론이 두 대가 된다. 한 대가 고치는 동안 다른 한 대가 싸운다', trigger: { kind: 'passive' }, icon: 'twin-drone' },
  { id: 'support_rally', classId: 'support', rank: 6, line: 0, name: '재기', description: '안정된 쓰러진 대원을 HP 30%로 일으킨다 (작전당 1회)', trigger: { kind: 'perMission', uses: 1, condition: 'stabilizedAllyNear' }, icon: 'rally' },
  { id: 'support_drone_overdrive', classId: 'support', rank: 6, line: 1, name: '과부하', description: '6초 동안 드론이 빙글빙글 돌며 사방에 쏟아붓는다', trigger: { kind: 'cooldown', cooldownSec: 20, condition: 'enemiesNear', durationSec: 6 }, icon: 'drone-overdrive' },
  { id: 'support_lifeline', classId: 'support', rank: 7, line: 0, name: '생명선', description: '분대 출혈 시간 +50%, 회복할 때 쓰러진 대원도 HP 10 회복', trigger: { kind: 'passive' }, icon: 'lifeline' },
  { id: 'support_drone_wing', classId: 'support', rank: 7, line: 1, name: '드론 편대', description: '드론이 한 대 늘고, 급강하할 때 모두가 한 표적에 함께 떨어진다. 공격 드론이 없으면 공격 드론을 얻는다', trigger: { kind: 'passive' }, icon: 'drone-wing', grants: { id: 'support_attack_drone' } },
  // 기술병 — 설치 (카빈·자동 산탄총). 갈래: 0 포탑 / 1 폭발물·방벽
  { id: 'engineer_turret', classId: 'engineer', rank: 1, name: '자동 포탑', description: '적이 오는 쪽에 포탑을 세운다. 10초 동안 스스로 쏜다', trigger: { kind: 'cooldown', cooldownSec: 14, condition: 'targetInRange', durationSec: 10 }, icon: 'turret' },
  { id: 'engineer_shoulder_gun', classId: 'engineer', rank: 2, line: 0, name: '어깨 포탑', description: '등에 멘 작은 포탑이 걸으면서도 장전 중에도 쏜다', trigger: { kind: 'passive', condition: 'targetInRange' }, icon: 'shoulder-gun' },
  { id: 'engineer_claymore', classId: 'engineer', rank: 2, line: 1, name: '지향성 폭약', description: '적이 오는 쪽에 폭약을 심는다. 밟으면 앞쪽 부채꼴로 터진다', trigger: { kind: 'cooldown', cooldownSec: 9, condition: 'targetInRange' }, icon: 'claymore' },
  { id: 'engineer_twin_turret', classId: 'engineer', rank: 3, line: 0, name: '쌍포탑', description: '포탑을 두 대씩 세운다', trigger: { kind: 'passive' }, icon: 'twin-turret' },
  { id: 'engineer_self_destruct', classId: 'engineer', rank: 3, line: 1, name: '자폭 장치', description: '포탑이 다하면 크게 터진다', trigger: { kind: 'passive' }, icon: 'self-destruct' },
  { id: 'engineer_ammo_crate', classId: 'engineer', rank: 4, line: 0, name: '탄약 상자', description: '포탑을 세울 때 상자도 놓는다. 곁의 대원은 탄창이 비면 바로 장전을 끝낸다', trigger: { kind: 'passive' }, icon: 'ammo' },
  { id: 'engineer_barricade', classId: 'engineer', rank: 4, line: 1, name: '방벽', description: '적과 적의 탄을 막는 벽을 8초 동안 세운다', trigger: { kind: 'cooldown', cooldownSec: 16, condition: 'enemiesNear', durationSec: 8 }, icon: 'barricade' },
  { id: 'engineer_turret_rocket', classId: 'engineer', rank: 5, line: 0, name: '포탑 로켓', description: '포탑이 3초마다 작은 로켓도 쏜다', trigger: { kind: 'passive' }, icon: 'turret-rocket' },
  { id: 'engineer_shrapnel', classId: 'engineer', rank: 5, line: 1, name: '파편', description: '포탑이 다하거나 폭약이 터질 때 파편이 사방으로 튄다', trigger: { kind: 'passive' }, icon: 'shrapnel' },
  { id: 'engineer_heavy_turret', classId: 'engineer', rank: 6, line: 0, name: '중포탑', description: '포탄을 쏘는 큰 포탑을 12초 동안 세운다', trigger: { kind: 'cooldown', cooldownSec: 40, condition: 'cluster', durationSec: 12 }, icon: 'heavy-turret' },
  { id: 'engineer_line_charge', classId: 'engineer', rank: 6, line: 1, name: '줄폭약', description: '적이 몰린 쪽으로 폭약 다섯 개를 줄지어 심고 차례로 터뜨린다', trigger: { kind: 'cooldown', cooldownSec: 22, condition: 'cluster' }, icon: 'line-charge' },
  { id: 'engineer_walking_turret', classId: 'engineer', rank: 7, line: 0, name: '걷는 포탑', description: '포탑이 다리로 분대를 따라온다', trigger: { kind: 'passive' }, icon: 'walking-turret' },
  { id: 'engineer_minefield', classId: 'engineer', rank: 7, line: 1, name: '지뢰밭', description: '걸어온 자리에 지뢰를 계속 떨군다', trigger: { kind: 'passive', condition: 'always' }, icon: 'minefield' },
];

/** 병장 진급 때 붙는 별명 후보 (자체 작성) [잠정] */
export const NICKNAMES: Readonly<Record<CombatClassId, readonly string[]>> = {
  assault: ['돌풍', '선봉', '철퇴', '들소', '불도저', '번개', '돌격대장', '야수'],
  infantry: ['발걸음', '들불', '참호', '새벽', '단단이', '행군', '말뚝', '한결'],
  rocketeer: ['화산', '대포알', '유성', '불꽃', '포대', '폭죽', '혜성', '굴뚝'],
  heavy: ['탱크', '굉음', '철벽', '소나기', '바위', '요새', '천둥', '큰북'],
  sniper: ['매눈', '그림자', '바늘', '송곳', '올빼미', '먼별', '한발', '고요'],
  support: ['구급상자', '등불', '수호', '천사', '반창고', '방패', '숨결', '약손'],
  engineer: ['망치', '톱니', '나사', '용접', '두더지', '설계도', '뚝딱', '도화선'],
};

/** 신병 모집 [잠정] */
export const RECRUIT = {
  /** 명단 최대 인원 */
  rosterMax: 20,
  /** 새 캠페인 시작 신병 수 [최소, 최대] */
  initialRoster: [6, 8] as const,
} as const;

export function classRule(id: ClassId): ClassRuleDef {
  const def = CLASS_RULES.find((c) => c.id === id);
  if (!def) throw new Error(`알 수 없는 병과: ${id}`);
  return def;
}

export function findAbility(id: string): AbilityDef | undefined {
  return ABILITIES.find((a) => a.id === id) ?? findMechAbility(id);
}

/**
 * 작전에서 실제로 쓰는 능력: 고른 능력에, 바탕 없이 고른 소령 능력 등이 함께 주는 능력(grants)을 더한다.
 * granted 는 더해진 것만 담는다. 이렇게 얻은 쿨다운 능력은 드물게 나간다 (abilities.ts createAbilityStates).
 */
export function withGranted(ids: readonly string[]): { all: string[]; granted: string[] } {
  const granted: string[] = [];
  for (const id of ids) {
    const g = findAbility(id)?.grants;
    if (g && !ids.includes(g.id) && !granted.includes(g.id) && !g.unless?.some((o) => ids.includes(o))) granted.push(g.id);
  }
  return { all: granted.length > 0 ? [...ids, ...granted] : ids.slice(), granted };
}

/** 해당 병과·계급의 능력 (고정 계급이면 1개, 선택 계급이면 2개, 신병·계급 0이면 없음) */
export function abilityOptions(classId: ClassId, rank: RankIndex): AbilityDef[] {
  return ABILITIES.filter((a) => a.classId === classId && a.rank === rank);
}

/**
 * 계급까지의 능력 목록을 갈래 지정으로 만든다 (측정·테스트용, 결정 54).
 * 고정 계급(1)은 모두 넣고, 2~7계급은 pick(계급)이 돌려준 갈래(0·1)를 넣는다.
 * 예: 돌파 갈래만 = abilitiesForLines('assault', 7, () => 0), 6계급만 방호 = (r) => (r === 6 ? 1 : 0)
 */
export function abilitiesForLines(classId: CombatClassId, rank: RankIndex, pick: (rank: RankIndex) => 0 | 1): string[] {
  const out: string[] = [];
  for (let r = 1; r <= rank; r++) {
    const opts = abilityOptions(classId, r as RankIndex);
    if (FIXED_ABILITY_RANKS.includes(r as RankIndex)) out.push(...opts.map((a) => a.id));
    else {
      const line = pick(r as RankIndex);
      const a = opts.find((x) => x.line === line);
      if (a) out.push(a.id);
    }
  }
  return out;
}

export function rankName(rank: RankIndex): string {
  return RANK_NAMES[rank];
}

export function isOfficerRank(rank: RankIndex): boolean {
  return rank >= OFFICER_MIN_RANK;
}

// ─── 병과 주무기와 장전 (분대 설계 3.4 결정 21, 3.5 결정 28) ─────────────

/**
 * 주무기 종류(계열 기본 총)별 탄창·장전 [잠정] (분대 설계 3.5·12.3). 예비 탄은 무한이고 탄창만 있다.
 * 화면 표시·출격 준비용 데이터로, 수치는 시뮬레이션 BALANCE.squadWeapons 에서 그대로 읽는다(두 곳이 어긋나지 않게).
 * 런 안의 장전 적용은 시뮬레이션이 한다(이중 적용 금지). 산탄총은 한 발씩 장전한다(reloadPerRound: 장전 시간이 한 발당).
 */
export const WEAPON_MAGAZINES: Readonly<Record<SquadWeaponKind, { magazine: number; reloadSec: number; reloadPerRound: boolean }>> = Object.fromEntries(
  (['rifle', 'shotgun', 'sniperRifle', 'mg'] as const).map((k) => {
    const w = BALANCE.squadWeapons[k];
    return [k, { magazine: w.magazine, reloadSec: w.reloadTime, reloadPerRound: w.reloadPerRound }];
  }),
) as Record<SquadWeaponKind, { magazine: number; reloadSec: number; reloadPerRound: boolean }>;

/** 장전 보정 출처 [잠정]: 소형 장비 확장 탄창(items.ts magazineMul), 개량 공방 급탄 장치·대용량 탄창 (05 5.2). 빠른 손은 결정 54로 없앴다 */
export const RELOAD_MODS = {
  foundryMagFeedReloadMul: 0.8,
  foundryExtendedMagMul: 1.25,
} as const;

export interface WeaponInfo {
  /** 표시명 (예: "레이저 산탄총") */
  name: string;
  kind: SquadWeaponKind;
  tier: WeaponTier;
  magazine: number;
  reloadSec: number;
  reloadPerRound: boolean;
  /** 무기 단계 배율 (결정 21: 단계는 한 발 피해·연사·탄속만 올린다. 퍼짐은 조준의 몫) */
  damageMul: number;
  fireRateMul: number;
  projectileSpeedMul: number;
  /** 병과 보조 무장 (로켓병: 로켓, 쿨다운형이라 장전 없음) */
  secondary?: 'rocket';
}

/**
 * 병과 × 무기 단계의 주무기 정보 (표시용). 무기 종류와 단계 배율은 시뮬레이션 수치(balance.ts)에서 읽어 한 곳에서만 정의한다.
 * mods 는 장비·능력·개량에 따른 탄창 배율과 장전 시간 배율 (곱으로 넘긴다).
 */
export function weaponInfo(classId: ClassId, tier: WeaponTier, mods: { magazineMul?: number; reloadMul?: number } = {}): WeaponInfo {
  const kind = BALANCE.classes[classId].weapon;
  const mag = WEAPON_MAGAZINES[kind];
  const t = BALANCE.weaponTiers[tier];
  return {
    name: weaponName(classId, tier),
    kind,
    tier,
    magazine: Math.round(mag.magazine * (mods.magazineMul ?? 1)),
    reloadSec: Math.round(mag.reloadSec * (mods.reloadMul ?? 1) * 100) / 100,
    reloadPerRound: mag.reloadPerRound,
    damageMul: t.damageMul,
    fireRateMul: Math.round((1 / t.cooldownMul) * 100) / 100,
    projectileSpeedMul: t.speedMul,
    ...(classId === 'rocketeer' ? { secondary: 'rocket' as const } : {}),
  };
}

// ─── 분대장 보너스와 HUD (07 3.4·9절) ─────────────────────

/** 분대장(출격 분대의 최고 계급 장교) 계급별 분대 보너스 [잠정]. 분대장이 활동 중일 때만 적용한다(시뮬레이션) */
export const COMMAND_BONUS: Readonly<Record<4 | 5 | 6 | 7, { aim: number; bleedOutSec: number; will: number }>> = {
  4: { aim: 3, bleedOutSec: 4, will: 3 },
  5: { aim: 4, bleedOutSec: 6, will: 5 },
  6: { aim: 5, bleedOutSec: 8, will: 7 },
  7: { aim: 6, bleedOutSec: 10, will: 10 },
};

/** 분대장 계급의 보너스 (장교가 아니면 null) */
export function commandBonus(rank: RankIndex): { aim: number; bleedOutSec: number; will: number } | null {
  return rank >= OFFICER_MIN_RANK ? COMMAND_BONUS[rank as 4 | 5 | 6 | 7] : null;
}

/** 초상화 HUD 카드에 그리는 능력 아이콘 수 (02 11.1) */
export const HUD_ABILITY_SLOTS = 4;

/**
 * HUD 에 보일 능력 순서 (07 9.1): 쿨다운·횟수 능력을 먼저(계급 높은 순), 그다음 패시브(계급 높은 순).
 * 알 수 없는 ID 는 뺀다. 카드에는 앞의 HUD_ABILITY_SLOTS 개만 그린다.
 */
export function hudAbilities(abilityIds: readonly string[]): AbilityDef[] {
  const defs = abilityIds.map((id) => findAbility(id)).filter((a): a is AbilityDef => a !== undefined);
  const active = (a: AbilityDef): number => (a.trigger.kind === 'passive' ? 1 : 0);
  return defs.sort((a, b) => active(a) - active(b) || b.rank - a.rank);
}
