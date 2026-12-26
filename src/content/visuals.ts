// 시각 표현 데이터: 표시 ID → 스프라이트 셀 크기·프레임 수·애니메이션 속도·배율.
// 그림은 두 갈래다.
// - 외계체·시료·드론·탄: presentation/shapes.ts 의 자체 제작 벡터 실루엣을 시작 시 저해상도로 래스터화해
//   팔레트 양자화 + 1px 외곽선을 입힌 픽셀 스프라이트로 굽는다(16방향을 미리 구워 회전 없이 그림).
// - 요원·바닥 장식: 사용자 승인된 CC0 에셋(MurphysDad Sci-Fi Facility Asset Pack, public/assets/ATTRIBUTION.md).
// 이 파일은 순수 데이터이며 DOM·Canvas 를 사용하지 않는다. 판정 반지름과는 독립이다.
import type { ClassId, WeaponTier } from '../squad/contract';

/**
 * 외계체 표시 ID. chaser·runner·brute·boss 는 시뮬레이션 종류와 같고,
 * spitter(원거리 사격체)·warden(포획 대상 지휘 개체)은 표시 전용 외형이다.
 * 렌더러가 Enemy.ranged / Enemy.elite 를 보고 고른다(시뮬레이션 종류는 바꾸지 않는다).
 */
export type AlienKind = 'chaser' | 'runner' | 'brute' | 'boss' | 'spitter' | 'warden';

export interface SpriteSpec {
  /** 셀 한 변 길이(월드 단위). 실루엣이 판정 반지름 밖으로 나가는 부분까지 담는다. */
  cell: number;
  /** 구울 때 기준 반지름(월드 단위). 실제 개체 반지름이 다르면 그 비율로 확대·축소해 그린다. */
  baseRadius: number;
  /** 애니메이션 프레임 수 (1 = 정지 그림) */
  frames: number;
  /** 초당 애니메이션 주기 수 (시뮬레이션 시간 기준) */
  cyclesPerSecond: number;
}

/** 외계체 스프라이트 사양. alert 가 있으면 보행 프레임 뒤에 예고 자세 1열을 더 굽는다. */
export interface AlienSpriteSpec extends SpriteSpec {
  /** 예고 자세(사수 조준 0.6초 = 관 끝 흰빛, 보스 돌진 예고 = 앞다리 모음 + 등 균열 흰빛) */
  alert?: boolean;
  /** 떠 있는 개체: 렌더러가 회전하지 않는 바닥 그림자 타원을 먼저 깔고 몸을 위로 띄운다 */
  hover?: { shadowW: number; lift: number };
}

/**
 * 적 실루엣 — 선발대(잿빛) 계통 기본 스킨 (03 적 설계 개정 2, 3.5 지시서 A1~A4·B1, 결정 32).
 * baseRadius 는 BALANCE 의 충돌 반지름과 같게 둔다(다르면 비율로 보정).
 */
export const ALIEN_SPRITES: Record<AlienKind, AlienSpriteSpec> = {
  chaser: { cell: 36, baseRadius: 12, frames: 4, cyclesPerSecond: 1.8 },
  // 추진 척후체: 그림자 폭 0.9r, 몸에서 0.4r 위로 떠 있다 (판정은 지상 그대로)
  runner: { cell: 40, baseRadius: 10, frames: 4, cyclesPerSecond: 2.6, hover: { shadowW: 0.9, lift: 0.4 } },
  brute: { cell: 52, baseRadius: 18, frames: 4, cyclesPerSecond: 0.9 },
  boss: { cell: 132, baseRadius: 40, frames: 8, cyclesPerSecond: 0.5, alert: true },
  // 표시 전용: baseRadius 는 balance.ranged.spitter.radius, 챕터 3 포획 대상 radius 와 같게 둔다
  spitter: { cell: 40, baseRadius: 12, frames: 4, cyclesPerSecond: 1.6, alert: true },
  warden: { cell: 76, baseRadius: 24, frames: 4, cyclesPerSecond: 0.8 },
};

// ---------- 계통 스킨 (03 3.4 안 A, 결정 32) ----------
// 같은 적 ID·행동을 챕터(일반 미션은 미션 종류)에 따라 다른 계통의 외형으로 그린다. 표시 계층 전용이며
// 시뮬레이션 상태·결정성과 무관하다. 스프라이트가 아직 없는 계통은 선발대 외형으로 폴백한다.

/** 그리는 계통 (vanguard = 위 ALIEN_SPRITES 기본 외형) */
export type AlienSkin = 'vanguard' | 'infested' | 'machine';
/** 군중 계통 지정값. mixed 는 개체 id 해시로 세 계통 중 하나를 고른다(시뮬레이션 RNG 를 쓰지 않음) */
export type CrowdFamily = AlienSkin | 'mixed';
export const ALIEN_SKINS: readonly AlienSkin[] = ['vanguard', 'infested', 'machine'];
/** 계통 스킨이 바꿔 그리는 군중 ID (특수 적·보스는 고유 외형) */
export type CrowdKind = 'chaser' | 'runner' | 'brute';
export const CROWD_KINDS: readonly CrowdKind[] = ['chaser', 'runner', 'brute'];
export function isCrowdKind(look: AlienKind): look is CrowdKind {
  return look === 'chaser' || look === 'runner' || look === 'brute';
}

/**
 * 계통별 스킨 스프라이트 (2차: 챕터 4 감염 유충·숙주, 5 정찰 드론·보행기). 비어 있으면 선발대로 그린다.
 * 키: 계통 → 군중 ID → 사양. 팔레트는 ALIEN_SKIN_PALETTES 의 같은 자리.
 */
export const ALIEN_SKIN_SPRITES: Partial<Record<Exclude<AlienSkin, 'vanguard'>, Partial<Record<CrowdKind, AlienSpriteSpec>>>> = {
  // 감염 (03 3.5 E4): 번식 유충·새끼 번식체(지네형 마디 물결), 굳은 숙주(비틀거림)
  infested: {
    chaser: { cell: 36, baseRadius: 12, frames: 4, cyclesPerSecond: 2.4 },
    runner: { cell: 40, baseRadius: 10, frames: 4, cyclesPerSecond: 3.0 },
    brute: { cell: 52, baseRadius: 18, frames: 4, cyclesPerSecond: 0.8 },
  },
  // 기계 (03 3.5 F4): 드론 둘은 떠 있어 바닥 그림자, 소형 보행기는 다리 대각 교대
  machine: {
    chaser: { cell: 36, baseRadius: 12, frames: 2, cyclesPerSecond: 1.5, hover: { shadowW: 0.8, lift: 0.45 } },
    runner: { cell: 40, baseRadius: 10, frames: 4, cyclesPerSecond: 3.0, hover: { shadowW: 0.7, lift: 0.4 } },
    // 다리가 셀 밖으로 잘리지 않도록 지시서(52)보다 조금 크게
    brute: { cell: 60, baseRadius: 18, frames: 4, cyclesPerSecond: 1.1 },
  },
};
const INFESTED_PALETTE = ['#d9cfae', '#a89c7a', '#6e6450', '#b8323c', '#ff8a8a'];
const MACHINE_PALETTE = ['#9aa3ad', '#646c76', '#3b4048', '#ff9a3c', '#ffe0b0'];
/** 첫 색 = 기본색(그림 함수의 body) */
export const ALIEN_SKIN_PALETTES: Partial<Record<Exclude<AlienSkin, 'vanguard'>, Partial<Record<CrowdKind, string[]>>>> = {
  infested: {
    chaser: INFESTED_PALETTE,
    runner: INFESTED_PALETTE,
    // 숙주 회녹 피부 + 그늘, 옷 2색, 혹 상아 2색, 붉은 틈
    brute: ['#8a9a78', '#5e6b52', '#6b5f55', '#4a423b', '#d9cfae', '#a89c7a', '#6e6450', '#b8323c'],
  },
  machine: { chaser: MACHINE_PALETTE, runner: MACHINE_PALETTE, brute: MACHINE_PALETTE },
};
/** 혼성 군중(챕터 6~7) 둥지 문양 덧그림 (03 3.5 H): 짙은 자주 혈관 2줄, 알파 0.6 */
export const NEST_OVERLAY = { color: '#5a2f6e', alpha: 0.6 };

/** 챕터 번호 → 군중 계통 (03 4.1): 1~3 선발대, 4 감염, 5 기계, 6~7 혼성 */
export function crowdFamilyForChapter(chapterNumber: number): CrowdFamily {
  if (chapterNumber === 4) return 'infested';
  if (chapterNumber === 5) return 'machine';
  if (chapterNumber >= 6) return 'mixed';
  return 'vanguard';
}

/** 개체가 실제로 입을 계통. mixed 는 id 해시로 고른다 (같은 개체는 늘 같은 계통) */
export function skinForEnemy(family: CrowdFamily, enemyId: number): AlienSkin {
  if (family !== 'mixed') return family;
  const h = Math.imul(enemyId ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  return ALIEN_SKINS[(h >>> 13) % ALIEN_SKINS.length];
}

/**
 * 작전 목표 표시물용 추가 스프라이트 (objectiveView 등에서 sprites.drawExtraSprite 로 그린다).
 * - acidShot: 사격체의 산성 탄 (방향 없음, 꿈틀거림 4프레임). baseRadius = balance.ranged.spitter.shotRadius
 * - salvage: 회수 잔해 (반짝임 꺼짐/켜짐 2프레임)
 * - evacBeacon: 후송 지점 신호기 (표시등 꺼짐/켜짐 2프레임)
 * - evacPad: 후송 지점 바닥 표식 (1프레임, 128wu 정사각)
 * - captureLock: 포획 확보 표식 (조임쇠 4개, 회전 없이 4프레임 맥동)
 */
export type ExtraSpriteId = 'acidShot' | 'salvage' | 'evacBeacon' | 'evacPad' | 'captureLock';

/**
 * 잿빛 사수의 플라스마 탄 (03 3.5 A4): 길쭉한 물방울(길이 = 탄 반경 × 2.4), 연두 몸 + 흰 중심 + 꼬리 2프레임.
 * 진행 방향으로 돌아가야 하므로 16방향(행) × 2프레임(열)으로 굽는다. baseRadius = balance.ranged.spitter.shotRadius
 */
export const PLASMA_SHOT_SPRITE: SpriteSpec = { cell: 34, baseRadius: 6, frames: 2, cyclesPerSecond: 8 };
export const PLASMA_SHOT_PALETTE = ['#a6ff4d', '#5fae22', '#f4ffe0', '#d8ff9a'];
export const EXTRA_SPRITES: Record<ExtraSpriteId, SpriteSpec> = {
  acidShot: { cell: 22, baseRadius: 6, frames: 4, cyclesPerSecond: 3 },
  salvage: { cell: 36, baseRadius: 12, frames: 2, cyclesPerSecond: 0.7 },
  evacBeacon: { cell: 40, baseRadius: 14, frames: 2, cyclesPerSecond: 1.5 },
  evacPad: { cell: 128, baseRadius: 60, frames: 1, cyclesPerSecond: 0 },
  captureLock: { cell: 72, baseRadius: 30, frames: 4, cyclesPerSecond: 1.2 },
};

/** 작전 목표 표시색. style.css 의 --goal / --acid / --extract / --shield 와 같다. */
export const OBJECTIVE_COLORS = {
  goal: '#ffd166', // 목표(잔해·포획)
  acid: '#a6ff4d', // 사격체·적 탄
  acidCore: '#f4ffe0',
  extract: '#6cf08a', // 후송
  shield: '#7fd4ff', // 엘리트 보호막
} as const;

/** 요원: 판정 반지름 × scale 크기로 그린다. 프레임은 걸음 위상. */
export const AGENT_SPRITE = { cell: 48, baseRadius: 14, scale: 1.2, frames: 8, stridesPerSecond: 14 / (Math.PI * 2) };

/** 에너지 시료: 작은 것(값 1)·큰 것(값 2 이상) 두 크기 */
export const SAMPLE_SPRITE = { cell: 28, sizes: [5, 7] as const };

/** 방어 드론: 표시등 꺼짐/켜짐 2프레임 */
export const DRONE_SPRITE = { cell: 32, baseRadius: 12 };

/** 펄스 탄 */
export const ROUND_SPRITE = { cellW: 28, cellH: 12, baseRadius: 5 };

/** 배경 장식 타일 */
export const GROUND = { tile: 128, variants: 16, laneEvery: 6 };

/** 스프라이트를 구울 때의 해상도 배율 (고DPI 화면에서도 선명하도록) */
export const SPRITE_RES = 2;

/** 픽셀 스프라이트 공통: 아트 1픽셀 = 월드 2단위 (16px 캐릭터 ≈ 32wu, 시설 팩 해상도와 맞춤) */
export const PIXEL = {
  wuPerPx: 2,
  /** 미리 구울 진행 방향 수 (회전한 픽셀이 깨지지 않도록 방향별로 따로 래스터화) */
  dirs: 16,
  /** 래스터화 후 이 값 이상의 알파만 불투명 픽셀로 남긴다 (0~255) */
  alphaCut: 96,
  outline: '#000000',
};

/**
 * 카툰 느낌 (사용자 결정 24, 2026-12-18: "2D니까 카툰 느낌 살짝"): 픽셀 스타일은 유지하고
 * 굵은 어두운 외곽선, 밝지만 읽기 쉬운 색, 약간 과장된 비율(대원 머리·무기)만 더한다. [잠정]
 */
export const CARTOON = {
  /** 구운 스프라이트 외곽선 두께 (px). 1 = 예전 시설 팩 톤 */
  outlinePx: 2,
  /** 팔레트 채도·명도 배율 (HSL). 너무 밝으면 바닥과 섞이므로 소폭만 */
  saturation: 1.18,
  lightness: 1.07,
  /** 명도 상한 (흰색으로 날아가지 않도록) */
  maxLightness: 0.86,
  /** 대원 머리 폭 확대 (px, 시트 원본 기준) */
  headWiden: 2,
  /** 손에 든 무기 배율 */
  weaponScale: 1.25,
  /** 외계체 눈·머리 배율 (벡터 그림 단계) */
  eyeScale: 1.4,
  headScale: 1.12,
};

/**
 * 외계체별 양자화 팔레트 (shapes.ts 가 쓰는 색 + 그림자색). 래스터화된 픽셀을 가장 가까운 색으로 맞춘다.
 * 시설 팩처럼 적은 색 수와 검은 외곽선을 유지하기 위함.
 */
export const ALIEN_PALETTES: Record<AlienKind, string[]> = {
  // 선발대(잿빛): 회백 몸 · 그늘 · 짙은 그늘 · 자홍 발광 · 발광 중심 (03 2.11 색 예약: 파랑·청록·초록·금색 금지)
  chaser: ['#a7a3b8', '#6f6a85', '#45405a', '#e070ff', '#ffd6ff'],
  runner: ['#a7a3b8', '#6f6a85', '#45405a', '#ffb347', '#fff0c2', '#e070ff'],
  brute: ['#5b4a6e', '#3a2e48', '#261d30', '#a7a3b8', '#6f6a85', '#e070ff', '#ffd6ff'],
  // 선봉 돌파체: 현행 보스 진홍 팔레트 유지 + 눈띠
  boss: ['#ff3d6e', '#a3214f', '#8a1638', '#5c1230', '#3a0a1c', '#fff0c2'],
  spitter: ['#a7a3b8', '#6f6a85', '#45405a', '#3d4250', '#a6ff4d', '#f4ffe0', '#e070ff'],
  warden: ['#4b3b74', '#2a2044', '#1a1430', '#ffd166', '#a8812e', '#7fd4ff', '#e4ff6a'],
};
export const EXTRA_PALETTES: Record<ExtraSpriteId, string[]> = {
  acidShot: ['#a6ff4d', '#6fbf2a', '#f4ffe0'],
  salvage: ['#8c8f99', '#5a5d66', '#3a3c44', '#c9b27a', '#ffd166', '#fff3c4'],
  evacBeacon: ['#5a5d66', '#3a3c44', '#8c8f99', '#6cf08a', '#d8ffe0', '#2f6b4a'],
  evacPad: ['#2a2d35', '#20222a', '#ffd166', '#141519', '#6cf08a', '#3a3d47'],
  captureLock: ['#ffd166', '#a8812e', '#fff3c4'],
};
export const SAMPLE_PALETTE = ['#3ff0d2', '#d8fff7', '#1f8f80'];
export const DRONE_PALETTE = ['#9fe3ff', '#3d5f78', '#ffffff', '#2b6f9a'];
export const ROUND_PALETTE = ['#bff4ff', '#ffffff', '#7fd0ff'];

// ---------- 분대 (병과 8종 · 무기 단계 3개) [잠정] ----------

/** 병과별 전투복 색: 요원 시트의 흰색(main)·회색(shade)을 이 색으로 치환. accent 는 HP 막대 눈금·DOM 병과 표식(.cls-*)과 같다 */
export const CLASS_COLORS: Record<ClassId, { main: string; shade: string; accent: string }> = {
  rookie: { main: '#b4bca6', shade: '#6c765e', accent: '#b8c0c8' },
  assault: { main: '#e9967a', shade: '#a5523a', accent: '#ff8a5c' },
  infantry: { main: '#c3c98a', shade: '#767c42', accent: '#c8d46a' },
  rocketeer: { main: '#e3a0b4', shade: '#96506a', accent: '#ff8fb0' },
  heavy: { main: '#dcc77a', shade: '#8f7a32', accent: '#d9c36a' },
  sniper: { main: '#93d69c', shade: '#3f7d4a', accent: '#7fe08a' },
  support: { main: '#9fd0ff', shade: '#4f86c6', accent: '#7fd4ff' },
  engineer: { main: '#c9a6e8', shade: '#7a55a0', accent: '#c79bff' },
};

/** 병과 주무기 종류 (표시명은 content.ts CLASS_WEAPON_NAMES) */
export type WeaponKind = 'rifle' | 'shotgun' | 'mg' | 'sniper';
export const CLASS_WEAPON_KIND: Record<ClassId, WeaponKind> = {
  rookie: 'rifle',
  assault: 'shotgun',
  infantry: 'rifle',
  rocketeer: 'rifle',
  heavy: 'mg',
  sniper: 'sniper',
  support: 'rifle',
  engineer: 'rifle',
};

/** 손에 든 무기 스프라이트: 대원 중심에 놓고 조준 방향으로 16방향을 미리 굽는다 */
export const WEAPON_SPRITE = { cell: 44, baseRadius: 14 };

/** 무기 단계별 색: 재래식(쇠·나무), 레이저(흰 동체·붉은 발광부), 펄스(짙은 동체·청록 발광부) */
export const TIER_PALETTES: Record<WeaponTier, string[]> = {
  conventional: ['#5b636e', '#3a4048', '#8a5a32', '#c9ced6'],
  laser: ['#d8dde4', '#9aa3ae', '#ff5a4a', '#ffd0c8'],
  pulse: ['#2b3442', '#1a202a', '#5fd3ff', '#d8f6ff'],
};

/** 무기 단계별 탄·총구 섬광 색 */
export const TIER_FX: Record<WeaponTier, { round: string; core: string; glow: string; muzzle: string }> = {
  conventional: { round: '#ffd27a', core: '#fff6d8', glow: 'rgba(255, 210, 122, 0.35)', muzzle: '#fff3b0' },
  laser: { round: '#ff5a4a', core: '#ffe0da', glow: 'rgba(255, 90, 74, 0.35)', muzzle: '#ffb0a4' },
  pulse: { round: '#7fd0ff', core: '#ffffff', glow: 'rgba(127, 208, 255, 0.35)', muzzle: '#c8f0ff' },
};
export const TIER_ROUND_PALETTES: Record<WeaponTier, string[]> = {
  conventional: ['#ffd27a', '#fff6d8', '#c99a3a'],
  laser: ['#ff5a4a', '#ffe0da', '#b8322a'],
  pulse: ['#bff4ff', '#ffffff', '#7fd0ff'],
};

/** 중화기병 로켓·의무병 수류탄 (+x 방향, frames 2 = 점멸·불꽃 깜박임) */
export const ORDNANCE_SPRITE = { cell: 36, baseRadius: 6 };
export const ORDNANCE_PALETTES = {
  grenade: ['#5d6b34', '#2f3a1a', '#ff4a3a', '#c9d1a0', '#1a1a14'],
  rocket: ['#d8dde4', '#7a828c', '#ff8a3a', '#ffe08a', '#3a4048'],
};
/** 폭발·치유 연출 색 (rgb 문자열, 알파는 그릴 때) */
export const BLAST_FX = {
  ring: '255, 150, 60',
  core: '#fff3b0',
  fire: '#ff9a3a',
  smoke: '#3a342e',
  scorch: '#120d0a',
  heal: '108, 240, 138',
};

/**
 * 처치 전리품 드롭 (결정 27, 분대 설계 4.2): 연구·제작 재료 6종. 작고 읽기 쉬운 카툰 픽셀.
 * 표시 전용 종류이며, 재료 키(ItemKey)와는 lootKindOf 로 잇는다. frames 2 = 반짝임.
 */
export type LootKind = 'sample' | 'alloy' | 'fragment' | 'core' | 'rare' | 'specimen' | 'gel';
export const LOOT_KINDS: readonly LootKind[] = ['sample', 'alloy', 'fragment', 'core', 'rare', 'specimen', 'gel'];
export const LOOT_SPRITE = { cell: 36, baseRadius: 9, frames: 2 };
export const LOOT_PALETTES: Record<LootKind, string[]> = {
  sample: ['#3ff0d2', '#d8fff7', '#1f8f80'],
  alloy: ['#b9b4d6', '#6f6a96', '#efeaff', '#3d3a5c'],
  fragment: ['#7d858f', '#454c55', '#ff9a3a', '#c9ced6'],
  core: ['#2b3442', '#6cf08a', '#d8ffe0', '#1a202a'],
  rare: ['#e070ff', '#8a2fb8', '#ffd8ff', '#4a1866'],
  specimen: ['#9fd0e8', '#5a2f78', '#b36bdc', '#e8f6ff', '#2c3a44'],
  gel: ['#5a8cff', '#2b47a8', '#e6f0ff', '#2c3a44'],
};
/** HUD·바닥 고리에 쓰는 대표 색 */
export const LOOT_COLORS: Record<LootKind, string> = {
  sample: '#3ff0d2',
  alloy: '#c9c3f0',
  fragment: '#ff9a3a',
  core: '#6cf08a',
  rare: '#e070ff',
  specimen: '#b36bdc',
  gel: '#5a8cff',
};

/** 재료 키(ItemKey) → 드롭 표시 종류. 모르는 키는 null (그리지 않음) */
export function lootKindOf(key: string): LootKind | null {
  if (key.startsWith('specimen:')) return 'specimen';
  return (LOOT_KINDS as readonly string[]).includes(key) ? (key as LootKind) : null;
}

/**
 * 능력 효과 표시 (분대 능력 07, 시뮬레이션 squadFx·Enemy.fx). 모두 표시 전용.
 * 연막 = 회색 뭉게구름, 불길 = 주황 혀, 보호 장막 = 하늘색 육각 거품, 전투 처치 가속 = 노란 잔상,
 * 적 상태: 표적 지정 = 붉은 꺾쇠, 부식 = 녹색 방울, 감속 = 파란 고리.
 */
export const ABILITY_FX = {
  smoke: { light: '#b8bcc0', mid: '#8a9096', dark: '#5c6268', alpha: 0.55, puffs: 9 },
  concealSmoke: { light: '#b4d2dc', mid: '#7fa3b4', dark: '#4a6472', alpha: 0.2, puffs: 11 },
  fire: { core: '#ffe07a', mid: '#ff9a3a', edge: '#d8452a', scorch: 'rgba(18, 10, 6, 0.35)', tongues: 14 },
  shelter: { rgb: '127, 212, 255', ring: 18 },
  care: { color: '#ffd84a' },
  mark: { color: '#ff4a4a' },
  corrode: { color: '#8ef05a', dark: '#3f8a2a' },
  slow: { color: '#7fbcff' },
  /** 끝나기 전 이 시간(초)부터 깜박여 곧 사라짐을 알린다 */
  fadeSec: 1,
};

/** 대원 표시물 크기 (월드 단위) */
export const SOLDIER_FX = {
  hpBarW: 26,
  hpBarH: 4,
  /** 출혈 시간 고리 반지름과 칸 수 */
  bleedRing: 20,
  bleedSegments: 16,
  /** 이 비율 아래로 남으면 빨갛게 깜박인다 */
  bleedCritical: 0.25,
};

/** 외부 이미지 에셋 (Vite BASE_URL 기준 상대 경로. 루트 절대 경로 금지) */
export const IMAGE_ASSETS = {
  agent: 'assets/sprites/guard_white_spritesheet.png',
  tiles: 'assets/tiles/tileset.png',
  doodads: 'assets/tiles/doodads_spritesheet.png',
} as const;
export type ImageAssetId = keyof typeof IMAGE_ASSETS;

/**
 * 요원 시트(16px 셀, 4열 × 7행): 0행 아래, 1행 위, 2행 왼쪽, 3행 오른쪽을 보는 걷기 4프레임.
 * 4~6행(놀람 연출)은 쓰지 않는다. 흰 방호복을 파란 계열 전투복으로 색 치환한다(실행 시 1회).
 */
export const AGENT_SHEET = {
  cell: 16,
  frames: 4,
  rows: { down: 0, up: 1, left: 2, right: 3 },
  framesPerSecond: 8,
  recolor: [
    ['#ffffff', '#9fd0ff'],
    ['#afafaf', '#4f86c6'],
  ] as [string, string][],
};

/** 바닥 장식에 쓰는 시설 팩 셀 (16px 단위 [열, 행], 가로 칸 수). 벽 조각은 장애물로 보일 수 있어 쓰지 않는다. */
export const DECOR_CELLS = {
  plate: { sheet: 'tiles', col: 2, row: 2, w: 1 },
  goo: { sheet: 'doodads', col: 5, row: 3, w: 1 },
  gooBig: { sheet: 'doodads', col: 5, row: 4, w: 1 },
  hazard: { sheet: 'doodads', col: 0, row: 3, w: 1 },
  radiation: { sheet: 'doodads', col: 3, row: 1, w: 1 },
  warning: { sheet: 'doodads', col: 4, row: 1, w: 1 },
  vent: { sheet: 'doodads', col: 0, row: 2, w: 3 },
  debrisA: { sheet: 'doodads', col: 1, row: 4, w: 1 },
  debrisB: { sheet: 'doodads', col: 2, row: 4, w: 1 },
  chip: { sheet: 'doodads', col: 5, row: 2, w: 1 },
} as const satisfies Record<string, { sheet: 'tiles' | 'doodads'; col: number; row: number; w: number }>;
export type DecorId = keyof typeof DECOR_CELLS;

/** 픽셀 바닥 색 (아스팔트) */
export const PIXEL_GROUND = { base: '#1b1c25', light: '#23242f', dark: '#15151c', seam: '#272936', scorch: '#0f0f14' };
