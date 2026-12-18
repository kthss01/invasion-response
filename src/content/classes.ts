// 병과·계급·능력·모집 데이터 (분대 메타). 설계: docs/design/02-squad-system.md 3·3.1·7절.
// XCOM: Enemy Unknown 의 구조(신병 → 첫 진급 때 병과 배정, 계급마다 능력 2택 1, 진급 때 조준 상승)만 참고했다.
// 병과·능력·계급 명칭은 자체 가안이며 원작 명칭을 쓰지 않는다. 모든 명칭과 수치는 [잠정]이다.
import type { ClassId, MaterialId, RankIndex } from '../squad/contract';

/** 첫 진급 때 배정되는 네 병과 (신병 제외) */
export const COMBAT_CLASSES = ['assault', 'heavy', 'sniper', 'support'] as const satisfies readonly ClassId[];
export type CombatClassId = (typeof COMBAT_CLASSES)[number];

export interface RankDef {
  rank: RankIndex;
  name: string; // [잠정]
  /** 이 계급에 오르는 데 필요한 누적 경험치 */
  xp: number;
}

// [잠정] 6계급. 한 작전에 쌓이는 경험치(처치 상한 + 완료 보너스)를 약 80~100으로 보고,
// 1계급은 첫 성공 작전, 5계급은 8~10번째 작전쯤에 오르도록 잡았다.
export const RANKS: readonly RankDef[] = [
  { rank: 0, name: '신병', xp: 0 },
  { rank: 1, name: '일병', xp: 40 },
  { rank: 2, name: '상병', xp: 120 },
  { rank: 3, name: '병장', xp: 250 },
  { rank: 4, name: '하사', xp: 450 },
  { rank: 5, name: '중사', xp: 750 },
];

export const MAX_RANK: RankIndex = 5;

export interface AbilityDef {
  id: string;
  classId: CombatClassId;
  /** 이 능력을 고를 수 있는 계급 (1~5) */
  rank: RankIndex;
  name: string; // [잠정]
  /** 효과 설명. 실제 효과 수치는 시뮬레이션(작업 A)이 능력 ID 로 해석한다. */
  description: string;
}

export interface ClassDef {
  id: ClassId;
  name: string; // [잠정]
  role: string;
  /** 무기 종류 이름 (무기 단계 이름과 합쳐 표시한다. 예: "재래식 산탄총") */
  weaponName: string;
  /** 진급 1회당 조준 상승 [최소, 최대] (정수, 양 끝 포함) */
  aimGainPerRank: readonly [number, number];
}

export const CLASSES: readonly ClassDef[] = [
  { id: 'rookie', name: '신병', role: '병과 미배정', weaponName: '소총', aimGainPerRank: [3, 4] },
  { id: 'assault', name: '돌격병', role: '근접 돌파', weaponName: '산탄총', aimGainPerRank: [3, 4] },
  { id: 'heavy', name: '중화기병', role: '군중 제압', weaponName: '기관총', aimGainPerRank: [2, 3] },
  { id: 'sniper', name: '저격병', role: '고가치 표적', weaponName: '저격총', aimGainPerRank: [4, 5] },
  { id: 'support', name: '지원병', role: '생존 담당', weaponName: '소총', aimGainPerRank: [3, 4] },
];

/** 조준 능력치 범위 [잠정]. 상한 100이면 흩어짐 0 (설계 3.1) */
export const AIM = { recruitMin: 60, recruitMax: 70, cap: 100 } as const;

/** 계급마다 2택 1 능력 [잠정]. 원작 능력 이름을 쓰지 않는 자체 가안이다. */
export const ABILITIES: readonly AbilityDef[] = [
  // 돌격병
  { id: 'assault_breach_fire', classId: 'assault', rank: 1, name: '돌파 사격', description: '가까운 적에게 주는 피해 증가' },
  { id: 'assault_quick_recover', classId: 'assault', rank: 1, name: '재빠른 몸놀림', description: '피격 후 짧은 무적 시간' },
  { id: 'assault_dash', classId: 'assault', rank: 2, name: '전력 질주', description: '분대 이동 속도 보너스 증가' },
  { id: 'assault_tough', classId: 'assault', rank: 2, name: '강인함', description: '최대 HP 증가' },
  { id: 'assault_buckshot', classId: 'assault', rank: 3, name: '대구경 산탄', description: '산탄 탄환 수 증가' },
  { id: 'assault_wide_spread', classId: 'assault', rank: 3, name: '넓은 살포', description: '산탄 원뿔 각도 확대' },
  { id: 'assault_momentum', classId: 'assault', rank: 4, name: '돌진 탄력', description: '처치하면 잠깐 이동 가속' },
  { id: 'assault_plating', classId: 'assault', rank: 4, name: '보강 판', description: '받는 피해 감소' },
  { id: 'assault_frenzy', classId: 'assault', rank: 5, name: '광폭 사격', description: '연사 속도 증가' },
  { id: 'assault_hold_on', classId: 'assault', rank: 5, name: '버티기', description: '쓰러질 피해를 작전당 1회 버틴다' },
  // 중화기병
  { id: 'heavy_wide_blast', classId: 'heavy', rank: 1, name: '광역 탄두', description: '로켓 폭발 반경 증가' },
  { id: 'heavy_long_burst', classId: 'heavy', rank: 1, name: '긴 연사', description: '기관총 연사 지속 증가' },
  { id: 'heavy_extra_rocket', classId: 'heavy', rank: 2, name: '예비 로켓', description: '로켓 발사 수 +1' },
  { id: 'heavy_pinning_fire', classId: 'heavy', rank: 2, name: '제압 사격', description: '맞은 적 감속' },
  { id: 'heavy_corrode', classId: 'heavy', rank: 3, name: '부식 탄두', description: '로켓에 맞은 적이 받는 피해 증가' },
  { id: 'heavy_ammo_belt', classId: 'heavy', rank: 3, name: '탄띠 급탄', description: '재장전 시간 단축' },
  { id: 'heavy_shockwave', classId: 'heavy', rank: 4, name: '충격 탄두', description: '로켓이 적을 밀어낸다' },
  { id: 'heavy_bulwark', classId: 'heavy', rank: 4, name: '방벽 자세', description: '최대 HP와 피해 감소 증가' },
  { id: 'heavy_barrage', classId: 'heavy', rank: 5, name: '일제 포격', description: '로켓을 연속으로 발사' },
  { id: 'heavy_braced', classId: 'heavy', rank: 5, name: '거치 사격', description: '기관총 퍼짐 감소' },
  // 저격병
  { id: 'sniper_pierce', classId: 'sniper', rank: 1, name: '관통 탄', description: '관통 수 +1' },
  { id: 'sniper_swift_reload', classId: 'sniper', rank: 1, name: '신속 장전', description: '처치하면 재장전 단축' },
  { id: 'sniper_far_sight', classId: 'sniper', rank: 2, name: '먼 시야', description: '사거리 증가' },
  { id: 'sniper_steady_hand', classId: 'sniper', rank: 2, name: '흔들림 없는 손', description: '조준 추가 상승' },
  { id: 'sniper_priority', classId: 'sniper', rank: 3, name: '우선 표적', description: '엘리트·지휘 개체에 주는 피해 증가' },
  { id: 'sniper_twin_shot', classId: 'sniper', rank: 3, name: '쌍발', description: '한 번에 두 발 발사' },
  { id: 'sniper_mark', classId: 'sniper', rank: 4, name: '표적 지정', description: '맞은 적이 분대에게 받는 피해 증가' },
  { id: 'sniper_low_profile', classId: 'sniper', rank: 4, name: '낮은 자세', description: '적이 덜 노린다' },
  { id: 'sniper_finisher', classId: 'sniper', rank: 5, name: '마무리 사격', description: '체력이 낮은 적에게 큰 추가 피해' },
  { id: 'sniper_close_guard', classId: 'sniper', rank: 5, name: '근접 경계', description: '가까이 온 적에게 자동 대응 사격' },
  // 지원병
  { id: 'support_field_care', classId: 'support', rank: 1, name: '야전 처치', description: '분대 회복량 증가' },
  { id: 'support_long_smoke', classId: 'support', rank: 1, name: '지속 연막', description: '연막 지속 시간 증가' },
  { id: 'support_stabilize_reach', classId: 'support', rank: 2, name: '원격 지혈', description: '쓰러진 대원 안정화 거리 증가' },
  { id: 'support_dense_smoke', classId: 'support', rank: 2, name: '짙은 연막', description: '연막 안 피해 감소 증가' },
  { id: 'support_quick_care', classId: 'support', rank: 3, name: '빠른 처치', description: '회복 주기 단축' },
  { id: 'support_strong_back', classId: 'support', rank: 3, name: '튼튼한 등', description: '대원을 업었을 때 감속 완화' },
  { id: 'support_rally', classId: 'support', rank: 4, name: '재기', description: '쓰러진 대원을 작전당 1회 일으킨다' },
  { id: 'support_aid_drone', classId: 'support', rank: 4, name: '구호 드론', description: '회복 드론을 데리고 다닌다' },
  { id: 'support_combat_care', classId: 'support', rank: 5, name: '전투 처치', description: '회복할 때 분대 잠깐 가속' },
  { id: 'support_shelter', classId: 'support', rank: 5, name: '보호 장막', description: '연막 안 아군이 잠깐 피해를 받지 않는다' },
];

/** 신병 모집 [잠정] */
export const RECRUIT = {
  cost: { sample: 25 } as Partial<Record<MaterialId, number>>,
  /** 명단 최대 인원 */
  rosterMax: 20,
  /** 새 캠페인 시작 신병 수 [최소, 최대] */
  initialRoster: [6, 8] as const,
} as const;

export function findClass(id: ClassId): ClassDef {
  const def = CLASSES.find((c) => c.id === id);
  if (!def) throw new Error(`알 수 없는 병과: ${id}`);
  return def;
}

export function findAbility(id: string): AbilityDef | undefined {
  return ABILITIES.find((a) => a.id === id);
}

/** 해당 병과·계급에서 고를 수 있는 능력 2개 */
export function abilityOptions(classId: ClassId, rank: RankIndex): AbilityDef[] {
  return ABILITIES.filter((a) => a.classId === classId && a.rank === rank);
}

export function rankName(rank: RankIndex): string {
  return RANKS[rank].name;
}
