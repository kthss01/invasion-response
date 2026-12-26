// 총기 정의 (결정 35, 분대 설계 02 12.3). 병과마다 쓸 수 있는 총기 계열이 정해져 있고, 계열 안에서 성격이 다른 총을 고른다.
// 모든 총은 무기 단계(재래식 → 레이저 → 펄스)를 가지며, 재고 단위는 "총기 × 단계"다(src/content/items.ts 가 장비로 만든다).
// 발사 특성 수치는 시뮬레이션 balance(squadWeapons)가 정한다. 여기서는 표시용으로 읽기만 한다.
// 명칭·해금·비용은 모두 [잠정]이며 원작 장비명을 쓰지 않는다.
import type { ClassId, GunFamily, GunId, MaterialId, TargetPriority, UnlockId, WeaponTier } from '../squad/contract';
import { BALANCE, type SquadWeaponStats } from './balance';
import { WEAPON_TIER_NAMES } from './content';

/** 총이 이기는 자리를 보이는 그림: 멀리 꾸준히 · 무거운 한 발 · 움직이며 · 밀어내기 · 뿌리기 · 큰 적 하나 · 꿰뚫기 · 걸으며 연사 · 거치 */
export type GunScene = 'steady' | 'punch' | 'move' | 'shove' | 'sweep' | 'single' | 'pierce' | 'walkfire' | 'brace';

export interface GunDef {
  id: GunId;
  family: GunFamily;
  name: string; // [잠정]
  /** 성격 한 줄 (19 문서 3절) */
  description: string;
  /** 언제 좋은가, 언제 아쉬운가. 고르는 화면이 수치보다 먼저 보인다 */
  good: string;
  bad: string;
  /** 고르는 화면의 그림 (presentation/loadout/gunScene.ts) */
  scene: GunScene;
  /** 장착할 수 있는 병과 */
  classes: readonly ClassId[];
  /** 기본 지급. 재래식은 무한 지급(재고·제작 없음). 계열마다 첫 총과 카빈 */
  standard?: boolean;
  /** 재래식 제작 전에 연구로 열어야 하는 해금 키 (gun:<id>). 없으면 처음부터 제작 가능 [잠정] */
  unlock?: UnlockId;
}

export const GUN_FAMILY_NAMES: Readonly<Record<GunFamily, string>> = {
  rifle: '소총',
  shotgun: '산탄총',
  sniper: '저격',
  mg: '기관총',
};

/** 설명 글의 탄창 수는 수치에서 읽는다 (수치만 바뀌고 글이 남지 않게) */
const mag = (key: 'mg' | 'hmg' | 'battleRifle' | 'autoShotgun' | 'dmr'): number => BALANCE.squadWeapons[key]!.magazine;

/** 총마다 이기는 자리가 하나씩 있다 (19 문서 3절, 결정 111). 재어 본 표는 scripts/gun-bench.mjs */
export const GUNS: readonly GunDef[] = [
  { id: 'assaultRifle', family: 'rifle', name: '돌격소총', description: '멀리서 꾸준히 쏘는 기준 총. 서면 모이고 걸으면 퍼진다', good: '자리를 잡고 몰려오는 무리를 멀리서 줄일 때', bad: '계속 걸으면 탄이 퍼진다', scene: 'steady', classes: ['rookie', 'infantry'], standard: true },
  { id: 'battleRifle', family: 'rifle', name: '전투소총', description: `느리지만 무거운 한 발이 두 명을 뚫는다. 탄창 ${mag('battleRifle')}`, good: '갑주를 두른 단단한 적이 섞여 있을 때', bad: '잔챙이가 많으면 손이 모자란다', scene: 'punch', classes: ['infantry'] },
  { id: 'carbine', family: 'rifle', name: '카빈', description: '걸어도 퍼지지 않고 금세 장전한다. 든 대원마다 분대 전체가 빨라진다', good: '쉬지 않고 움직이며 싸울 때', bad: '사거리가 짧고 한 발이 가볍다', scene: 'move', classes: ['rookie', 'rocketeer', 'support', 'engineer'], standard: true },
  { id: 'pumpShotgun', family: 'shotgun', name: '펌프 산탄총', description: '무거운 한 발이 붙은 적을 밀어낸다. 한 발씩 장전해 언제든 끊고 쏜다', good: '둘러싸이기 전에 밀어내고 길을 열 때', bad: '한 발 한 발 사이가 길다', scene: 'shove', classes: ['assault'], standard: true },
  { id: 'autoShotgun', family: 'shotgun', name: '자동 산탄총', description: `산탄을 쉬지 않고 뿌린다. 탄창 ${mag('autoShotgun')}`, good: '약한 무리가 끝없이 밀려올 때', bad: '밀어내지 못하고 큰 적에게 약하다', scene: 'sweep', classes: ['assault', 'engineer'], unlock: 'gun:auto-shotgun' },
  { id: 'sniperRifle', family: 'sniper', name: '저격총', description: '잠깐 겨눈 뒤 한 발. 정예와 보스에게 두 배로 아프다', good: '정예와 보스를 먼저 끊을 때', bad: '무리를 줄이는 데는 느리다', scene: 'single', classes: ['sniper'], standard: true },
  { id: 'dmr', family: 'sniper', name: '지정사수 소총', description: `빠르게 쏘고 세 명을 뚫는다. 뚫어도 약해지지 않는다. 탄창 ${mag('dmr')}`, good: '줄지어 오는 무리를 꿰뚫을 때', bad: '큰 적 하나에는 약하다', scene: 'pierce', classes: ['sniper'], unlock: 'gun:dmr' },
  { id: 'lmg', family: 'mg', name: '경기관총', description: `걸으면서도 그대로 쏟아붓는다. 탄 ${mag('mg')}`, good: '물러서거나 뚫고 나가며 쏠 때', bad: '버티고 서서 쏘면 중기관총이 낫다', scene: 'walkfire', classes: ['heavy'], unlock: 'gun:lmg' },
  { id: 'hmg', family: 'mg', name: '중기관총', description: `멈추면 거치해 가장 세고, 맞은 적이 느려진다. 탄 ${mag('hmg')}`, good: '한자리에 버티며 길목을 묶을 때', bad: '걸으면 흔들리고 분대가 느려진다', scene: 'brace', classes: ['heavy'], standard: true },
];

export const GUN_IDS: readonly GunId[] = GUNS.map((g) => g.id);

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

export function isTargetPriority(v: unknown): v is TargetPriority {
  return typeof v === 'string' && (TARGET_PRIORITY_IDS as readonly string[]).includes(v);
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

/** 총의 시뮬레이션 수치 (자기 키 → 옛 계열 키 → 계열 기본) */
function squadWeaponOf(gun: GunId): SquadWeaponStats {
  const table = BALANCE.squadWeapons as unknown as Readonly<Record<string, SquadWeaponStats | undefined>>;
  return table[gun] ?? table[SIM_WEAPON_KEY[gun] ?? ''] ?? table[LEGACY_WEAPON_KEY[findGun(gun)?.family ?? 'rifle']] ?? table.rifle!;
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

/** 총을 견주는 다섯 가지 (19 문서 3절). 수치표 대신 막대로 보인다 */
export type GunTrait = 'crowd' | 'big' | 'move' | 'range' | 'uptime';
export const GUN_TRAITS: readonly { id: GunTrait; name: string; help: string }[] = [
  { id: 'crowd', name: '무리', help: '약한 적을 얼마나 빨리 줄이나' },
  { id: 'big', name: '큰 적', help: '정예와 보스에게 얼마나 아픈가' },
  { id: 'move', name: '걸으며', help: '걸으면서 무리를 얼마나 빨리 줄이나. 걸음이 빨라지는 몫도 넣는다' },
  { id: 'range', name: '거리', help: '얼마나 멀리 쏘나' },
  { id: 'uptime', name: '쉼 없이', help: '장전하느라 비는 시간이 얼마나 짧은가' },
];

/** 막대에서 밀어내는 총의 걸으며 값에 곱한다: 밀린 적이 길을 막지 못한다. scripts/gun-bench.mjs 의 펌프와 자동 산탄총 차이에 맞췄다 [잠정] */
const PUSH_WALK_MUL = 1.4;

/** 막대 길이를 정하는 원래 값. 조준 60 인 대원이 쏜다고 본다 */
function rawTraits(w: SquadWeaponStats, tier: WeaponTier): Record<GunTrait, number> {
  const t = BALANCE.weaponTiers[tier];
  const aim = 60;
  const braceMul = w.brace?.damageMul ?? 1;
  const fire = (w.magazine * w.cooldown * t.cooldownMul) / (w.spinUp?.to ?? 1);
  const reload = w.reloadPerRound ? w.reloadTime * w.magazine : w.reloadTime;
  const rate = w.magazine / (fire + reload); // 장전까지 넣은 초당 발사 수
  const damage = w.damage * t.damageMul;
  const crit = 1 + aim * (w.critPerAim ?? 0) * ((w.critMul ?? 1) - 1);
  // 산탄은 알이 몇 개씩 같은 적에게 맞는다
  const targets = w.pellets > 1 ? w.pellets * 0.5 : 1 + w.pierce * (1 - (w.pierceFalloff ?? 0));
  // 약한 적(재래식 기준 체력 10)을 한 번에 쓰러뜨리고 남는 피해는 버린다. 단계가 오르면 적도 단단해지므로 단계는 길이만 늘리고 총의 순서는 바꾸지 않는다
  const spread = w.spread * (1 - aim / 100);
  const hit = 1 / (1 + spread * (w.brace?.spreadMul ?? 1) * 3); // 퍼져서 빗나가는 몫
  const kill = targets * Math.min(1, w.damage / 10) * t.damageMul;
  const crowd = rate * kill * hit;
  // 걸으며: 거치 없이, 걸을 때의 연사와 퍼짐으로 무리를 줄이는 빠르기. 새 표적을 겨누는 시간도 넣는다
  const walkFire = fire / (w.moveRateMul ?? 1) + w.magazine * (w.aimTime ?? 0);
  const walkHit = 1 / (1 + spread * (w.moveSpreadMul ?? 1) * 3);
  const walkSpeed = (w.firingMoveMul ?? 1) * (w.light ? w.light.self * (1 + w.light.squad * 3) : 1);
  return {
    crowd: crowd * Math.min(1.35, braceMul),
    big: rate * (w.reloadPerRound ? 1.15 : 1) * hit * damage * w.pellets * crit * (w.highValueDamageMul ?? 1) * braceMul,
    move: (w.magazine / (walkFire + reload)) * kill * walkHit * walkSpeed * (w.hitPush ? PUSH_WALK_MUL : 1),
    range: w.range,
    uptime: w.reloadPerRound ? 0.9 : fire / (fire + reload), // 한 발씩 넣는 총은 언제든 끊고 쏜다
  };
}

const TRAIT_MAX = ((): Record<GunTrait, number> => {
  const out: Record<GunTrait, number> = { crowd: 0, big: 0, move: 0, range: 0, uptime: 1 };
  for (const g of GUNS) {
    const raw = rawTraits(squadWeaponOf(g.id), 'pulse');
    for (const k of Object.keys(out) as GunTrait[]) out[k] = Math.max(out[k], raw[k]);
  }
  return out;
})();

/** 총 × 단계의 막대 길이 0~1. 무리, 큰 적, 걸으며는 총마다 몇 배씩 차이 나서 제곱근으로 줄인다 */
export function gunTraits(gun: GunId, tier: WeaponTier): Record<GunTrait, number> {
  const raw = rawTraits(squadWeaponOf(gun), tier);
  const k = (id: GunTrait, pow = 1): number => Math.max(0.04, Math.min(1, raw[id] / TRAIT_MAX[id])) ** pow;
  return { crowd: k('crowd', 0.5), big: k('big', 0.5), move: k('move', 0.5), range: k('range'), uptime: k('uptime') };
}
