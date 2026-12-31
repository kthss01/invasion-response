// 장비 데이터 (분대 메타). 설계: docs/design/02-squad-system.md 5절.
// 장비 칸: 주무기(총기 × 무기 단계, 결정 35·src/content/guns.ts), 방어구, 소형 장비 1칸. 상위 장비는 연구(05)가 연 뒤 제작한다.
// 명칭과 수치는 모두 [잠정]이며 원작 장비명을 쓰지 않는다.
import type { ClassId, GunId, MaterialId, UnlockId, WeaponTier } from '../squad/contract';
import { weaponName } from './content';
import { GUNS, GUN_CRAFT_COST, TIER_ORDER, TIER_UNLOCK, gunDisplayName, gunItemId } from './guns';

/** artifact: 장착하지 않는 물건 (스토리 제작품 등) */
export type ItemSlot = 'weapon' | 'armor' | 'item' | 'artifact';
export type Cost = Partial<Record<MaterialId, number>>;

/** 시뮬레이션이 읽을 장비 효과 [잠정]. 수치로 적기 어려운 효과는 description 과 장비 ID 로 시뮬레이션이 해석한다 */
export interface ItemEffect {
  /** 최대 HP 가산 */
  maxHp?: number;
  /** 받는 피해 감소 비율 (0~1) */
  damageReduction?: number;
  /** 조준 가산 */
  aim?: number;
  /** 의지 가산 */
  will?: number;
  /** 사거리 배율 */
  rangeMul?: number;
  /** 기동력 가산 (wu/s). 무거운 방어구는 음수 (설계 3.3: 방어구 무게) */
  mobility?: number;
  /** 작전 중 쓰는 장비의 재사용 대기 시간(초). 횟수 제한은 없다 (결정 94, 분대 설계 12.4) */
  cooldown?: number;
  /** 같은 묶음(sharedGroup, 없으면 같은 장비)을 든 다른 대원도 이 시간은 기다린다. 무적·회복·정지가 끊이지 않게 막는다 */
  sharedCooldown?: number;
  /** 함께 기다리는 장비 묶음 */
  sharedGroup?: string;
  /** 주무기 탄창 배율 (확장 탄창 1.5, 분대 설계 3.5) */
  magazineMul?: number;
}

export interface ItemDef {
  id: string;
  slot: ItemSlot;
  name: string; // [잠정]
  description: string;
  /** 주무기 재고라면 그 무기 단계 */
  weaponTier?: WeaponTier;
  /** 주무기 재고라면 그 총기 (결정 35) */
  gun?: GunId;
  /** 무한 지급 기본 장비(재래식 무기, 기본 방탄복). 재고를 세지 않고 제작하지 않는다. */
  standard?: boolean;
  /** 제작 비용. standard 장비에는 없다. */
  craftCost?: Cost;
  /** 제작·장착 전에 연구로 열어야 하는 해금 키 (보통 craft:<id>, docs/design/05-research.md 4.5). 없으면 처음부터 제작 가능 */
  unlock?: UnlockId;
  /** unlock 과 함께 모두 열려 있어야 하는 해금 키 (총기 해금 + 단계 해금처럼 둘이 필요한 장비) */
  requires?: readonly UnlockId[];
  /** 이 병과만 장착할 수 있다 (없으면 모두) */
  classes?: readonly ClassId[];
  effect: ItemEffect;
}

/** 소형 장비 칸 수 [잠정] */
export const ITEM_SLOTS = 1;

export const DEFAULT_ARMOR = 'armor_basic';

/** 무기 단계 목록과 단계 해금 키. 단계 표시명은 content.ts 의 WEAPON_TIER_NAMES. 재고는 총기 × 단계(gunStockItem) */
export const WEAPON_TIERS: readonly { tier: WeaponTier; unlock?: UnlockId }[] = TIER_ORDER.map((tier) => {
  const unlock = TIER_UNLOCK[tier];
  return unlock ? { tier, unlock } : { tier };
});

/** 단계 설명 [잠정] */
const TIER_DESCRIPTIONS: Readonly<Record<WeaponTier, string>> = {
  conventional: '재래식 화기',
  laser: '집속 광선 무기. 한 발 피해·연사·탄속 증가 (퍼짐은 그대로)',
  pulse: '외계 기술 기반 무기. 한 발 피해·연사·탄속 크게 증가 (퍼짐은 그대로)',
};

/** 총기 × 단계 장비. 재래식 기본 총은 standard(재고 없음), 나머지는 제작한다. 해금 = 단계 해금 + 총기 해금 */
function gunItems(): ItemDef[] {
  const out: ItemDef[] = [];
  for (const g of GUNS) {
    for (const tier of TIER_ORDER) {
      const item: ItemDef = {
        id: gunItemId(g.id, tier), slot: 'weapon', name: gunDisplayName(g.id, tier),
        description: `${g.description}. ${TIER_DESCRIPTIONS[tier]}`, weaponTier: tier, gun: g.id, classes: g.classes, effect: {},
      };
      if (tier === 'conventional' && g.standard) item.standard = true;
      else item.craftCost = { ...GUN_CRAFT_COST[tier] };
      const tierUnlock = TIER_UNLOCK[tier];
      const keys = [tierUnlock, g.unlock].filter((k): k is UnlockId => k !== undefined);
      if (keys.length > 0) item.unlock = keys[0];
      if (keys.length > 1) item.requires = keys.slice(1);
      out.push(item);
    }
  }
  return out;
}

export const ITEMS: readonly ItemDef[] = [
  // 주무기: 총기 × 단계 (gunItems, 결정 35). 계열 기본 총의 재래식은 무한 지급이다
  ...gunItems(),
  // 방어구 (02 5.1: 기본 → 강화 → 외계 합금, 05 결정 필요 3: 최상위)
  {
    id: 'armor_basic', slot: 'armor', name: '기본 방탄복', description: '기본 지급 방어구',
    standard: true, effect: {},
  },
  {
    id: 'armor_reinforced', slot: 'armor', name: '강화 방호복', description: '최대 HP와 피해 감소 증가',
    craftCost: { sample: 10, alloy: 15 }, unlock: 'craft:armor_reinforced', effect: { maxHp: 20, damageReduction: 0.1, mobility: -5 },
  },
  {
    id: 'armor_alloy', slot: 'armor', name: '외계 합금 장갑', description: '외계 합금으로 만든 중장갑',
    craftCost: { alloy: 30, core: 1 }, unlock: 'craft:armor_alloy', effect: { maxHp: 40, damageReduction: 0.2, mobility: -10 },
  },
  {
    id: 'armor_top', slot: 'armor', name: '최상위 방어구', description: '결정막을 건 합금 장갑 (명칭 미정, 결정 대기)',
    craftCost: { alloy: 40, core: 2 }, unlock: 'craft:armor_top', effect: { maxHp: 60, damageReduction: 0.3, mobility: -5 },
  },
  // 소형 장비 (1칸). 처음부터 제작 가능
  {
    id: 'medkit', slot: 'item', name: '구급 키트', description: '쓰러진 대원을 즉시 안정화하거나 다친 대원의 HP 절반을 회복',
    craftCost: { sample: 15 }, effect: { cooldown: 60, sharedCooldown: 30 },
  },
  {
    id: 'grenade', slot: 'item', name: '수류탄', description: '범위 폭발. 둘레의 무리를 밀어내 비틀거리게 해 길을 연다 (보스는 밀리지 않는다). 무기 단계와 분대 레벨이 오르면 더 세고 넓게 터진다. 폭발 처치는 무기 파편을 남기지 않는다',
    craftCost: { sample: 10 }, effect: { cooldown: 14 },
  },
  {
    id: 'flashbang', slot: 'item', name: '섬광탄', description: '넓은 범위의 적이 1.6초 멈췄다가 한동안 느려지고, 준비하던 공격이 끊긴다. 분대 레벨이 오르면 더 넓고 오래 멈춘다. 피해는 없고, 보스는 느려지기만 한다',
    craftCost: { sample: 10, alloy: 5 }, effect: { cooldown: 24, sharedCooldown: 8 },
  },
  {
    id: 'scope', slot: 'item', name: '조준경', description: '조준 +10, 사거리 증가',
    craftCost: { sample: 10, alloy: 5 }, effect: { aim: 10, rangeMul: 1.15 },
  },
  {
    id: 'extended_mag', slot: 'item', name: '확장 탄창', description: '주무기 탄창 +50% (장전 횟수 감소)',
    craftCost: { sample: 10, alloy: 10 }, effect: { magazineMul: 1.5 },
  },
  {
    id: 'vest', slot: 'item', name: '방탄 조끼', description: '최대 HP 증가',
    craftCost: { sample: 15, alloy: 5 }, effect: { maxHp: 15 },
  },
  {
    id: 'riot_shield', slot: 'item', name: '방탄 방패', description: '든 대원이 대열 앞에 서서 적탄과 붙은 적의 공격을 막고 무리를 조금씩 밀어낸다. 버튼을 누르면 앞의 무리를 크게 밀친다. 많이 막으면 깨졌다가 12초 뒤 다시 든다. 든 동안 연사가 느리다',
    craftCost: { sample: 12 }, effect: { cooldown: 14 },
  },
  // 소형 장비: 연구로 열린다 (05 4.1 해부 해금, 4.3 장비 연구). 효과 수치 [잠정]
  {
    id: 'stun_device', slot: 'item', name: '제압 충격기', description: '근처 생포 가능 적의 HP가 25% 이하이면 제압',
    craftCost: { alloy: 10 }, unlock: 'craft:stun_device', effect: { cooldown: 20 },
  },
  {
    id: 'reflex_stim', slot: 'item', name: '반응 촉진제', description: '10초 동안 분대 이동 +25%',
    craftCost: { sample: 20 }, unlock: 'craft:reflex_stim', effect: { cooldown: 40, sharedCooldown: 25 },
  },
  {
    // 갑주 돌격체의 해부가 연다. 해금 키는 옛 갑주 보강판(지금은 방탄 조끼로 바뀐다)의 것을 그대로 쓴다
    id: 'carapace_shield', slot: 'item', name: '갑주 방패', description: '갑주 돌격체의 껍질을 덧댄 방패. 방탄 방패보다 넓고 오래 버티고 더 멀리 밀치며, 깨져도 9초 뒤 다시 든다. 든 동안 연사가 느리다',
    craftCost: { sample: 10, alloy: 15 }, unlock: 'craft:carapace_plate', effect: { cooldown: 14 },
  },
  {
    id: 'alien_grenade', slot: 'item', name: '투척탄', description: '외계 수류탄형 범위 폭발. 수류탄보다 세고 더 멀리 밀어낸다',
    craftCost: { sample: 15, alloy: 5 }, unlock: 'craft:alien_grenade', effect: { cooldown: 16 },
  },
  {
    id: 'thrust_pack', slot: 'item', name: '추진 보조 장치', description: '분대가 가는 쪽으로 한 번에 튀어 나가며 길의 무리를 옆으로 밀친다. 나가는 동안은 맞지 않는다',
    craftCost: { alloy: 15 }, unlock: 'craft:thrust_pack', effect: { cooldown: 22, sharedCooldown: 11 },
  },
  {
    id: 'mimic_sensor', slot: 'item', name: '위장 감지기', description: '둘레를 벽 너머까지 훑는다. 걸린 적은 6초 동안 표시되고 받는 피해 +20% (위장한 적 드러내기는 준비 중)',
    craftCost: { alloy: 10, core: 1 }, unlock: 'craft:mimic_sensor', effect: { cooldown: 24, sharedCooldown: 12 },
  },
  {
    id: 'toxin_liner', slot: 'item', name: '독 저항 내피', description: '산성 침과 총탄 피해 −20%',
    craftCost: { sample: 15, alloy: 10 }, unlock: 'craft:toxin_liner', effect: {},
  },
  {
    id: 'brood_inhibitor', slot: 'item', name: '번식 억제제', description: '8초 동안 약제 구름을 뿌린다. 구름 안의 적은 느려지고, 시민이 감염되지 않으며, 숙주의 부화와 번식 모체의 번식이 멈춘다',
    craftCost: { sample: 25 }, unlock: 'craft:brood_inhibitor', effect: { cooldown: 28, sharedCooldown: 14 },
  },
  {
    id: 'repair_drone', slot: 'item', name: '수리 드론', description: '드론이 따라다니며 18초마다 가장 많이 다친 주변 대원의 HP를 25 회복',
    craftCost: { alloy: 20, core: 1 }, unlock: 'craft:repair_drone', effect: {},
  },
  {
    id: 'deploy_plate', slot: 'item', name: '전개 장갑판', description: '12초 동안 서 있는 엄폐판을 놓는다. 적의 탄과 무리를 막고 아군과 아군 탄은 지나간다. 보스와 돌파체는 부수고 지나간다',
    craftCost: { alloy: 20 }, unlock: 'craft:deploy_plate', effect: { cooldown: 30, sharedCooldown: 10 },
  },
  {
    id: 'impact_plate', slot: 'item', name: '충격 흡수 갑판', description: '근접 피해 −20%',
    craftCost: { alloy: 20 }, unlock: 'craft:impact_plate', effect: {},
  },
  {
    id: 'combat_stim', slot: 'item', name: '전투 자극제', description: '자신이 5초 동안 무적',
    craftCost: { sample: 30 }, unlock: 'craft:combat_stim', effect: { cooldown: 75 },
  },
  {
    id: 'rebreather', slot: 'item', name: '호흡 보호구', description: '6초 동안 맞지 않을 때마다 HP 20 회복 (최대 HP의 67%까지). 포박 면역은 준비 중',
    craftCost: { alloy: 10, sample: 10 }, unlock: 'craft:rebreather', effect: {},
  },
  {
    id: 'stealth_smoke', slot: 'item', name: '은폐 연막탄', description: '7초 연막. 무리가 분대를 놓치고 연막 둘레를 느리게 헤매며, 연막 안의 대원은 원거리 피해를 덜 받는다',
    craftCost: { sample: 15 }, unlock: 'craft:stealth_smoke', effect: { cooldown: 28, sharedCooldown: 16 },
  },
  {
    id: 'personal_shield', slot: 'item', name: '개인 보호막', description: '공격 한 번을 통째로 막고 45초 뒤 다시 찬다',
    craftCost: { alloy: 15, core: 1 }, unlock: 'craft:personal_shield', effect: {},
  },
  {
    id: 'mind_shield', slot: 'item', name: '정신 차폐 장치', description: '정신 교란 시간 −70%, 정신 파동 피해 절반',
    craftCost: { alloy: 10, core: 1 }, unlock: 'craft:mind_shield', effect: {},
  },
  {
    id: 'psi_guard', slot: 'item', name: '정신 방호구', description: '의지 +20. 든 대원과 둘레의 대원 모두 정신 교란이 짧고 정신 파동을 덜 받는다',
    craftCost: { alloy: 20, core: 2 }, unlock: 'craft:psi_guard', effect: { will: 20 },
  },
  // 장착하지 않는 제작품. 관문 4(챕터 5)의 조건 (05 4.6). 제작 규칙(기술자 15 등)은 06 제작 설계 이후
  {
    // 05 G5 / 06 5.4: 제작법 키는 craft:nest-key (재고 ID 와 다른 표기). 06 자금(30)은 시료 1:1 임시 규칙으로 낸다
    id: 'nest_key', slot: 'artifact', name: '진입 열쇠', description: '거점 핵으로 만든 둥지 진입 장치. 둥지 작전의 조건 (재고 최대 1)',
    craftCost: { sample: 30, alloy: 10 }, unlock: 'craft:nest-key', effect: {},
  },
];

/** 새 캠페인 시작 재고 [잠정] */
export const STARTING_INVENTORY: Readonly<Record<string, number>> = { medkit: 1, grenade: 2, riot_shield: 1 };

/** 새 캠페인에서 수류탄을 이미 들고 있는 첫 분대원 수 [잠정] */
export const STARTING_GRENADIERS = 2;

/** 합쳐서 없앤 장비 → 대신 받는 장비 (19 문서 6절). 옛 저장의 재고와 장착은 불러올 때 바뀐다 (meta/save.ts) */
export const MERGED_ITEMS: Readonly<Record<string, string>> = { carapace_plate: 'vest' };

export function findItem(id: string): ItemDef | undefined {
  const now = MERGED_ITEMS[id] ?? id;
  return ITEMS.find((i) => i.id === now);
}

/** 표시용 무기 이름. 예: weaponDisplayName('pulse', 'rookie') → "펄스 돌격소총" (content.ts 의 weaponName 과 같다) */
export function weaponDisplayName(tier: WeaponTier, classId: ClassId): string {
  return weaponName(classId, tier);
}
