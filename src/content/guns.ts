// 총기 정의 (결정 35, 분대 설계 02 12.3). 병과마다 쓸 수 있는 총기 계열이 정해져 있고, 계열 안에서 성격이 다른 총을 고른다.
// 모든 총은 무기 단계(재래식 → 레이저 → 펄스)를 가지며, 재고 단위는 "총기 × 단계"다(src/content/items.ts 가 장비로 만든다).
// 발사 특성 수치는 시뮬레이션 balance(squadWeapons)가 정한다. 여기서는 표시용으로 읽기만 한다.
// 명칭·해금·비용은 모두 [잠정]이며 원작 장비명을 쓰지 않는다.
import type { ClassId, FireMode, GunFamily, GunId, MaterialId, TargetPriority, UnlockId, WeaponTier } from '../squad/contract';
import { BALANCE } from './balance';
import { WEAPON_TIER_NAMES } from './content';

export interface GunDef {
  id: GunId;
  family: GunFamily;
  name: string; // [잠정]
  /** 성격 한 줄 (12.3 표) */
  description: string;
  /** 장착할 수 있는 병과 */
  classes: readonly ClassId[];
  /** 계열 기본 총. 재래식은 무한 지급(재고·제작 없음) */
  standard?: boolean;
  /** 재래식 제작 전에 연구로 열어야 하는 해금 키 (gun:<id>). 없으면 처음부터 제작 가능 [잠정] */
  unlock?: UnlockId;
  /** 고를 수 있는 사격 방식 (결정 38, 12.5 표 순서) */
  fireModes: readonly FireMode[];
  /** 기본 사격 방식 */
  defaultFireMode: FireMode;
}

export const GUN_FAMILY_NAMES: Readonly<Record<GunFamily, string>> = {
  rifle: '소총',
  shotgun: '산탄총',
  sniper: '저격',
  mg: '기관총',
};

export const GUNS: readonly GunDef[] = [
  { id: 'assaultRifle', family: 'rifle', name: '돌격소총', description: '표준 3점사', classes: ['rookie', 'support'], standard: true, fireModes: ['single', 'burst', 'auto'], defaultFireMode: 'burst' },
  { id: 'battleRifle', family: 'rifle', name: '전투소총', description: '반자동, 한 발 피해 높음, 퍼짐 작음, 탄창 20', classes: ['support'], fireModes: ['single', 'burst'], defaultFireMode: 'single' },
  { id: 'carbine', family: 'rifle', name: '카빈', description: '짧은 사거리, 빠른 연사, 장전 빠름, 이동 중 퍼짐 작음', classes: ['rookie', 'support'], fireModes: ['single', 'auto'], defaultFireMode: 'auto' },
  { id: 'pumpShotgun', family: 'shotgun', name: '펌프 산탄총', description: '근거리 산탄, 한 발씩 장전', classes: ['assault'], standard: true, fireModes: ['buckshot', 'slug'], defaultFireMode: 'buckshot' },
  { id: 'autoShotgun', family: 'shotgun', name: '자동 산탄총', description: '연사 빠름, 산탄 수 적음, 탄창 8, 장전 길다', classes: ['assault'], unlock: 'gun:auto-shotgun', fireModes: ['single', 'auto'], defaultFireMode: 'auto' },
  { id: 'sniperRifle', family: 'sniper', name: '저격총', description: '느린 반자동, 관통', classes: ['sniper'], standard: true, fireModes: ['aimed', 'rapid'], defaultFireMode: 'aimed' },
  { id: 'dmr', family: 'sniper', name: '지정사수 소총', description: '반자동 연사, 피해 중간, 사거리 김, 관통 없음', classes: ['sniper'], unlock: 'gun:dmr', fireModes: ['single', 'rapid'], defaultFireMode: 'rapid' },
  { id: 'lmg', family: 'mg', name: '경기관총', description: '이동형 대안. 탄 70, 장전 2.5초, 이동 중 퍼짐 작음', classes: ['heavy'], unlock: 'gun:lmg', fireModes: ['shortBurst', 'sustained'], defaultFireMode: 'sustained' },
  { id: 'hmg', family: 'mg', name: '중기관총', description: '탄 150, 장전 4.5초, 멈추면 거치(퍼짐 절반·피해 +20%), 이동 중 퍼짐 큼', classes: ['heavy'], standard: true, fireModes: ['shortBurst', 'sustained'], defaultFireMode: 'sustained' },
];

export const GUN_IDS: readonly GunId[] = GUNS.map((g) => g.id);

/** 사격 방식 표시 이름과 차이 (12.5) [잠정] */
export const FIRE_MODES: Readonly<Record<FireMode, { name: string; description: string }>> = {
  single: { name: '단발', description: '정확하고 탄을 아낀다. 퍼짐 작음·한 발 피해 높음·연사 느림' },
  burst: { name: '3점사', description: '단발과 연발의 중간' },
  auto: { name: '연발', description: '군중 제압. 연사 빠름·퍼짐 큼·탄 소모 빠름' },
  buckshot: { name: '산탄', description: '근거리 원뿔 산탄' },
  slug: { name: '슬러그', description: '한 발 고피해·좁은 퍼짐·사거리 +40%·관통 1' },
  aimed: { name: '조준 사격', description: '사격 전 0.3초 조준. 피해·관통 최대' },
  rapid: { name: '속사', description: '연사 빠름, 퍼짐 증가, 관통 −1' },
  shortBurst: { name: '짧은 점사', description: '가열로 퍼짐이 거의 늘지 않는다. 연사 효율 낮음' },
  sustained: { name: '지속 사격', description: '끊김 없는 연사. 가열 큼' },
};
export const FIRE_MODE_IDS = Object.keys(FIRE_MODES) as FireMode[];

/** 표적 우선순위 표시 이름과 규칙 (12.6) [잠정]. 순서는 화면 표시 순서 */
export const TARGET_PRIORITIES: Readonly<Record<TargetPriority, { name: string; description: string }>> = {
  nearest: { name: '가장 가까운 적', description: '사거리 안 최단 거리' },
  dangerous: { name: '위험한 적 우선', description: '정예·지휘 개체·보스 먼저' },
  ranged: { name: '원거리 적 우선', description: '사격형 적 먼저' },
  tough: { name: '단단한 적 우선', description: '최대 체력이 큰 적 먼저' },
  finisher: { name: '마무리', description: '남은 체력이 가장 낮은 적' },
  cluster: { name: '밀집 지역', description: '주변 적이 가장 많은 적 (관통·폭발과 궁합)' },
};
export const TARGET_PRIORITY_IDS = Object.keys(TARGET_PRIORITIES) as TargetPriority[];

export function isFireMode(v: unknown): v is FireMode {
  return typeof v === 'string' && (FIRE_MODE_IDS as readonly string[]).includes(v);
}

export function isTargetPriority(v: unknown): v is TargetPriority {
  return typeof v === 'string' && (TARGET_PRIORITY_IDS as readonly string[]).includes(v);
}

/** 이 총이 그 사격 방식을 쓸 수 있는가 */
export function fireModeAllowed(gun: GunId, mode: FireMode): boolean {
  return findGun(gun)?.fireModes.includes(mode) ?? false;
}

/** 총에 맞는 사격 방식: 허용되면 그대로, 아니면 그 총의 기본 방식 */
export function fitFireMode(gun: GunId, mode: FireMode | undefined): FireMode {
  const def = findGun(gun);
  if (!def) return 'single';
  return mode !== undefined && def.fireModes.includes(mode) ? mode : def.defaultFireMode;
}

/** 단계별 제작 비용 [잠정]. 레이저·펄스는 이전 무기 단계 재고와 같은 값이다 */
export const GUN_CRAFT_COST: Readonly<Record<WeaponTier, Partial<Record<MaterialId, number>>>> = {
  conventional: { sample: 8 },
  laser: { sample: 10, alloy: 10 },
  pulse: { alloy: 20, core: 1 },
};

/** 단계 해금 키 (연구 tier:laser·tier:pulse 가 연다). 재래식은 없다 */
export const TIER_UNLOCK: Readonly<Record<WeaponTier, UnlockId | undefined>> = {
  conventional: undefined,
  laser: 'craft:weapon_laser',
  pulse: 'craft:weapon_pulse',
};

/** 무기 단계 목록 (낮은 단계부터) */
export const TIER_ORDER: readonly WeaponTier[] = ['conventional', 'laser', 'pulse'];

export function findGun(id: string): GunDef | undefined {
  return GUNS.find((g) => g.id === id);
}

export function isGunId(id: unknown): id is GunId {
  return typeof id === 'string' && (GUN_IDS as readonly string[]).includes(id);
}

/** 이 병과가 쓸 수 있는 총기 */
export function gunsForClass(classId: ClassId): GunDef[] {
  return GUNS.filter((g) => g.classes.includes(classId));
}

export function gunAllowed(gun: GunId, classId: ClassId): boolean {
  return findGun(gun)?.classes.includes(classId) ?? false;
}

/** 총기 × 단계 장비 ID (재고 키, snake_case). 예: gun_dmr_laser, gun_assault_rifle_pulse */
export function gunItemId(gun: GunId, tier: WeaponTier): string {
  return `gun_${gun.replace(/[A-Z]/g, (ch) => `_${ch.toLowerCase()}`)}_${tier}`;
}

/** 장비 ID → 총기·단계 (총기 장비가 아니면 null) */
export function parseGunItemId(id: string): { gun: GunId; tier: WeaponTier } | null {
  for (const g of GUNS) {
    for (const tier of TIER_ORDER) if (gunItemId(g.id, tier) === id) return { gun: g.id, tier };
  }
  return null;
}

/** 총기 × 단계의 재고 장비 ID. 계열 기본 총의 재래식은 무한 지급이라 없다 */
export function gunStockItem(gun: GunId, tier: WeaponTier): string | undefined {
  return tier === 'conventional' && findGun(gun)?.standard ? undefined : gunItemId(gun, tier);
}

/** 표시 이름. 예: gunDisplayName('dmr', 'laser') → "레이저 지정사수 소총" */
export function gunDisplayName(gun: GunId, tier: WeaponTier): string {
  return `${WEAPON_TIER_NAMES[tier]} ${findGun(gun)?.name ?? gun}`;
}

/**
 * 시뮬레이션 수치가 총기 ID 가 아닌 기존 계열 키에 있는 총 (결정 35 이전 4종의 키를 그대로 쓴다, 39b9921).
 * 결정 43으로 중기관총이 기관총 계열 기본 총이 되었지만 경기관총 수치는 여전히 mg 키에 있다.
 */
const SIM_WEAPON_KEY: Readonly<Partial<Record<GunId, string>>> = {
  assaultRifle: 'rifle',
  pumpShotgun: 'shotgun',
  sniperRifle: 'sniperRifle',
  lmg: 'mg',
};

/** 시뮬레이션에 아직 총기별 수치가 없을 때 빌려 쓸 계열 키 */
const LEGACY_WEAPON_KEY: Readonly<Record<GunFamily, string>> = {
  rifle: 'rifle',
  shotgun: 'shotgun',
  sniper: 'sniperRifle',
  mg: 'mg',
};

/** 출격 준비 화면 표시용 총기 수치 (단계 배율 적용). 시뮬레이션 balance 에서 읽는다 */
export interface GunStatsView {
  /** 한 발 피해 */
  damage: number;
  /** 발사(점사 묶음) 간격 초 */
  fireInterval: number;
  /** 점사 발 수 */
  burst: number;
  /** 산탄 알 수 */
  pellets: number;
  magazine: number;
  reloadTime: number;
  range: number;
  pierce: number;
  /** 시뮬레이션에 이 총의 수치가 아직 없어 계열 기본 총 수치를 빌렸다 */
  borrowed: boolean;
}

interface WeaponStatsLike {
  cooldown: number;
  burst: number;
  damage: number;
  range: number;
  pellets: number;
  pierce: number;
  magazine: number;
  reloadTime: number;
}

export function gunStats(gun: GunId, tier: WeaponTier): GunStatsView {
  const table = BALANCE.squadWeapons as unknown as Readonly<Record<string, WeaponStatsLike | undefined>>;
  const def = findGun(gun);
  const simKey = SIM_WEAPON_KEY[gun];
  const own = table[gun] ?? (simKey !== undefined ? table[simKey] : undefined);
  const w = own ?? table[LEGACY_WEAPON_KEY[def?.family ?? 'rifle']] ?? table.rifle!;
  const t = BALANCE.weaponTiers[tier];
  const round = (v: number, d = 2): number => Math.round(v * 10 ** d) / 10 ** d;
  return {
    damage: round(w.damage * t.damageMul, 1),
    fireInterval: round(w.cooldown * t.cooldownMul),
    burst: w.burst,
    pellets: w.pellets,
    magazine: w.magazine,
    reloadTime: w.reloadTime,
    range: w.range,
    pierce: w.pierce,
    borrowed: own === undefined,
  };
}
