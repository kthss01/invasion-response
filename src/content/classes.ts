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

/** 이 계급에 오르는 데 필요한 누적 경험치 (인덱스 = 계급) [잠정].
 * 결정 26(경험치는 대원별, 진급은 미션 뒤)에 맞춰 다시 잡았다. 한 작전 경험치는 최대 40(처치 상한 25 + 성공 15),
 * 보통 30 안팎으로 보고, 일병은 3~4번째 작전, 소위(장교)는 약 15번째, 소령은 약 40번째 작전에 오르도록 했다. */
export const RANK_XP: readonly number[] = [0, 100, 240, 420, 640, 900, 1200, 1540];

export const MAX_RANK: RankIndex = 7;

/** 첫 진급(일병)의 기본 능력, 소령의 최종 능력은 고정이고 상병~대위는 2택 1이다 (설계 3.2) */
export const FIXED_ABILITY_RANKS: readonly RankIndex[] = [1, 7];

/** 별명이 붙는 계급 (병장) */
export const NICKNAME_RANK: RankIndex = 3;

export interface AbilityDef {
  id: string;
  classId: CombatClassId;
  /** 이 능력을 얻는 계급 (1~7) */
  rank: RankIndex;
  name: string; // [잠정]
  /** 효과 설명. 실제 효과 수치는 시뮬레이션(작업 A)이 능력 ID 로 해석한다. */
  description: string;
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
 * 병과 능력 [잠정]. 계급 1·7은 고정 1개, 2~6은 2택 1. 원작 능력 이름을 쓰지 않는 자체 가안이다.
 * 장교 계급(4~)의 지휘 보너스는 계급에서 나오며(시뮬레이션), 능력과 별개다.
 */
export const ABILITIES: readonly AbilityDef[] = [
  // 돌격병
  { id: 'assault_close_quarters', classId: 'assault', rank: 1, name: '근접 전투 훈련', description: '산탄총 기본 숙련: 가까운 적 피해 소폭 증가' },
  { id: 'assault_breach_fire', classId: 'assault', rank: 2, name: '돌파 사격', description: '가까운 적에게 주는 피해 증가' },
  { id: 'assault_quick_recover', classId: 'assault', rank: 2, name: '재빠른 몸놀림', description: '피격 후 짧은 무적 시간' },
  { id: 'assault_dash', classId: 'assault', rank: 3, name: '전력 질주', description: '기동력 증가' },
  { id: 'assault_tough', classId: 'assault', rank: 3, name: '강인함', description: '최대 HP 증가' },
  { id: 'assault_buckshot', classId: 'assault', rank: 4, name: '대구경 산탄', description: '산탄 탄환 수 증가' },
  { id: 'assault_wide_spread', classId: 'assault', rank: 4, name: '넓은 살포', description: '산탄 원뿔 각도 확대' },
  { id: 'assault_quick_hands', classId: 'assault', rank: 5, name: '빠른 손', description: '장전 시간 −25%' },
  { id: 'assault_plating', classId: 'assault', rank: 5, name: '보강 판', description: '받는 피해 감소' },
  { id: 'assault_frenzy', classId: 'assault', rank: 6, name: '광폭 사격', description: '연사 속도 증가' },
  { id: 'assault_hold_on', classId: 'assault', rank: 6, name: '버티기', description: '쓰러질 피해를 작전당 1회 버틴다' },
  { id: 'assault_spearhead', classId: 'assault', rank: 7, name: '선봉', description: '처치할 때마다 잠깐 피해·속도 증가가 쌓인다' },
  // 중화기병
  { id: 'heavy_rocket_launcher', classId: 'heavy', rank: 1, name: '로켓 발사기', description: '주기적으로 밀집 지점에 로켓 발사' },
  { id: 'heavy_wide_blast', classId: 'heavy', rank: 2, name: '광역 탄두', description: '로켓 폭발 반경 증가' },
  { id: 'heavy_long_burst', classId: 'heavy', rank: 2, name: '긴 연사', description: '기관총 연사 지속 증가' },
  { id: 'heavy_extra_rocket', classId: 'heavy', rank: 3, name: '예비 로켓', description: '로켓 발사 수 +1' },
  { id: 'heavy_pinning_fire', classId: 'heavy', rank: 3, name: '제압 사격', description: '맞은 적 감속' },
  { id: 'heavy_corrode', classId: 'heavy', rank: 4, name: '부식 탄두', description: '로켓에 맞은 적이 받는 피해 증가' },
  { id: 'heavy_ammo_belt', classId: 'heavy', rank: 4, name: '탄띠 급탄', description: '재장전 시간 단축' },
  { id: 'heavy_shockwave', classId: 'heavy', rank: 5, name: '충격 탄두', description: '로켓이 적을 밀어낸다' },
  { id: 'heavy_bulwark', classId: 'heavy', rank: 5, name: '방벽 자세', description: '최대 HP와 방어 증가' },
  { id: 'heavy_barrage', classId: 'heavy', rank: 6, name: '일제 포격', description: '로켓을 연속으로 발사' },
  { id: 'heavy_braced', classId: 'heavy', rank: 6, name: '거치 사격', description: '기관총 퍼짐 감소' },
  { id: 'heavy_firestorm', classId: 'heavy', rank: 7, name: '화력 폭풍', description: '로켓 폭발이 잠깐 불길을 남긴다' },
  // 저격병
  { id: 'sniper_marksman', classId: 'sniper', rank: 1, name: '정밀 사수', description: '지휘·엘리트·원거리 개체 우선 조준' },
  { id: 'sniper_pierce', classId: 'sniper', rank: 2, name: '관통 탄', description: '관통 수 +1' },
  { id: 'sniper_swift_reload', classId: 'sniper', rank: 2, name: '신속 장전', description: '처치하면 재장전 단축' },
  { id: 'sniper_far_sight', classId: 'sniper', rank: 3, name: '먼 시야', description: '사거리 증가' },
  { id: 'sniper_steady_hand', classId: 'sniper', rank: 3, name: '흔들림 없는 손', description: '조준 추가 상승' },
  { id: 'sniper_priority', classId: 'sniper', rank: 4, name: '우선 표적', description: '엘리트·지휘 개체에 주는 피해 증가' },
  { id: 'sniper_twin_shot', classId: 'sniper', rank: 4, name: '쌍발', description: '한 번에 두 발 발사' },
  { id: 'sniper_mark', classId: 'sniper', rank: 5, name: '표적 지정', description: '맞은 적이 분대에게 받는 피해 증가' },
  { id: 'sniper_quick_hands', classId: 'sniper', rank: 5, name: '빠른 손', description: '장전 시간 −25%' },
  { id: 'sniper_finisher', classId: 'sniper', rank: 6, name: '마무리 사격', description: '체력이 낮은 적에게 큰 추가 피해' },
  { id: 'sniper_close_guard', classId: 'sniper', rank: 6, name: '근접 경계', description: '가까이 온 적에게 자동 대응 사격' },
  { id: 'sniper_chain_shot', classId: 'sniper', rank: 7, name: '연쇄 저격', description: '처치하면 즉시 다음 표적에 한 발 더' },
  // 지원병
  { id: 'support_medic_kit', classId: 'support', rank: 1, name: '의무 장비', description: '주기적 분대 회복, 쓰러진 대원 안정화' },
  { id: 'support_field_care', classId: 'support', rank: 2, name: '야전 처치', description: '분대 회복량 증가' },
  { id: 'support_long_smoke', classId: 'support', rank: 2, name: '지속 연막', description: '연막 지속 시간 증가' },
  { id: 'support_stabilize_reach', classId: 'support', rank: 3, name: '원격 지혈', description: '쓰러진 대원 안정화 거리 증가' },
  { id: 'support_dense_smoke', classId: 'support', rank: 3, name: '짙은 연막', description: '연막 안 피해 감소 증가' },
  { id: 'support_quick_care', classId: 'support', rank: 4, name: '빠른 처치', description: '회복 주기 단축' },
  { id: 'support_strong_back', classId: 'support', rank: 4, name: '튼튼한 등', description: '대원을 업었을 때 감속 완화' },
  { id: 'support_rally', classId: 'support', rank: 5, name: '재기', description: '쓰러진 대원을 작전당 1회 일으킨다' },
  { id: 'support_ammo_share', classId: 'support', rank: 5, name: '탄약 분배', description: '주변 대원의 장전 시간 −30%' },
  { id: 'support_combat_care', classId: 'support', rank: 6, name: '전투 처치', description: '회복할 때 분대 잠깐 가속' },
  { id: 'support_shelter', classId: 'support', rank: 6, name: '보호 장막', description: '연막 안 아군이 잠깐 피해를 받지 않는다' },
  { id: 'support_lifeline', classId: 'support', rank: 7, name: '생명선', description: '분대원의 출혈 시간이 크게 늘어난다' },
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
 * 주무기 종류별 탄창·장전 [잠정] (분대 설계 3.5). 예비 탄은 무한이고 탄창만 있다.
 * 화면 표시·출격 준비용 데이터다. 런 안의 장전 적용은 시뮬레이션이 한다(이중 적용 금지).
 * 산탄총은 한 발씩 장전한다(reloadPerRound: 장전 시간이 한 발당).
 */
export const WEAPON_MAGAZINES: Readonly<Record<SquadWeaponKind, { magazine: number; reloadSec: number; reloadPerRound: boolean }>> = {
  rifle: { magazine: 30, reloadSec: 1.6, reloadPerRound: false },
  shotgun: { magazine: 6, reloadSec: 0.4, reloadPerRound: true },
  sniperRifle: { magazine: 5, reloadSec: 2.2, reloadPerRound: false },
  mg: { magazine: 100, reloadSec: 3.5, reloadPerRound: false },
};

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
