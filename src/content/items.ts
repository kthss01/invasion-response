// 장비 데이터 (분대 메타). 설계: docs/design/02-squad-system.md 5절.
// 장비 칸: 주무기(병과 무기 종류 × 무기 단계), 방어구, 소형 장비 1칸. 상위 장비는 연구 후 제작한다.
// 명칭과 수치는 모두 [잠정]이며 원작 장비명을 쓰지 않는다.
import type { ClassId, MaterialId, WeaponTier } from '../squad/contract';
import { weaponName } from './content';

/** artifact: 장착하지 않는 노획물(연구 재료) */
export type ItemSlot = 'weapon' | 'armor' | 'item' | 'artifact';
export type Cost = Partial<Record<MaterialId, number>>;

/** 시뮬레이션이 읽을 장비 효과 [잠정] */
export interface ItemEffect {
  /** 최대 HP 가산 */
  maxHp?: number;
  /** 받는 피해 감소 비율 (0~1) */
  damageReduction?: number;
  /** 조준 가산 */
  aim?: number;
  /** 사거리 배율 */
  rangeMul?: number;
  /** 기동력 가산 (wu/s). 무거운 방어구는 음수 (설계 3.3: 방어구 무게) */
  mobility?: number;
  /** 작전당 사용 횟수 (소모형 장비) */
  uses?: number;
}

export interface ItemDef {
  id: string;
  slot: ItemSlot;
  name: string; // [잠정]
  description: string;
  /** 주무기 재고라면 그 무기 단계 */
  weaponTier?: WeaponTier;
  /** 무한 지급 기본 장비(재래식 무기, 기본 방탄복). 재고를 세지 않고 제작하지 않는다. */
  standard?: boolean;
  /** 제작 비용. standard 장비에는 없다. */
  craftCost?: Cost;
  /** 제작 전에 완료해야 하는 연구 ID (research.ts) */
  research?: string;
  effect: ItemEffect;
}

/** 소형 장비 칸 수 [잠정] */
export const ITEM_SLOTS = 1;

export const DEFAULT_ARMOR = 'armor_basic';

/** 무기 단계 → 재고 장비. 재래식은 무한 지급이라 재고가 없다. 단계 표시명은 content.ts 의 WEAPON_TIER_NAMES */
export const WEAPON_TIERS: readonly { tier: WeaponTier; stockItem?: string }[] = [
  { tier: 'conventional' },
  { tier: 'laser', stockItem: 'weapon_laser' },
  { tier: 'pulse', stockItem: 'weapon_pulse' },
];

export const ITEMS: readonly ItemDef[] = [
  // 주무기 단계. 같은 단계 재고 하나로 어느 병과든 자기 무기 종류를 쓴다(병과가 무기 종류를 정한다).
  {
    id: 'weapon_conventional', slot: 'weapon', name: '재래식 무기', description: '기본 지급 무기',
    weaponTier: 'conventional', standard: true, effect: {},
  },
  {
    id: 'weapon_laser', slot: 'weapon', name: '레이저 무기', description: '집속 광선 무기. 피해·연사 증가',
    weaponTier: 'laser', craftCost: { sample: 10, alloy: 10 }, research: 'research_laser', effect: {},
  },
  {
    id: 'weapon_pulse', slot: 'weapon', name: '펄스 무기', description: '외계 기술 기반 무기. 피해·탄속 크게 증가',
    weaponTier: 'pulse', craftCost: { alloy: 20, core: 1 }, research: 'research_pulse', effect: {},
  },
  // 방어구
  {
    id: 'armor_basic', slot: 'armor', name: '기본 방탄복', description: '기본 지급 방어구',
    standard: true, effect: {},
  },
  {
    id: 'armor_reinforced', slot: 'armor', name: '강화 방호복', description: '최대 HP와 피해 감소 증가',
    craftCost: { sample: 10, alloy: 15 }, research: 'research_reinforced_armor', effect: { maxHp: 20, damageReduction: 0.1, mobility: -5 },
  },
  {
    id: 'armor_alloy', slot: 'armor', name: '외계 합금 장갑', description: '외계 합금으로 만든 중장갑',
    craftCost: { alloy: 30, core: 1 }, research: 'research_alloy_armor', effect: { maxHp: 40, damageReduction: 0.2, mobility: -10 },
  },
  // 소형 장비 (1칸)
  {
    id: 'medkit', slot: 'item', name: '구급 키트', description: '쓰러진 대원을 즉시 안정화 (작전당 1회)',
    craftCost: { sample: 15 }, effect: { uses: 1 },
  },
  {
    id: 'grenade', slot: 'item', name: '수류탄', description: '범위 폭발 (작전당 2회)',
    craftCost: { sample: 10 }, effect: { uses: 2 },
  },
  {
    id: 'scope', slot: 'item', name: '조준경', description: '조준 +10, 사거리 증가',
    craftCost: { sample: 10, alloy: 5 }, research: 'research_optics', effect: { aim: 10, rangeMul: 1.15 },
  },
  {
    id: 'vest', slot: 'item', name: '방탄 조끼', description: '최대 HP 증가',
    craftCost: { sample: 15, alloy: 5 }, effect: { maxHp: 15 },
  },
  // 노획물 (장착하지 않음). 설계 5.2: 펄스 연구에는 노획한 외계 무기가 필요하다(원작의 "노획 무기" 구조)
  {
    id: 'alien_weapon', slot: 'artifact', name: '노획한 외계 무기', description: '포획·회수 작전 성공 시 확보. 펄스 연구 재료',
    effect: {},
  },
];

/** 새 캠페인 시작 재고 [잠정] */
export const STARTING_INVENTORY: Readonly<Record<string, number>> = { medkit: 1, grenade: 2 };

export function findItem(id: string): ItemDef | undefined {
  return ITEMS.find((i) => i.id === id);
}

/** 무기 단계에 대응하는 재고 장비 ID. 재래식은 무한 지급이라 없다. */
export function weaponStockItem(tier: WeaponTier): string | undefined {
  return WEAPON_TIERS.find((t) => t.tier === tier)?.stockItem;
}

/** 표시용 무기 이름. 예: weaponDisplayName('pulse', 'rookie') → "펄스 소총" (content.ts 의 weaponName 과 같다) */
export function weaponDisplayName(tier: WeaponTier, classId: ClassId): string {
  return weaponName(classId, tier);
}
