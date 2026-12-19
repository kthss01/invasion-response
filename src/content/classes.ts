// 병과·계급·능력·능력치·모집 규칙 데이터 (분대 메타). 설계: docs/design/02-squad-system.md 3·3.1·3.2·3.3·7절.
// XCOM: Enemy Unknown 의 구조(신병 → 첫 진급 때 병과 배정, 계급마다 능력 선택, 진급 때 능력치 상승, 사병 4 + 장교 4 계급,
// 병장이 되면 별명)만 참고했다. 병과·능력·별명은 자체 가안이며 원작 명칭을 쓰지 않는다. 모든 명칭과 수치는 [잠정]이다.
// 화면 표시명(병과·계급 이름)은 src/content/content.ts 가 원본이고, 여기서는 규칙 데이터만 둔다.
import type { ClassId, MaterialId, RankIndex, WeaponTier } from '../squad/contract';
import { OFFICER_MIN_RANK } from '../squad/contract';
import { BALANCE } from './balance';
import type { SquadWeaponKind } from './balance';
import { RANK_NAMES, weaponName } from './content';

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
  | 'allyDowned';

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
}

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
 * 병과 능력 트리 [잠정] (대원 육성 설계 docs/design/07-soldier-progression.md 4절). 계급 1·7은 고정(의무병 일병만 2개), 2~6은 2택 1.
 * 의무병 2~6계급은 회복·보호 계열 하나와 분대 강화 계열 하나 중 고른다 (결정 45, 07 4.4).
 * 원작 능력 이름을 쓰지 않는 자체 가안이다. 모든 능력은 자동 발동이다(패시브·쿨다운·작전당 횟수).
 * 장교 계급(4~)의 분대장 보너스는 계급에서 나오며(COMMAND_BONUS) 능력과 별개다.
 */
export const ABILITIES: readonly AbilityDef[] = [
  // 돌격병 — 근접 돌파 (산탄총)
  { id: 'assault_close_quarters', classId: 'assault', rank: 1, name: '돌입', description: '4초 동안 연사 속도 +40%, 이동 +15% (반경 150 안에 적 3 이상일 때, 12초마다)', trigger: { kind: 'cooldown', cooldownSec: 12, condition: 'enemiesNear', durationSec: 4 }, icon: 'breach' },
  { id: 'assault_breach_fire', classId: 'assault', rank: 2, name: '돌파 사격', description: '반경 150 안의 적에게 주는 피해 +20%', trigger: { kind: 'passive' }, icon: 'close-fire' },
  { id: 'assault_quick_recover', classId: 'assault', rank: 2, name: '재빠른 몸놀림', description: '피격 후 무적 시간 2배', trigger: { kind: 'passive' }, icon: 'dodge' },
  { id: 'assault_dash', classId: 'assault', rank: 3, name: '전력 질주', description: '돌입 쿨다운 12초 → 8초, 돌입 중 이동 +15% 추가', trigger: { kind: 'passive' }, icon: 'sprint' },
  { id: 'assault_tough', classId: 'assault', rank: 3, name: '강인함', description: '최대 HP +25', trigger: { kind: 'passive' }, icon: 'heart' },
  { id: 'assault_buckshot', classId: 'assault', rank: 4, name: '대구경 산탄', description: '산탄: 산탄 +2알 / 슬러그: 한 발 피해 +15%', trigger: { kind: 'passive' }, icon: 'pellets' },
  { id: 'assault_wide_spread', classId: 'assault', rank: 4, name: '넓은 살포', description: '산탄: 산탄 원뿔 ×1.4 / 슬러그: 관통 +1', trigger: { kind: 'passive' }, icon: 'cone' },
  { id: 'assault_quick_hands', classId: 'assault', rank: 5, name: '빠른 손', description: '장전 시간 −25%', trigger: { kind: 'passive' }, icon: 'reload' },
  { id: 'assault_plating', classId: 'assault', rank: 5, name: '보강 판', description: '받는 피해 −15%', trigger: { kind: 'passive' }, icon: 'plate' },
  { id: 'assault_frenzy', classId: 'assault', rank: 6, name: '광폭 사격', description: '연사 속도 +25%', trigger: { kind: 'passive' }, icon: 'fury' },
  { id: 'assault_hold_on', classId: 'assault', rank: 6, name: '버티기', description: '쓰러질 피해를 HP 1로 버티고 2초 무적 (작전당 1회)', trigger: { kind: 'perMission', uses: 1, condition: 'lethalHit', durationSec: 2 }, icon: 'last-stand' },
  { id: 'assault_spearhead', classId: 'assault', rank: 7, name: '선봉', description: '처치마다 3초 동안 피해 +4% (최대 10중첩), 10중첩이면 이동 +10%', trigger: { kind: 'passive', condition: 'onKill' }, icon: 'spearhead' },
  // 중화기병 — 군중 제압 (기관총 + 로켓)
  { id: 'heavy_rocket_launcher', classId: 'heavy', rank: 1, name: '로켓 발사기', description: '밀집 지점(반경 85에 적 5 이상)에 로켓 발사, 6초마다. 폭발 처치는 무기 파편을 남기지 않는다', trigger: { kind: 'cooldown', cooldownSec: 6, condition: 'cluster' }, icon: 'rocket' },
  { id: 'heavy_wide_blast', classId: 'heavy', rank: 2, name: '광역 탄두', description: '로켓 폭발 반경 ×1.35', trigger: { kind: 'passive' }, icon: 'blast' },
  { id: 'heavy_long_burst', classId: 'heavy', rank: 2, name: '긴 연사', description: '기관총 연사 속도 +15%', trigger: { kind: 'passive' }, icon: 'burst' },
  { id: 'heavy_extra_rocket', classId: 'heavy', rank: 3, name: '예비 로켓', description: '로켓을 한 번에 2발 발사', trigger: { kind: 'passive' }, icon: 'rocket-2' },
  { id: 'heavy_pinning_fire', classId: 'heavy', rank: 3, name: '제압 사격', description: '기관총에 맞은 적 1초 동안 감속 25%', trigger: { kind: 'passive' }, icon: 'pin' },
  { id: 'heavy_corrode', classId: 'heavy', rank: 4, name: '부식 탄두', description: '로켓에 맞은 적이 5초 동안 받는 피해 +20%', trigger: { kind: 'passive' }, icon: 'acid' },
  { id: 'heavy_ammo_belt', classId: 'heavy', rank: 4, name: '탄띠 급탄', description: '기관총 탄창 +20%, 장전 시간 −35%', trigger: { kind: 'passive' }, icon: 'belt' },
  { id: 'heavy_shockwave', classId: 'heavy', rank: 5, name: '충격 탄두', description: '로켓이 반경 안 적을 밀어낸다', trigger: { kind: 'passive' }, icon: 'shock' },
  { id: 'heavy_bulwark', classId: 'heavy', rank: 5, name: '방벽 자세', description: '최대 HP +20, 받는 피해 −10%', trigger: { kind: 'passive' }, icon: 'bulwark' },
  { id: 'heavy_barrage', classId: 'heavy', rank: 6, name: '일제 포격', description: '적 25 이상 또는 보스가 사거리 안이면 1.5초 동안 로켓 6발 연속 (작전당 1회)', trigger: { kind: 'perMission', uses: 1, condition: 'massEnemies', durationSec: 1.5 }, icon: 'barrage' },
  { id: 'heavy_braced', classId: 'heavy', rank: 6, name: '거치 사격', description: '기관총 퍼짐 ×0.6, 중기관총 거치 대기 0.5초 → 0초', trigger: { kind: 'passive' }, icon: 'brace' },
  { id: 'heavy_firestorm', classId: 'heavy', rank: 7, name: '화력 폭풍', description: '로켓 쿨다운 −25%, 폭발 자리에 3초 불길 (초당 15)', trigger: { kind: 'passive' }, icon: 'firestorm' },
  // 저격병 — 고가치 표적 (저격총)
  { id: 'sniper_marksman', classId: 'sniper', rank: 1, name: '정밀 사수', description: '지휘·엘리트·원거리 개체 우선 조준. 8초마다 다음 한 발이 퍼짐 0, 피해 ×2.5', trigger: { kind: 'cooldown', cooldownSec: 8, condition: 'targetInRange' }, icon: 'crosshair' },
  { id: 'sniper_pierce', classId: 'sniper', rank: 2, name: '관통 탄', description: '관통 +1', trigger: { kind: 'passive' }, icon: 'pierce' },
  { id: 'sniper_swift_reload', classId: 'sniper', rank: 2, name: '신속 장전', description: '처치하면 다음 발 간격 −50%', trigger: { kind: 'passive', condition: 'onKill' }, icon: 'swift' },
  { id: 'sniper_far_sight', classId: 'sniper', rank: 3, name: '먼 시야', description: '사거리 ×1.2', trigger: { kind: 'passive' }, icon: 'scope' },
  { id: 'sniper_steady_hand', classId: 'sniper', rank: 3, name: '흔들림 없는 손', description: '조준 +10, 이동 중 퍼짐 증가 없음', trigger: { kind: 'passive' }, icon: 'steady' },
  { id: 'sniper_priority', classId: 'sniper', rank: 4, name: '우선 표적', description: '엘리트·지휘 개체·보스에게 피해 ×1.5', trigger: { kind: 'passive' }, icon: 'priority' },
  { id: 'sniper_twin_shot', classId: 'sniper', rank: 4, name: '쌍발', description: '한 번에 두 발 발사', trigger: { kind: 'passive' }, icon: 'twin' },
  { id: 'sniper_quick_hands', classId: 'sniper', rank: 5, name: '빠른 손', description: '장전 시간 −25%', trigger: { kind: 'passive' }, icon: 'reload' },
  { id: 'sniper_mark', classId: 'sniper', rank: 5, name: '표적 지정', description: '엘리트·지휘 개체·보스가 6초 동안 분대에게 받는 피해 +25% (10초마다)', trigger: { kind: 'cooldown', cooldownSec: 10, condition: 'eliteInRange', durationSec: 6 }, icon: 'mark' },
  { id: 'sniper_finisher', classId: 'sniper', rank: 6, name: '마무리 사격', description: 'HP 30% 이하인 적에게 피해 +60%', trigger: { kind: 'passive' }, icon: 'finisher' },
  { id: 'sniper_close_guard', classId: 'sniper', rank: 6, name: '근접 경계', description: '적이 반경 120 안에 들어오면 즉시 응사 1발 (4초마다)', trigger: { kind: 'cooldown', cooldownSec: 4, condition: 'enemyClose' }, icon: 'guard' },
  { id: 'sniper_chain_shot', classId: 'sniper', rank: 7, name: '연쇄 저격', description: '처치하면 즉시 다음 표적에 한 발 더 (연쇄 최대 3)', trigger: { kind: 'passive', condition: 'onKill' }, icon: 'chain' },
  // 의무병 — 회복 + 분대 강화 (돌격소총·전투소총·카빈, 결정 43·45). 2~6계급: 앞이 회복·보호 계열, 뒤가 강화 계열
  { id: 'support_medic_kit', classId: 'support', rank: 1, name: '의무 장비', description: '반경 220 안 분대 회복 12, 쓰러진 대원 안정화 (다친 대원이 있으면 8초마다)', trigger: { kind: 'cooldown', cooldownSec: 8, condition: 'woundedAllyNear' }, icon: 'medic' },
  { id: 'support_field_command', classId: 'support', rank: 1, name: '야전 지휘', description: '반경 200 안 대원 연사 +10%, 조준 +5 (의무병이 쓰러지면 꺼진다)', trigger: { kind: 'passive', condition: 'always' }, icon: 'crosshair' }, // 아이콘 임시 공유: 새 도안 command-aura 요청 중
  { id: 'support_field_care', classId: 'support', rank: 2, name: '야전 처치', description: '회복량 ×1.5', trigger: { kind: 'passive' }, icon: 'heal-plus' },
  { id: 'support_combat_stim', classId: 'support', rank: 2, name: '전투 자극제', description: '10초마다 반경 200 안 대원 4초 동안 연사 +25%, 장전 시간 −30%', trigger: { kind: 'cooldown', cooldownSec: 10, condition: 'enemiesNear', durationSec: 4 }, icon: 'burst' }, // 아이콘 임시 공유: 새 도안 stim 요청 중
  { id: 'support_long_smoke', classId: 'support', rank: 3, name: '연막 차장', description: '분대 HP 50% 이하 또는 원거리 적 3 이상이면 6초 연막: 연막 안 원거리 피해 −40% (작전당 2회)', trigger: { kind: 'perMission', uses: 2, condition: 'rangedThreat', durationSec: 6 }, icon: 'smoke' },
  { id: 'support_target_share', classId: 'support', rank: 3, name: '표적 공유', description: '의무병이 맞힌 적이 3초 동안 분대에게 받는 피해 +15%', trigger: { kind: 'passive' }, icon: 'mark' }, // 아이콘 임시 공유: 새 도안 target-share 요청 중
  { id: 'support_quick_care', classId: 'support', rank: 4, name: '빠른 처치', description: '회복 주기 ×0.75', trigger: { kind: 'passive' }, icon: 'quick-heal' },
  { id: 'support_ammo_share', classId: 'support', rank: 4, name: '탄약 분배', description: '반경 200 안 대원 장전 시간 −30%', trigger: { kind: 'passive' }, icon: 'ammo' },
  { id: 'support_rally', classId: 'support', rank: 5, name: '재기', description: '안정화된 쓰러진 대원을 HP 30%로 일으킨다 (작전당 1회)', trigger: { kind: 'perMission', uses: 1, condition: 'stabilizedAllyNear' }, icon: 'rally' },
  { id: 'support_morale', classId: 'support', rank: 5, name: '사기 진작', description: '대원이 쓰러지면 나머지 대원 6초 동안 피해 +20%, 받는 피해 −15%', trigger: { kind: 'passive', condition: 'allyDowned' }, icon: 'spearhead' }, // 아이콘 임시 공유: 새 도안 morale 요청 중
  { id: 'support_shelter', classId: 'support', rank: 6, name: '보호 장막', description: '분대 HP 35% 이하면 4초 동안 분대가 피해를 받지 않는다 (작전당 1회)', trigger: { kind: 'perMission', uses: 1, condition: 'squadHpLow', durationSec: 4 }, icon: 'shelter' },
  { id: 'support_combat_care', classId: 'support', rank: 6, name: '전투 처치', description: '회복한 뒤 3초 동안 분대 이동 +15%, 연사 +10%', trigger: { kind: 'passive', condition: 'onHeal' }, icon: 'adrenaline' },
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
  cost: { sample: 25 } as Partial<Record<MaterialId, number>>,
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
  return ABILITIES.find((a) => a.id === id);
}

/** 해당 병과·계급의 능력 (고정 계급이면 1개, 선택 계급이면 2개, 신병·계급 0이면 없음) */
export function abilityOptions(classId: ClassId, rank: RankIndex): AbilityDef[] {
  return ABILITIES.filter((a) => a.classId === classId && a.rank === rank);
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

/** 장전 보정 출처 [잠정]: 소형 장비 확장 탄창(items.ts magazineMul), 능력 빠른 손·탄약 분배, 개량 공방 급탄 장치·대용량 탄창 (05 5.2) */
export const RELOAD_MODS = {
  quickHandsReloadMul: 0.75,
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
