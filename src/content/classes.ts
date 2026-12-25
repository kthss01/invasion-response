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

/** 첫 진급 때 배정되는 네 병과 (신병 제외) */
export const COMBAT_CLASSES = ['assault', 'heavy', 'sniper', 'support'] as const satisfies readonly ClassId[];
export type CombatClassId = (typeof COMBAT_CLASSES)[number];

/** 이 계급에 오르는 데 필요한 누적 경험치 (인덱스 = 계급) [잠정] (07 3.2).
 * 한 작전 경험치는 보통 35 안팎(처치 15 + 성공 15 + 전사자 없음 5), 최대 일반 45·스토리 60으로 보고,
 * 일병 3작전, 소위(장교) 약 15작전, 소령 약 32작전에 오르도록 했다. 캠페인 40~50작전에서 주력 대원이 끝 무렵 소령에 닿는다. */
export const RANK_XP: readonly number[] = [0, 100, 220, 360, 520, 700, 900, 1120];

export const MAX_RANK: RankIndex = 7;

/** 첫 진급(일병)의 기본 능력, 소령의 최종 능력은 고정이고 상병~대위는 2택 1이다 (설계 3.2). 고정 계급의 능력은 모두 얻는다(의무병 일병은 2개, 결정 45) */
export const FIXED_ABILITY_RANKS: readonly RankIndex[] = [1, 7];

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
  /** 분대 대원이 쓰러졌을 때 (의무병 사기 진작, 결정 45) */
  | 'allyDowned'
  /** 이 대원이 피격됐을 때 (돌격 재빠른 몸놀림·반격 충격, 결정 54) */
  | 'onHit'
  /** 대원 곁에 적이 붙었을 때 (저격 엄호 경계, 결정 54) */
  | 'enemyNearAlly'
  /** 쉬지 않고 사격 중일 때 (중화기 가속 사격, 결정 54) */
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
  /** 갈래 (결정 54, 07 4절): 2~6계급의 0 = 앞 갈래, 1 = 뒤 갈래 (CLASS_LINES). 고정 계급은 없음 */
  line?: 0 | 1;
  /** 총기 궁합 (결정 54): 이 계열 총일 때만 효과가 온전하다. 없으면 총과 무관 */
  gunFit?: { families: readonly GunFamily[]; note: string };
}

/** 병과별 두 갈래 이름 [잠정] (결정 54, 07 4절). 2~6계급마다 갈래 하나씩 고르고 섞어 고를 수 있다 */
export const CLASS_LINES: Readonly<Record<CombatClassId, readonly [string, string]>> = {
  assault: ['돌파', '생존'],
  heavy: ['로켓', '기관총'],
  sniper: ['한 발 처치', '분대 엄호'],
  support: ['치료·보호', '강화'],
};

/** 갈래 설명 (스킬 트리 화면용) [잠정] */
export const CLASS_LINE_NOTES: Readonly<Record<CombatClassId, readonly [string, string]>> = {
  assault: ['적진으로 파고들어 근거리 화력을 몰아친다', '둘러싸여도 쓰러지지 않고 버틴다'],
  heavy: ['로켓으로 밀집 지점을 지운다', '기관총으로 앞을 막고 묶어 둔다'],
  sniper: ['정예를 한 발에 지운다', '동료에게 붙는 적을 멈추고 끊어 낸다'],
  support: ['다친 대원을 살리고 분대를 지킨다', '분대 전체의 화력을 끌어올린다'],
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
  /** 첫 진급 때 병과 특성으로 더하는 값 (설계 3절 특성: 돌격 HP·이동↑, 중화기 이동↓, 저격 HP↓) */
  trait: { maxHp: number; mobility: number; defense: number };
}

export const CLASS_RULES: readonly ClassRuleDef[] = [
  { id: 'rookie', growth: { aim: [3, 4], maxHp: [3, 5], will: [2, 4], mobility: [0, 1] }, trait: { maxHp: 0, mobility: 0, defense: 0 } },
  { id: 'assault', growth: { aim: [2, 4], maxHp: [5, 7], will: [2, 4], mobility: [1, 2] }, trait: { maxHp: 10, mobility: 15, defense: 0 } },
  { id: 'heavy', growth: { aim: [2, 3], maxHp: [5, 7], will: [2, 3], mobility: [0, 1] }, trait: { maxHp: 10, mobility: -20, defense: 5 } },
  { id: 'sniper', growth: { aim: [4, 5], maxHp: [2, 4], will: [3, 5], mobility: [0, 1] }, trait: { maxHp: -10, mobility: 0, defense: 0 } },
  { id: 'support', growth: { aim: [3, 4], maxHp: [3, 5], will: [3, 5], mobility: [1, 1] }, trait: { maxHp: 0, mobility: 5, defense: 0 } },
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
 * 병과 능력 트리 [잠정] (대원 육성 설계 docs/design/07-soldier-progression.md 4절). 계급 1·7은 고정(의무병 일병만 2개), 2~6은 두 갈래(line) 중 1택.
 * 결정 54: 병과마다 성격이 다른 두 갈래(CLASS_LINES)로 짜고, 고르면 싸우는 모습이 달라지는 능력을 우선한다. 갈래를 섞어 골라도 된다.
 * 의무병 2~6계급은 회복·보호 계열 하나와 분대 강화 계열 하나 중 고른다 (결정 45, 07 4.4).
 * 원작 능력 이름을 쓰지 않는 자체 가안이다. 모든 능력은 자동 발동이다(패시브·쿨다운·작전당 횟수).
 * 장교 계급(4~)의 분대장 보너스는 계급에서 나오며(COMMAND_BONUS) 능력과 별개다.
 */
export const ABILITIES: readonly AbilityDef[] = [
  // 돌격병 — 근접 돌파 (산탄총). 갈래: 0 돌파 / 1 생존 (결정 54)
  { id: 'assault_close_quarters', classId: 'assault', rank: 1, name: '돌입', description: '12초마다 반경 150 안에 적이 3 이상이면 4초 동안 연사 +40%, 이동 +15%. 가장 가까운 적의 코앞까지 뛰쳐나가(최대 70) 쏘고, 끝나면 제자리로 돌아온다', trigger: { kind: 'cooldown', cooldownSec: 12, condition: 'enemiesNear', durationSec: 4 }, icon: 'breach' },
  { id: 'assault_breach_fire', classId: 'assault', rank: 2, line: 0, name: '돌파 사격', description: '반경 150 안의 적에게 피해 +20%, 맞은 적을 뒤로 밀어낸다', trigger: { kind: 'passive' }, icon: 'close-fire' },
  { id: 'assault_quick_recover', classId: 'assault', rank: 2, line: 1, name: '재빠른 몸놀림', description: '반경 150 안에 적이 있는 동안 자신과 반경 150 안 동료가 받는 피해 −15%. 피격 후 무적 시간 2배, 맞으면 1.5초 동안 이동 +25%·받는 피해 −30%로 빠져나온다', trigger: { kind: 'passive', condition: 'onHit' }, icon: 'dodge' },
  { id: 'assault_dash', classId: 'assault', rank: 3, line: 0, name: '전력 질주', description: '돌입 쿨다운 12초 → 8초, 뛰쳐나가는 거리 70 → 100, 돌입 중 이동 +15% 추가', trigger: { kind: 'passive' }, icon: 'sprint' },
  { id: 'assault_grit', classId: 'assault', rank: 3, line: 1, name: '투지', description: '반경 150 안의 적을 처치할 때마다 HP 2 회복', trigger: { kind: 'passive', condition: 'onKill' }, icon: 'heart' },
  { id: 'assault_buckshot', classId: 'assault', rank: 4, line: 0, name: '대구경 산탄', description: '굵은 알: 산탄 피해 +20%, 알마다 한 명을 더 뚫는다. 퍼짐 −25%로 앞의 적에게 모인다', trigger: { kind: 'passive' }, icon: 'pellets', gunFit: { families: ['shotgun'], note: '산탄총에만 붙는다' } },
  { id: 'assault_wide_spread', classId: 'assault', rank: 4, line: 1, name: '넓은 살포', description: '많은 알: 산탄 +4알, 퍼짐 +60%로 둘러싼 적을 한꺼번에 쏜다', trigger: { kind: 'passive' }, icon: 'cone', gunFit: { families: ['shotgun'], note: '산탄총에만 붙는다' } },
  { id: 'assault_hit_and_run', classId: 'assault', rank: 5, line: 0, name: '치고 빠지기', description: '처치하면 1초 동안 이동 +25%, 연사 +25% (처치가 이어지면 계속 유지)', trigger: { kind: 'passive', condition: 'onKill' }, icon: 'sprint-fire' },
  { id: 'assault_counter', classId: 'assault', rank: 5, line: 1, name: '반격 충격', description: '맞거나 막으면 반경 150 안의 적을 110 밀어내고 피해 20 (레이저 27, 펄스 36)을 준다 (5초마다)', trigger: { kind: 'cooldown', cooldownSec: 5, condition: 'onHit' }, icon: 'counter' },
  { id: 'assault_frenzy', classId: 'assault', rank: 6, line: 0, name: '광란 돌격', description: '돌입 중 처치할 때마다 돌입 +0.5초 (한 번에 최대 +3초)', trigger: { kind: 'passive', condition: 'onKill' }, icon: 'fury' },
  { id: 'assault_hold_on', classId: 'assault', rank: 6, line: 1, name: '버티기', description: '쓰러질 피해를 HP 1로 버티고, 맞은 뒤 무적이 2초 길어진다 (작전당 1회)', trigger: { kind: 'perMission', uses: 1, condition: 'lethalHit', durationSec: 2 }, icon: 'last-stand' },
  { id: 'assault_spearhead', classId: 'assault', rank: 7, name: '선봉', description: '처치마다 3초 동안 피해 +4% (최대 10중첩), 10중첩이면 이동 +10%', trigger: { kind: 'passive', condition: 'onKill' }, icon: 'spearhead' },
  // 중화기병 — 군중 제압 (중기관총 기본·경기관총 + 로켓). 갈래: 0 로켓 / 1 기관총 (결정 54)
  { id: 'heavy_rocket_launcher', classId: 'heavy', rank: 1, name: '로켓 발사기', description: '밀집 지점(반경 85에 적 5 이상)에 로켓 발사, 6초마다. 폭발 처치는 무기 파편을 남기지 않는다', trigger: { kind: 'cooldown', cooldownSec: 6, condition: 'cluster' }, icon: 'rocket' },
  { id: 'heavy_wide_blast', classId: 'heavy', rank: 2, line: 0, name: '광역 탄두', description: '로켓 폭발 반경 ×1.35', trigger: { kind: 'passive' }, icon: 'blast' },
  { id: 'heavy_spin_up', classId: 'heavy', rank: 2, line: 1, name: '가속 사격', description: '기관총을 쉬지 않고 쏘면 2초에 걸쳐 연사가 +30%까지 오른다. 멈추거나 장전하면 처음부터', trigger: { kind: 'passive', condition: 'sustainedFire' }, icon: 'burst', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_extra_rocket', classId: 'heavy', rank: 3, line: 0, name: '예비 로켓', description: '로켓을 한 번에 2발 쏜다. 두 번째는 첫 폭발 밖에서 적이 가장 몰린 곳으로 가고, 그런 곳이 없으면 나란히 나간다', trigger: { kind: 'passive' }, icon: 'rocket-2' },
  { id: 'heavy_pinning_fire', classId: 'heavy', rank: 3, line: 1, name: '제압 사격', description: '기관총에 맞은 적 1.5초 동안 감속 45% (기본 제압보다 강하게 묶는다)', trigger: { kind: 'passive' }, icon: 'pin', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_corrode', classId: 'heavy', rank: 4, line: 0, name: '부식 탄두', description: '로켓에 맞은 적이 5초 동안 받는 피해 +20%', trigger: { kind: 'passive' }, icon: 'acid' },
  { id: 'heavy_ammo_belt', classId: 'heavy', rank: 4, line: 1, name: '탄띠 급탄', description: '기관총 탄창 +20%, 장전 시간 −35%', trigger: { kind: 'passive' }, icon: 'belt', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_shockwave', classId: 'heavy', rank: 5, line: 0, name: '충격 탄두', description: '로켓이 반경 안 적을 밀어낸다', trigger: { kind: 'passive' }, icon: 'shock' },
  { id: 'heavy_suppress', classId: 'heavy', rank: 5, line: 1, name: '탄막', description: '10초마다 2초 동안 기관총이 좌우로 훑으며 두 배로 쏘고, 이때는 탄을 쓰지 않는다. 기관총에 맞은 원거리 적은 늘 1.5초 동안 조준하지 못한다', trigger: { kind: 'cooldown', cooldownSec: 10, condition: 'targetInRange', durationSec: 2 }, icon: 'suppress', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_barrage', classId: 'heavy', rank: 6, line: 0, name: '일제 포격', description: '사거리 안에 적 80 이상이나 보스가 있으면 1.5초 동안 로켓 6발 연속. 분대 체력이 절반 이하면 적 25부터 쏜다 (작전당 1회)', trigger: { kind: 'perMission', uses: 1, condition: 'massEnemies', durationSec: 1.5 }, icon: 'barrage' },
  { id: 'heavy_braced', classId: 'heavy', rank: 6, line: 1, name: '거치 사격', description: '걸으면서도 거치한 것처럼 쏜다: 멈춰 섰을 때의 피해와 정확도 그대로. 기관총 퍼짐 ×0.6', trigger: { kind: 'passive' }, icon: 'brace', gunFit: { families: ['mg'], note: '기관총(경·중기관총)만' } },
  { id: 'heavy_firestorm', classId: 'heavy', rank: 7, name: '화력 폭풍', description: '로켓 쿨다운 −25%, 폭발 자리에 3초 불길 (초당 15)', trigger: { kind: 'passive' }, icon: 'firestorm' },
  // 저격병 — 정예·지휘 개체·보스 (저격총·지정사수 소총). 갈래: 0 한 발 처치 / 1 분대 엄호 (결정 54)
  { id: 'sniper_marksman', classId: 'sniper', rank: 1, name: '정밀 사수', description: '8초마다 다음 한 발이 무리를 뚫고 표적까지 빗나가지 않고 날아간다. 피해 ×2.5. 정예·지휘 개체·보스·단단한 적을 먼저 노리고, 없으면 3초 기다렸다가 쏜다', trigger: { kind: 'cooldown', cooldownSec: 8, condition: 'targetInRange' }, icon: 'crosshair' },
  { id: 'sniper_pierce', classId: 'sniper', rank: 2, line: 0, name: '관통 탄', description: '관통 +1: 한 발이 줄지은 적을 꿰뚫는다', trigger: { kind: 'passive' }, icon: 'pierce' },
  { id: 'sniper_stagger', classId: 'sniper', rank: 2, line: 1, name: '경직탄', description: '저격이 맞은 자리 둘레 70 안의 적까지 0.8초 동안 멈춘다. 맞고 살아남은 적은 1초 (보스 제외)', trigger: { kind: 'passive' }, icon: 'stagger', gunFit: { families: ['sniper'], note: '저격총·지정사수 소총의 사격만' } },
  { id: 'sniper_steady_hand', classId: 'sniper', rank: 3, line: 0, name: '흔들림 없는 손', description: '조준 +10, 이동 중 퍼짐 증가 없음', trigger: { kind: 'passive' }, icon: 'steady' },
  { id: 'sniper_far_sight', classId: 'sniper', rank: 3, line: 1, name: '먼 시야', description: '사거리 ×1.2: 분대에 닿기 전에 먼저 끊는다', trigger: { kind: 'passive' }, icon: 'scope' },
  { id: 'sniper_priority', classId: 'sniper', rank: 4, line: 0, name: '우선 표적', description: '정예·지휘 개체·보스에게 피해 ×1.5', trigger: { kind: 'passive' }, icon: 'priority' },
  { id: 'sniper_twin_shot', classId: 'sniper', rank: 4, line: 1, name: '쌍발', description: '한 번에 두 발 발사 (한 발 피해 ×0.6, 발사당 ×1.2). 관통 탄이 두 줄로 나가 무리를 끊는다', trigger: { kind: 'passive' }, icon: 'twin' },
  { id: 'sniper_execute', classId: 'sniper', rank: 5, line: 0, name: '급소 사격', description: '정밀 사수의 강화 사격이 지나간 적을 모두 처치한다 (정예·지휘 개체·보스 제외)', trigger: { kind: 'passive' }, icon: 'execute', gunFit: { families: ['sniper'], note: '저격총·지정사수 소총의 사격만' } },
  { id: 'sniper_mark', classId: 'sniper', rank: 5, line: 1, name: '표적 지정', description: '가장 가까운 정예·지휘 개체·보스 하나가 6초 동안 분대에게 받는 피해 +25% (10초마다)', trigger: { kind: 'cooldown', cooldownSec: 10, condition: 'eliteInRange', durationSec: 6 }, icon: 'mark' },
  { id: 'sniper_finisher', classId: 'sniper', rank: 6, line: 0, name: '마무리 사격', description: 'HP 40% 이하인 적에게 피해 +60%', trigger: { kind: 'passive' }, icon: 'finisher' },
  { id: 'sniper_close_guard', classId: 'sniper', rank: 6, line: 1, name: '엄호 경계', description: '적이 아무 대원에게나 반경 120 안으로 붙으면 즉시 그 적에게 응사 1발 (4초마다)', trigger: { kind: 'cooldown', cooldownSec: 4, condition: 'enemyNearAlly' }, icon: 'guard' },
  { id: 'sniper_chain_shot', classId: 'sniper', rank: 7, name: '연쇄 저격', description: '처치하면 즉시 다음 표적에 한 발 더 (사격 한 번에 한 번)', trigger: { kind: 'passive', condition: 'onKill' }, icon: 'chain' },
  // 의무병 — 회복 + 분대 강화 (돌격소총·전투소총·카빈, 결정 43·45). 2~6계급 갈래: 0 치료·보호 / 1 강화
  { id: 'support_medic_kit', classId: 'support', rank: 1, name: '의무 장비', description: '반경 220 안 분대 회복 12, 쓰러진 대원 안정화 (다친 대원이 있으면 8초마다)', trigger: { kind: 'cooldown', cooldownSec: 8, condition: 'woundedAllyNear' }, icon: 'medic' },
  { id: 'support_field_command', classId: 'support', rank: 1, name: '야전 지휘', description: '반경 200 안 대원 연사 +10%, 조준 +5 (의무병이 쓰러지면 꺼진다)', trigger: { kind: 'passive', condition: 'always' }, icon: 'command-aura' },
  { id: 'support_field_care', classId: 'support', rank: 2, line: 0, name: '야전 처치', description: '회복량 ×1.5', trigger: { kind: 'passive' }, icon: 'heal-plus' },
  { id: 'support_combat_stim', classId: 'support', rank: 2, line: 1, name: '전투 자극제', description: '10초마다 반경 200 안 대원 4초 동안 연사 +25%, 장전 시간 −30%', trigger: { kind: 'cooldown', cooldownSec: 10, condition: 'enemiesNear', durationSec: 4 }, icon: 'stim' },
  { id: 'support_long_smoke', classId: 'support', rank: 3, line: 0, name: '연막 차장', description: '분대 HP 50% 이하 또는 원거리 적 3 이상이면 6초 연막: 연막 안 원거리 피해 −40% (작전당 2회)', trigger: { kind: 'perMission', uses: 2, condition: 'rangedThreat', durationSec: 6 }, icon: 'smoke' },
  { id: 'support_target_share', classId: 'support', rank: 3, line: 1, name: '표적 공유', description: '의무병이 맞힌 적이 3초 동안 분대에게 받는 피해 +15%', trigger: { kind: 'passive' }, icon: 'target-share' },
  { id: 'support_quick_care', classId: 'support', rank: 4, line: 0, name: '빠른 처치', description: '회복 주기 ×0.75', trigger: { kind: 'passive' }, icon: 'quick-heal' },
  { id: 'support_ammo_share', classId: 'support', rank: 4, line: 1, name: '탄약 분배', description: '반경 200 안 대원 장전 시간 −30%', trigger: { kind: 'passive' }, icon: 'ammo' },
  { id: 'support_rally', classId: 'support', rank: 5, line: 0, name: '재기', description: '안정화된 쓰러진 대원을 HP 30%로 일으킨다 (작전당 1회)', trigger: { kind: 'perMission', uses: 1, condition: 'stabilizedAllyNear' }, icon: 'rally' },
  { id: 'support_morale', classId: 'support', rank: 5, line: 1, name: '사기 진작', description: '대원이 쓰러지면 나머지 대원 6초 동안 피해 +20%, 받는 피해 −15%', trigger: { kind: 'passive', condition: 'allyDowned' }, icon: 'morale' },
  { id: 'support_shelter', classId: 'support', rank: 6, line: 0, name: '보호 장막', description: '분대 HP 35% 이하면 4초 동안 분대가 피해를 받지 않는다 (작전당 1회)', trigger: { kind: 'perMission', uses: 1, condition: 'squadHpLow', durationSec: 4 }, icon: 'shelter' },
  { id: 'support_combat_care', classId: 'support', rank: 6, line: 1, name: '전투 처치', description: '회복한 뒤 3초 동안 분대 이동 +15%, 연사 +10%', trigger: { kind: 'passive', condition: 'onHeal' }, icon: 'adrenaline' },
  { id: 'support_lifeline', classId: 'support', rank: 7, name: '생명선', description: '분대 출혈 시간 +50%, 회복할 때 쓰러진 대원도 HP 10 회복', trigger: { kind: 'passive' }, icon: 'lifeline' },
];

/** 병장 진급 때 붙는 별명 후보 (자체 작성) [잠정] */
export const NICKNAMES: Readonly<Record<CombatClassId, readonly string[]>> = {
  assault: ['돌풍', '선봉', '철퇴', '들소', '불도저', '번개', '돌격대장', '야수'],
  heavy: ['포대', '탱크', '굉음', '철벽', '화산', '대포알', '요새', '천둥'],
  sniper: ['매눈', '그림자', '바늘', '송곳', '올빼미', '먼별', '한발', '고요'],
  support: ['구급상자', '등불', '수호', '천사', '반창고', '방패', '숨결', '약손'],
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

/** 해당 병과·계급의 능력 (고정 계급이면 1개, 선택 계급이면 2개, 신병·계급 0이면 없음) */
export function abilityOptions(classId: ClassId, rank: RankIndex): AbilityDef[] {
  return ABILITIES.filter((a) => a.classId === classId && a.rank === rank);
}

/**
 * 계급까지의 능력 목록을 갈래 지정으로 만든다 (측정·테스트용, 결정 54).
 * 고정 계급(1·7)은 모두 넣고, 2~6계급은 pick(계급)이 돌려준 갈래(0·1)를 넣는다.
 * 예: 돌파 갈래만 = abilitiesForLines('assault', 7, () => 0), 6계급만 생존 = (r) => (r === 6 ? 1 : 0)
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

/** 장전 보정 출처 [잠정]: 소형 장비 확장 탄창(items.ts magazineMul), 능력 탄약 분배, 개량 공방 급탄 장치·대용량 탄창 (05 5.2). 빠른 손은 결정 54로 없앴다 */
export const RELOAD_MODS = {
  ammoShareReloadMul: 0.7,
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
  /** 병과 보조 무장 (중화기병: 로켓, 쿨다운형이라 장전 없음) */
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
    ...(classId === 'heavy' ? { secondary: 'rocket' as const } : {}),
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
