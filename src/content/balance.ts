// 게임 밸런스 수치 데이터.
// 출처: docs/design/00-design-brief.md (DRAFT) 의 시드값.
// "[보충]" 표시는 기획 초안에 없어 Claude Code 가 잠정으로 정한 값이다 (docs/worklogs/2026-12-18-claude-dev.md 3절).
// 수치만 수정해서 HP, 속도, 공격 주기, 생성 시간표, 레벨 요구 XP 등을 조정할 수 있어야 한다.
// 분대 수치(squad·classes·squadWeapons·weaponTiers·abilities)는 분대 설계(docs/design/02-squad-system.md)의 [잠정] 값이다.
import { MECH_BALANCE } from './mech';
import type { ClassId, GunId, MissionKind, WeaponTier } from '../squad/contract';
import { PSI_BALANCE } from './psi';
import { HP_CELLS_BALANCE } from './healthCells';

export type EnemyKind = 'chaser' | 'runner' | 'brute';
/**
 * 원거리 사격 개체 ID. 표시는 baseKind 의 외형을 빌리고(표시 데이터는 테마 계층 소유), 행동·수치만 따로 둔다.
 * 생성 가중치 표에서는 EnemyKind 와 같은 자리에 쓴다.
 */
export type RangedKind = 'spitter';
export type SpawnKind = EnemyKind | RangedKind;
export type WeaponId = 'projectile' | 'orbit' | 'pulse';
export type PassiveId = 'speed' | 'maxHp' | 'might';
export type UpgradeId = WeaponId | PassiveId;

export interface EnemyStats {
  hp: number;
  speed: number; // wu/s
  contactDamage: number;
  xp: number;
  radius: number; // [보충]
}

export interface SpawnSegment {
  from: number; // 초 (포함)
  to: number; // 초 (미포함)
  rate: number; // 초당 생성 수
  weights: Partial<Record<SpawnKind, number>>;
  /**
   * 한쪽에서 몰려오는 물결 (08 3절): 이 구간의 적이 나오는 부채꼴의 전체 각도(라디안). 생략하면 사방에서 나온다.
   * 방향은 시드와 구간 시작 시각으로 정해지고 구간 안에서 바뀌지 않는다. 반대쪽이 비므로 물러날 곳이 생긴다.
   */
  arc?: number;
}

/** 원거리 사격 개체 수치. 접근 → (사거리 안에서 주기마다) 조준 예고(정지, 방향 고정) → 발사 */
export interface RangedStats extends EnemyStats {
  baseKind: EnemyKind; // 외형을 빌릴 일반 적
  holdDistance: number; // 이 거리 안으로는 더 접근하지 않는다
  fireRange: number; // 이 거리 안에서만 조준을 시작한다
  fireInterval: number; // 조준 시작 간격(초)
  telegraphTime: number; // 조준 예고 시간(초). 이 동안 정지하고 방향이 고정된다
  shotSpeed: number;
  shotDamage: number;
  shotRadius: number;
  shotRange: number; // 탄 최대 이동 거리
}


/** 병과 주무기 종류 (표시·탄 종류. 총기 GunId 는 계열에 따라 이 넷 중 하나로 그려진다) */
export type SquadWeaponKind = 'rifle' | 'shotgun' | 'mg' | 'sniperRifle';

/**
 * 병과 주무기 수치 (재래식 기준. 무기 단계 배율과 런 내 화력 단계가 곱해진다).
 * 사격 시스템 결정(설계 3.4, R17): 모든 총기는 연사하고, 한 발 피해는 낮게, 탄은 퍼진다(조준으로 줄어든다).
 */
/** 처치 전리품 재료 키 (기본 3종 + 연구 재료). 유해 specimen:<id> 는 따로 */
export type LootMaterial = 'sample' | 'alloy' | 'core' | 'fragment' | 'rare';

export interface SquadWeaponStats {
  cooldown: number; // 발사(점사 묶음) 간격(초)
  burst: number; // 한 번 당길 때 이어 쏘는 발 수 (점사)
  burstInterval: number; // 점사 안의 발 간격(초)
  damage: number; // 탄 하나의 피해
  range: number; // 조준 시작 거리이자 탄 이동 거리
  speed: number; // 탄 속도
  radius: number; // 탄 반경
  /** 조준 0일 때 흩어짐 표준편차(rad). 실제 = spread × (1 − 조준/100) */
  spread: number;
  pellets: number; // 한 번에 쏘는 탄 수 (산탄)
  cone: number; // 산탄 원뿔 전체 각도(rad). pellets 가 1이면 무시
  pierce: number; // 추가로 관통하는 적 수
  /** 계속 쏘면 퍼짐이 커지는 무기: 최대 퍼짐까지 걸리는 연사 시간(초). 0이면 없음. 쉬면 두 배 빠르게 식는다 */
  heatTime: number;
  /** 최대로 달아올랐을 때 퍼짐 배율 */
  heatSpreadMul: number;
  /** 탄창 (발). 예비 탄은 무한 (설계 3.5 장전 시스템) */
  magazine: number;
  /** 장전 시간(초). perRound 면 한 발 넣는 시간 */
  reloadTime: number;
  /** 한 발씩 장전 (산탄총): 장전 도중 표적이 있으면 들어간 만큼 바로 쏜다 */
  reloadPerRound: boolean;
  /** 이동 중 퍼짐 배율 (분대 설계 12.3, 없으면 1). 돌격소총 기준 1, 카빈 작음, 저격·중기관총 큼 [잠정] */
  moveSpreadMul?: number;
  /** 거치 사격 (중기관총, 12.3): 멈춘 지 delay 초 뒤부터 퍼짐·피해 배율 [잠정] */
  brace?: { delay: number; spreadMul: number; damageMul: number };
  /** 조준 사격 (저격총 조준, 12.5): 새 표적을 고르면 이만큼(초) 조준한 뒤 쏜다 */
  aimTime?: number;
  /** 예열 (기관총, 12.8): 사격을 이어 가면 time 초에 걸쳐 연사 배율이 from → to. 쉬면 식고, 장전하면 처음부터 */
  spinUp?: { time: number; from: number; to: number };
  /** 이동 중 연사 배율 (기관총, 12.8: 걸으며 쏘면 약하다) */
  moveRateMul?: number;
  /** 사격 중 대원 이동 배율 (기관총 −15%, 12.8) */
  firingMoveMul?: number;
  /** 맞은 적 감속 (기관총 제압, 12.8): sec 초 동안 이동 ×mul, 중첩 없음 */
  hitSlow?: { sec: number; mul: number };
  /** 예광탄 표시: 이 수의 배수 번째 탄에 soldierFired.tracer (12.8) */
  tracerEvery?: number;
  /** 관통할 때마다 피해 감소 비율 (저격총 −15%, 12.9) */
  pierceFalloff?: number;
  /** 치명타 (저격총, 12.9): 확률 = 조준 × critPerAim, 피해 × critMul */
  critPerAim?: number;
  critMul?: number;
  /** 정예·지휘 개체·보스에게 피해 배율 (저격총 ×1.3, 12.9) */
  highValueDamageMul?: number;
  /** 근거리 약점 (저격총, 12.9): 사수와 적이 radius 안이면 피해 ×damageMul */
  closePenalty?: { radius: number; damageMul: number };
}

/** 병과 전투 수치. 체력·기동력·의지·방어는 대원 기록(DeployedSoldier)의 개인 능력치를 쓴다. */
export interface ClassStats {
  weapon: SquadWeaponKind;
}

/**
 * 대원 능력·장비가 바꾸는 값. 능력 ID(메타 classes.ts)마다 이 일부를 balance.abilities 에 둔다.
 * 곱셈 값(…Mul)은 곱하고, 나머지는 더한다.
 */
export interface SoldierMods {
  damageMul: number;
  cooldownMul: number;
  rangeMul: number;
  spreadMul: number;
  coneMul: number;
  pellets: number;
  pierce: number;
  shots: number; // 한 번에 쏘는 발사 수 (쌍발)
  aim: number;
  maxHp: number;
  damageReduction: number; // 받는 피해 감소 비율 (합산 후 0~0.8 로 제한)
  invulnMul: number;
  rocketRadiusMul: number;
  rockets: number;
  healMul: number;
  healIntervalMul: number;
  speedBonus: number; // 개인 기동력 가산 비율 (분대 속도는 가장 느린 활동 대원 기준)
  closeDamageMul: number; // squad.closeFireRadius 안의 적에게 주는 피해 배율 (돌파 사격)
  ammoShare: number; // 1이면 squad.ammoShareRadius 안 다른 대원의 장전 시간 × RELOAD_MODS.ammoShareReloadMul (탄약 분배)
  eliteDamageMul: number; // 지휘 개체·엘리트·보스에게 주는 피해 배율
  killReload: number; // 처치 시 다음 발사·장전까지 남은 시간을 이 비율만큼 줄인다 (0~1)
  reloadMul: number; // 장전 시간 배율
  magazineMul: number; // 탄창 배율
}

export const BALANCE = {
  world: {
    viewWidth: 1280, // [보충] 논리 화면 크기
    viewHeight: 720,
    spawnDistanceMin: 780, // [보충] 화면 밖 생성 거리
    spawnDistanceMax: 880,
    separationStrength: 0.5, // [보충] 적끼리 겹침 해소 비율
    despawnDistance: 1600, // [보충] 너무 멀어진 일반 적은 플레이어 주변으로 재배치
  },
  run: {
    fixedDt: 1 / 60,
    bossTime: 300, // 보스 등장 시각
    timeLimit: 360, // 이 시각까지 보스 미처치 시 패배
  },
  player: {
    maxHp: 100,
    speed: 220,
    radius: 14, // [보충]
    invulnTime: 0.75,
    pickupRadius: 28,
    // [잠정 조정] 자석 반경 안의 XP 는 플레이어 쪽으로 끌려온다(실제 획득은 pickupRadius).
    // 밸런스 시뮬레이션에서 수거 지연이 승리 불가의 주원인으로 확인되어 추가. 0 이면 비활성.
    magnetRadius: 110,
    magnetSpeed: 380, // wu/s
    startWeapon: 'projectile' as WeaponId,
  },
  enemies: {
    chaser: { hp: 25, speed: 75, contactDamage: 8, xp: 1, radius: 12 },
    runner: { hp: 15, speed: 150, contactDamage: 6, xp: 1, radius: 10 },
    brute: { hp: 72, speed: 50, contactDamage: 16, xp: 3, radius: 18 }, // 갑주 파괴(crowdRoles.armor)로 90 → 72: 피해 반올림까지 넣어 신병 소총(3점사 7)의 처치 발 수 13발을 유지 (level-design 측정) [잠정]. 결정 81 연발(5.6)에서는 갑주 16발·맨몸 90이면 17발이고, 한 발(0.22초) 차이라 72를 그대로 둔다
  } as Record<EnemyKind, EnemyStats>,
  // [잠정] 챕터 2부터 등장하는 원거리 사격 개체. 챕터 1 생성 일정에는 없다.
  ranged: {
    spitter: {
      baseKind: 'chaser',
      hp: 22,
      speed: 70,
      contactDamage: 5,
      xp: 2,
      radius: 12,
      holdDistance: 260,
      fireRange: 420,
      fireInterval: 3,
      telegraphTime: 0.6,
      shotSpeed: 260,
      shotDamage: 7,
      shotRadius: 6,
      shotRange: 640,
    },
  } as Record<RangedKind, RangedStats>,
  enemyShots: {
    maxActive: 120, // [잠정] 적 탄 동시 상한. 넘으면 발사를 건너뛴다
  },
  // [잠정] 분대 (설계 2·3·6절)
  squad: {
    speed: 220, // 기동력 기본값 (기본 분대·대원 기록이 없을 때)
    soldierRadius: 12,
    formationSpacing: 34, // 분대 중심 ↔ 대형 슬롯 거리
    followSpeedMul: 1.8, // 대원이 슬롯을 따라잡는 속도 배율
    invulnTime: 0.75, // 대원별 피격 후 무적 (단일 요원 시절 값 유지)
    bleedTime: 40, // 의지 50 기준, 쓰러진 뒤 전사까지(초). 업혀 있거나 안정화되면 멈춘다
    bleedPerWill: 0.005, // 의지 1당 출혈 시간 배율 변화 (의지 30 → 0.9배, 100 → 1.25배)
    defaultHp: 100, // 기본 분대 대원 최대 HP
    defaultWill: 40,
    carryReach: 8, // 활동 대원과 쓰러진 대원의 충돌 원 사이 여유 거리
    carrySlow: 0.1, // 업은 대원 한 명당 분대 감속 비율
    minSpeedMul: 0.4, // 감속 하한
    stabilizeReach: 60, // 의무병이 쓰러진 대원을 안정화하는 거리
    defaultAim: 65, // 신병 조준
    firepower: [1, 1.25, 1.55],
    /** 장전 규칙 (설계 3.5): 주변에 적이 없으면 탄이 이 비율 아래일 때 미리 장전(전술 장전) */
    tacticalReloadBelow: 0.5,
    /**
     * 직접 장전 (결정 73, 설계 3.5·12.12) [잠정]: R 로 분대에 장전을 명령한다. 자동 장전 규칙은 바뀌지 않는다.
     * - below / belowEngaged: 탄이 이 비율 아래인 대원만. 표적이 없을 때 / 교전 중일 때
     *   (한가할 때는 다섯 발 저격총이 한 발만 써도 채우고, 교전 중에는 거의 찬 탄창을 버리지 않는다)
     * - perSoldiers: 교전 중에는 활동 대원 이 수마다 한 명씩만 장전한다 (4명이면 2명). 나머지는 탄이 적은 순서로
     *   차례를 기다리며 계속 쏜다. 표적이 없는 대원은 기다리지 않는다
     * - timeMul: 탄이 남은 채 갈면 약실에 한 발이 있어 조금 빠르다. 빈 탄창은 자동과 같다
     * - breakRadius: 한 발씩 넣는 총은 이 거리 안에 적이 붙으면 멈추고 쏜다 (자동 장전은 사거리 안이면 멈춘다)
     */
    manualReload: { below: 0.85, belowEngaged: 0.6, perSoldiers: 3, timeMul: 0.85, breakRadius: 130 },
    /**
     * 보스 우선 조준 [잠정] (총괄 판단 2026-12-19, 챕터 3 "지휘 개체 우선 조준"과 같은 결).
     * 저격병·중화기병(로켓 포함)은 사거리 안 보스를 항상 우선한다. 돌격병·의무병·신병은 보스를 우선하되,
     * 자기 주변 bossCloseThreatRadius 안에 군중이 있으면 그 군중을 먼저 쏜다(포위 방지).
     */
    bossPriority: true,
    bossCloseThreatRadius: 90,
    /** 표적 우선순위 (결정 39, 12.6) [잠정]: 표적을 다시 고르는 간격(초), 밀집 지역 판정 반경과 후보 수(가까운 순) */
    retargetInterval: 0.25,
    clusterRadius: 70,
    clusterCandidates: 24,
    /** 돌파 사격(closeDamageMul)이 적용되는 사수-적 거리 */
    closeFireRadius: 150,
    /** 탄약 분배가 닿는 반경 */
    ammoShareRadius: 200,
    // 야전 지휘 (결정 45, 12.10): 의무병 기본 오라. 활동 중인 의무병 반경 200 안 대원(의무병 자신 포함) 연사 +10%·조준 +5 [잠정]
    fieldCommand: { radius: 200, fireRateBonus: 0.1, aim: 5 },
    /** 교전 중 이 비율 아래면 일찍 장전하되, 다른 대원이 장전 중이면 미루고 끝까지 쏜다(엄호 규칙) */
    coverReloadBelow: 0.3, // 런 내 '분대 화기' 단계(weaponLevels.projectile)별 피해 배율
  },
  classes: {
    rookie: { weapon: 'rifle' },
    assault: { weapon: 'shotgun' },
    heavy: { weapon: 'mg' },
    sniper: { weapon: 'sniperRifle' },
    support: { weapon: 'rifle' },
  } as Record<ClassId, ClassStats>,
  squadWeapons: {
    // 한 발 피해는 장전으로 잃는 시간만큼 올려, 장전 포함 시간당 화력이 장전 도입 전과 비슷하게 맞췄다 [잠정].
    // 결정 97: 탄창을 1.5~2배로 늘렸다(돌격소총 30 → 60). 장전 시간과 한 발 피해는 그대로 두어 늘어난 만큼 강해진다. 표는 분대 설계 3.5·12.3 [잠정]
    // 돌격소총: 연발(결정 81: 사격 방식 선택을 없애며 3점사 → 연발로 고정 [잠정]). 옛 연발 보정(연사 ×0.22·피해 ×0.8·퍼짐 ×1.6)을 접어 넣었다.
    // 60발·장전 1.6초(결정 97 전에는 30발). 30발일 때도 3점사 시절(장전 포함 초당 약 18)보다 화력이 높다 — 같은 조건 분당 처치 128 → 187 (총괄 측정 2026-12-24)
    rifle: { cooldown: 0.22, burst: 1, burstInterval: 0, damage: 5.6, range: 400, speed: 680, radius: 4, spread: 0.224, pellets: 1, cone: 0, pierce: 0, heatTime: 0, heatSpreadMul: 1, magazine: 60, reloadTime: 1.6, reloadPerRound: false },
    // 산탄총: 7알 원뿔(고정 ±17°) + 알마다 퍼짐, 빠른 펌프, 10발·한 발씩 0.4초 — 근접 전탄 시 초당 약 47.
    // 08 7절: 사거리 240 → 300·한 알 6 → 8. 적이 닿기 전에 쏠 거리가 짧아 피해 비중이 가장 낮았다 [잠정]
    shotgun: { cooldown: 0.8, burst: 1, burstInterval: 0, damage: 8, range: 300, speed: 620, radius: 3, spread: 0.2, pellets: 7, cone: 0.6, pierce: 0, heatTime: 0, heatSpreadMul: 1, magazine: 10, reloadTime: 0.4, reloadPerRound: true },
    // 기관총 = 경기관총 (결정 35·44, 12.3·12.8 "멈춰 서서 쏟아붓는 제압 화기"; 이동형 대안).
    // 기본 초당 5발 × 예열(1초에 ×0.5 → ×1.6), 관통 1, 맞으면 0.6초 20% 감속, 사거리 480(소총 ×1.2), 탄 120·장전 2.5초,
    // 사격 중 이동 −15%, 걸으며 쏘면 연사 ×0.55·퍼짐 ×1.15, 멈춘 지 0.8초 뒤 거치(퍼짐 ×0.5·피해 ×1.2).
    // 장전 포함 초당(전탄, 관통 제외): 예열 전 약 9, 걸으며 약 16 (돌격소총 약 23 보다 약함), 서서 예열 약 27, 거치 약 33
    mg: { cooldown: 0.2, burst: 1, burstInterval: 0, damage: 4, range: 480, speed: 760, radius: 3, spread: 0.24, pellets: 1, cone: 0, pierce: 1, heatTime: 3, heatSpreadMul: 1.8, magazine: 120, reloadTime: 2.5, reloadPerRound: false, moveSpreadMul: 1.15, moveRateMul: 0.55, firingMoveMul: 0.85, spinUp: { time: 1, from: 0.5, to: 1.6 }, brace: { delay: 0.8, spreadMul: 0.5, damageMul: 1.2 }, hitSlow: { sec: 0.6, mul: 0.8 }, tracerEvery: 3 },
    // 저격총 (결정 44, 12.9 "한 발에 하나, 줄 세우면 여럿"): 조준 사격 50 — 같은 단계 군중 적 한 발 처치(펄스 위협도 10 추적체까지; 08 4절로 군중 HP 가 낮아져 70 → 50),
    // 관통 3(관통마다 피해 −30%), 치명 확률 = 조준 × 0.25/70 (조준 70이면 25%)·피해 ×2, 정예·지휘 개체·보스 ×1.6,
    // 사거리 640(소총 ×1.6), 반경 120 안 피해 −30%, 8발·장전 2.2초, 새 표적 0.3초 조준, 이동 중 퍼짐 ×1.4
    sniperRifle: { cooldown: 1.2, burst: 1, burstInterval: 0, damage: 50, range: 640, speed: 1100, radius: 4, spread: 0.035, pellets: 1, cone: 0, pierce: 3, heatTime: 0, heatSpreadMul: 1, magazine: 8, reloadTime: 2.2, reloadPerRound: false, aimTime: 0.3, moveSpreadMul: 1.4, pierceFalloff: 0.3, critPerAim: 0.25 / 70, critMul: 2, highValueDamageMul: 1.6, closePenalty: { radius: 120, damageMul: 0.7 } },
    // ── 계열 기본이 아닌 총 (결정 35, 12.3) [잠정]. 기본 총(돌격소총·펌프 산탄총·경기관총·저격총)은 위 계열 키를 쓴다 ──
    // 전투소총: 반자동, 한 발 피해 높음, 퍼짐 작음, 탄창 36 — 장전 포함 초당 약 19.5
    battleRifle: { cooldown: 0.72, burst: 1, burstInterval: 0, damage: 15, range: 440, speed: 760, radius: 4, spread: 0.07, pellets: 1, cone: 0, pierce: 0, heatTime: 0, heatSpreadMul: 1, magazine: 36, reloadTime: 1.8, reloadPerRound: false, moveSpreadMul: 1.15 },
    // 카빈: 짧은 사거리, 빠른 연사, 장전 빠름, 이동 중 퍼짐 작음, 탄창 50 — 초당 약 20.7
    carbine: { cooldown: 0.2, burst: 1, burstInterval: 0, damage: 4.6, range: 300, speed: 660, radius: 3, spread: 0.16, pellets: 1, cone: 0, pierce: 0, heatTime: 0, heatSpreadMul: 1, magazine: 50, reloadTime: 1.1, reloadPerRound: false, moveSpreadMul: 0.7 },
    // 자동 산탄총: 연사 빠름, 산탄 5알, 탄창 12, 장전 2.6초(탄창식) — 근접 전탄 시 장전 포함 초당 약 61
    autoShotgun: { cooldown: 0.32, burst: 1, burstInterval: 0, damage: 6.5, range: 275, speed: 620, radius: 3, spread: 0.2, pellets: 5, cone: 0.5, pierce: 0, heatTime: 0, heatSpreadMul: 1, magazine: 12, reloadTime: 2.6, reloadPerRound: false },
    // 지정사수 소총: 반자동 연사, 피해 중간, 사거리 김, 관통 없음, 18발 — 초당 약 28.5
    dmr: { cooldown: 0.45, burst: 1, burstInterval: 0, damage: 16, range: 700, speed: 1150, radius: 4, spread: 0.05, pellets: 1, cone: 0, pierce: 0, heatTime: 0, heatSpreadMul: 1, magazine: 18, reloadTime: 2.0, reloadPerRound: false, moveSpreadMul: 1.25 },
    // 중기관총 (12.7 중화기병 대표 무기, 12.8): 한 발 5, 탄 220, 장전 4.5초, 멈춘 지 0.5초 뒤 거치, 걸으며 쏘면 연사 ×0.7·퍼짐 ×1.6, 가열 큼.
    // 장전 포함 초당(전탄, 관통 제외): 걸으며 약 25(퍼짐이 커 실제 명중은 돌격소총보다 낮다), 서서 예열 약 34, 거치 약 41 (가장 강함)
    // 2026-12-24: 걸으며 연사 ×0.45 → ×0.7. 중화기 4명 분대가 초반 작전(2개월)에서 19~38%로 무너져서 올렸다 (squad-meta 측정) [잠정]
    hmg: { cooldown: 0.2, burst: 1, burstInterval: 0, damage: 5, range: 480, speed: 760, radius: 3, spread: 0.28, pellets: 1, cone: 0, pierce: 1, heatTime: 3, heatSpreadMul: 2.2, magazine: 220, reloadTime: 4.5, reloadPerRound: false, moveSpreadMul: 1.6, moveRateMul: 0.7, firingMoveMul: 0.85, spinUp: { time: 1, from: 0.5, to: 1.6 }, brace: { delay: 0.5, spreadMul: 0.5, damageMul: 1.2 }, hitSlow: { sec: 0.6, mul: 0.8 }, tracerEvery: 3 },
    // 회전식 기관포 (기갑병 전용, 09 4절): 짧은 사거리에 넓게 퍼붓고 걸으면서도 그대로 쏜다. 기관총의 감속·거치·관통이 없다.
    // 탄 250, 장전 포함 초당(전탄) 약 22 [잠정]
    rotaryCannon: { cooldown: 0.12, burst: 1, burstInterval: 0, damage: 3, range: 300, speed: 700, radius: 3, spread: 0.32, pellets: 1, cone: 0, pierce: 0, heatTime: 0, heatSpreadMul: 1, magazine: 250, reloadTime: 4, reloadPerRound: false, spinUp: { time: 0.6, from: 0.5, to: 1 }, tracerEvery: 4 },
  } as Record<SquadWeaponKind, SquadWeaponStats> & Partial<Record<GunId, SquadWeaponStats>>,
  /** 기갑병 (content/mech.ts) */
  mech: MECH_BALANCE,
  /** 무기 단계 배율 (재래식 → 레이저 → 펄스) */
  weaponTiers: {
    conventional: { damageMul: 1, cooldownMul: 1, speedMul: 1 },
    laser: { damageMul: 1.35, cooldownMul: 0.9, speedMul: 1.15 },
    pulse: { damageMul: 1.8, cooldownMul: 0.8, speedMul: 1.3 },
  } as Record<WeaponTier, { damageMul: number; cooldownMul: number; speedMul: number }>,
  /** 병과 보조 행동: 중화기병 로켓, 의무병 회복 */
  classKits: {
    // interval·heal.interval 은 07 능력 heavy_rocket_launcher·support_medic_kit 의 쿨다운과 같게 둔다(테스트가 비교)
    // minCluster: 로켓은 반경 radius 안에 적이 이만큼 모인 곳만 노린다(07 조건 cluster). 보스는 따로 우선한다
    rocket: { interval: 6, damage: 40, radius: 85, speed: 420, range: 460, minDistance: 90, minCluster: 5 },
    heal: { interval: 8, amount: 12, radius: 220 },
  },
  /**
   * 수류탄(소형 장비): 장착한 대원이 밀집 지점에 자동 투척. 사용 횟수는 장비 데이터(items.ts uses).
   * minCluster 이상 모인 곳만 노리고, 판단은 checkInterval 마다 한다. 폭발 처치는 무기 파편만 파괴(설계 5.2, 6단계 보고서에서 반영).
   */
  /**
   * 탈출 (설계 6·8절): 목표를 달성하거나 철수를 요청하면 후송 지점이 열리고, 분대 중심이 반경 안에 들어가면 탈출한다.
   * 회수 목표는 자기 후송 지점(chapters.ts)을 쓰고, 나머지는 열리는 순간 분대 중심에서 이 거리 범위에 놓는다.
   */
  /**
   * 처치 전리품 (결정 27, 분대 설계 4.2, 적 설계 03 3.3) [잠정 수치].
   * table: 적 안정 ID → 재료 키 → [드롭 확률, 수량]. 03 표의 소·중·대를 확률·수량으로 옮겼다.
   * 유해(specimen:<id>)는 표와 별개로 해부가 있는 적 종류마다 첫 처치에 1구 떨어진다.
   */
  loot: {
    /** 대원이 줍는 거리 (대원 중심 ~ 전리품) */
    pickupRadius: 30,
    /** 이 거리 안의 전리품은 가장 가까운 활동 대원 쪽으로 끌려온다 (지나가며 줍기) */
    magnetRadius: 70,
    magnetSpeed: 260,
    /** 현장 전리품 상한. 넘치면 같은 재료의 가장 오래된 전리품에 수량을 더한다(성능) */
    maxField: 300,
    table: {
      chaser: { sample: [0.04, 1] },
      runner: { sample: [0.04, 1] },
      brute: { sample: [0.15, 1], alloy: [0.1, 1] },
      invasion_leader: { sample: [1, 10], alloy: [1, 5], core: [1, 1] },
      spitter: { sample: [0.06, 1], fragment: [0.15, 1] },
      warden: { sample: [1, 3], fragment: [1, 3], core: [1, 1] },
    } as Record<string, Partial<Record<LootMaterial, readonly [number, number]>>>,
  },
  extraction: { distMin: 420, distMax: 600, radius: 80 },
  /**
   * 수송기 탈출 (분대 설계 12.1, 결정 33) [잠정 수치]. 시간은 초.
   * 목표 달성 → objectiveArrive 뒤 착륙, 탈출 요청 → requestArrive 뒤 착륙, 목표 미달성으로 제한 시간에 이르면
   * 제한 시각에 착륙하도록 자동 출발. 착륙 뒤 wait 동안 기다리고, 구역 안 대원이 boardInterval 마다 한 명씩 탄다.
   * 이륙 연출(takeoff) 동안 결과를 보류한다. 착륙 구역 반경은 extraction.radius(회수 목표는 자기 후송 지점 반경).
   */
  dropship: { objectiveArrive: 20, requestArrive: 30, wait: 15, boardInterval: 0.5, takeoff: 2.5 },
  /**
   * 미션 규모 보정 [잠정]: 적 생성 속도 = 일정 × (1 + perExtraSoldier × (인원 − 1)) × (1 + perThreat × 위협도),
   * 적 HP = 기본 × difficultyHp[난이도 − 1]. 일반 적 상한(spawn.maxActive)은 위협도로 capMax 까지 오른다(6.13).
   */
  /**
   * 미션 규모 보정 [잠정]. baseRate: 지상 작전 적 생성률 기본 배율 — 런 안 카드(화력 단계·장치·패시브)가 없어진 만큼
   * 낮췄다(결정 26, 봇 측정은 작업 일지). 출격 인원·위협도·난이도는 그 위에 곱한다.
   */
  missionScale: {
    baseRate: 0.48,
    perExtraSoldier: 0.25,
    perThreat: 0.36, // [잠정] 08 4절: 위협도는 적 한 마리의 체력보다 적 수로 올린다
    difficultyHp: [1, 1.05, 1.1],
    /**
     * 위협도 곡선 [잠정]: 보정에 쓰는 실효 위협도 = 위협도^threatCurve / threatRef^(threatCurve−1).
     * 1 이면 직선. 1 보다 크면 낮은 위협도(초반)는 완만하고 threatRef 에서 직선과 만난다.
     */
    threatCurve: 1.3,
    threatRef: 8,
    /** 위협도 1당 일반 적 HP 배율 가산 [잠정] */
    hpPerThreat: 0.3,
    /** 위협도 1당 모든 생성 구간에 더하는 초당 생성 수 [잠정]. 곱셈(perThreat)과 달리 짧은 작전 초반도 압박한다 */
    flatRatePerThreat: 0,
    /** 포획 목표 HP 에 거는 위협도 HP 가산의 몫 [잠정]. 한 마리뿐인 목표라 분대 화력이 오르는 만큼 크게 올린다 (08 4절) */
    objectiveHpShare: 5,
    /** 보스 HP 에 거는 위협도 HP 가산의 몫 [잠정]. 보스전이 어느 시기에나 20~40초가 되게 (08 4절) */
    bossHpShare: 2,
    /**
     * 미션 종류별 위협도 가중 [잠정]: 실효 위협도에 곱한다. 없는 종류는 1.
     * 08 4절: 종류마다 배율이 크게 달라(소탕 0.9 · 포획 4.3) 같은 위협도의 적 체력이 5배까지 벌어졌다. 비우고 kindRate 로 맞춘다.
     */
    kindThreat: {} as Partial<Record<MissionKind, number>>,
    /** 미션 종류별 생성률 배율 [잠정] (08 5절): 작전 길이·목표 차이를 적 체력이 아니라 적 수로 맞춘다. 없는 종류는 1 */
    kindRate: { recover: 1.18, capture: 1.2, rescue: 1, destroy: 0.77 } as Partial<Record<MissionKind, number>>,
    /** 미션 종류별 위협도 곡선 [잠정]: 있으면 threatCurve 대신 쓴다 (분대 장비가 강해질수록 난이도가 다르게 오르는 작전 보정) */
    kindCurve: {} as Partial<Record<MissionKind, number>>,
    /** 총공세 구간 [잠정]: 위협도가 surgeFrom 을 넘으면 넘은 만큼 × surgePerThreat 를 곡선 값에 더한다 (위협도 10 "거의 불가") */
    surgeFrom: 8,
    surgePerThreat: 2.5,
    /**
     * 기본 군중(군중 종류) HP 는 실효 위협도가 아니라 **위협도 그대로**에 건다 [잠정] (총괄 2026-12-19, 다 절충):
     * 같은 단계 무기로 후반에도 10발 안팎(최대 15발)에 쓰러지게 한다. 단단함은 중장갑·정예·지휘 개체가 맡는다.
     */
    crowdKinds: ['chaser', 'runner'] as SpawnKind[],
    crowdHpPerThreat: 0.2,
    /**
     * 많은 적 [잠정] (결정 82, horde.ts): 무리 적 하나가 뽑힐 때 count 기를 내보내고 HP·접촉 피해를 낮춘다.
     * byThreat 는 출격 위협도 사이를 직선으로 잇는다. indoor 는 실내 맵과 비행체 (문에서 막히므로 적게). maxActive 는 이 배율이 걸린 작전의 동시 상한
     */
    horde: {
      maxActive: 600,
      byThreat: [
        { threat: 1, count: 5, hp: 0.2, damage: 0.3, open: 2.5, burst: 24, pass: 0 },
        { threat: 4, count: 3, hp: 0.2, damage: 0.25, open: 2, burst: 24, pass: 1 },
        { threat: 8, count: 1.9, hp: 0.28, damage: 0.25, open: 1.5, burst: 16, pass: 1 },
        { threat: 9, count: 1.4, hp: 0.3, damage: 0.25, open: 1.5, burst: 16, pass: 1 }, // 하한 분대가 210일에 무너져(38%) 이 위로는 덜 늘린다
      ],
      /** 시작 배율(open)을 그대로 두는 시간과 1로 다 줄어드는 시간 (초) */
      opening: { holdSec: 30, fadeSec: 75 },
      /** 작전 종류별로 늘리는 몫 (count − 1 에 곱한다). 처음부터 적이 많은 작전은 덜 늘린다. 없는 종류는 1 */
      kindShare: { recover: 0.5, capture: 0.7, defuse: 0.5, rescue: 0.2 } as Partial<Record<MissionKind, number>>,
      /** 스토리 챕터별 조정: 늘리는 몫(count − 1)과 무리의 HP·접촉 피해에 곱한다. 챕터 6은 연결체·통제체·강습체가 겹쳐 같은 배율로는 승률이 94 → 63%로, 챕터 7은 강한 분대가 98 → 80%로 떨어졌다 */
      byChapter: { 'ch6-nest': { share: 0.75, hp: 0.65, damage: 0.75 }, 'ch7-source': { share: 0.6, hp: 0.7, damage: 0.75 } } as Partial<Record<string, { share: number; hp: number; damage: number }>>,
      indoor: { count: 1.5, hp: 0.6, damage: 0.6, open: 1, burst: 0, pass: 0, maxActive: 250 },
    },
    /** 동시 상한: 기본 maxActive + 위협도 × capPerThreat, 최대 capMax [잠정] (렌더·시뮬레이션 비용 측정은 작업 일지 6.13) */
    capPerThreat: 10,
    capMax: 350,
    /** 중장갑(brute)·원거리 적 생성 가중 × (1 + heavyWeightPerThreat × 실효 위협도) [잠정] */
    heavyKinds: ['brute', 'spitter'] as SpawnKind[],
    heavyWeightPerThreat: 0.15,
    /** 생성 방향: 분대 이동 방향 앞쪽 부채꼴(±forwardCone 라디안)에서 나올 확률 = 실효 위협도 × forwardPerThreat (최대 forwardMax) [잠정] */
    forwardPerThreat: 0.02,
    forwardMax: 0.5,
    forwardCone: 1,
    /**
     * 처치 전리품 확률을 1/(1 + lootPerThreat × 실효 위협도)로 나눈다 [잠정] (08 4절). 적 수가 위협도로 크게 늘어도
     * 작전 한 번의 전리품 기대량을 결정 53 이전과 비슷하게 지킨다. 확정 전리품(보스·지휘 개체)은 그대로다
     */
    lootPerThreat: 0.25,
    /** 위협도 1당 적 피해(접촉·탄) 배율 가산 [잠정] */
    damagePerThreat: 0.2,
    /** 위협도 1당 정예 변형 확률 가산 [잠정] */
    elitePerThreat: 0.05,
    /** 정예 변형이 나오기 시작하는 실효 위협도 [잠정] (08 4절): 첫 작전에서는 일반 적만 배운다 */
    eliteFromThreat: 1,
    /** 정예 변형 확률 상한 [잠정] */
    eliteMax: 0.3,
  },
  /** 정예 변형 (적 설계 03 2.8) [잠정]: 어떤 일반 적에도 붙는 수식어. 같은 ID, 표시만 variant 'elite' */
  /** 정예 변형 (03 2.8) [잠정]: 전리품은 확률 ×dropChanceMul(최대 1), 수량 ×dropAmountMul */
  eliteVariant: { hpMul: 2, damageMul: 1.3, radiusMul: 1.12, dropChanceMul: 1.5, dropAmountMul: 2 },
  /**
   * 군중 역할 행동 (03 3.6.4, 개정 3) [잠정]. 수치는 level-design 이 재서 맞춘다. 난수를 쓰지 않는다.
   * packs (무리장과 굳음): from 초 뒤 일반 생성 표의 잿빛 척후체 every 기마다 1기가 무리장이 되고, 곁에 무리원이 함께 나온다
   * (무리 크기 sizeMin~sizeMax, 무리원 수만큼 생성 예산을 미리 쓴다 — 총 적 수는 그대로). 동시 무리장은 maxLeaders 기까지.
   * 무리장 HP ×leaderHpMul·크기 ×leaderRadiusMul, 살아 있으면 반경 auraRadius 안 무리원 이동 ×auraSpeedMul.
   * 무리장이 죽으면 무리원은 freezeTime 초 굳는다(이동·접촉 피해 0). 작전별 시작 시각·끄기는 ChapterDef.packs
   * armor (갑주 파괴): 일반 갑주 돌격체는 HP 가 threshold 비율 아래가 되기 전까지 받는 피해 ×damageMul, 깨진 뒤 이동 ×brokenSpeedMul.
   * damageMul 1 이면 끈 것과 같다
   * flank (측면 우회): 일반 추진 척후체는 표적 대원을 향한 직선에서 angleDeg 도 벗어나 돌아 들어오다가 straightDistance 안에서 곧장 달려든다.
   * 좌우는 적 id 의 짝홀. angleDeg 0 이면 끈 것과 같다
   */
  /**
   * 번식체·숙주 (03 3.6.4 D, 챕터 4) [잠정]. 번식 모체가 낳는 번식체(role infector, 추진 척후체 외형)는 반경 seekRadius 안의
   * 살아 있는 시민을 먼저 노리고, 닿으면(infectReach) 시민이 숙주가 된다. 숙주는 hatchTime 초 뒤 터져 번식 유충(larvaKind) larvae 기를 낸다.
   * 그 전에 잡으면 유충이 나오지 않는다. warnTime 은 터지기 전 깜빡임 예고(표시층). enabled false 면 번식체는 추진 척후체처럼 대원만 쫓는다
   */
  /**
   * 보수 드론 (03 3.6.4 E, 챕터 5) [잠정]. 작전 데이터 ChapterDef.repairDrones 가 있으면 기계(거점 구조물·중보행 포대)마다
   * 드론을 perMachine 기까지 interval 초마다 하나씩 붙인다. 드론은 집 기계 둘레(orbit)를 돌며 반경 range 안에서 가장 많이 다친 기계를
   * 초당 최대 HP × repairFrac 만큼 고친다. 고칠 기계가 하나도 없으면 가장 가까운 대원에게 날아가 armReach 안에서
   * armTime 초 예고(구역 예고) 뒤 반경 blastRadius 피해 blastDamage 로 자폭한다(위협도 피해 배율 적용). 예고가 시작되면 드론을 잡아도 터진다
   */
  repairDrone: { hp: 20, speed: 110, radius: 9, range: 220, repairFrac: 0.01, orbit: 60, armReach: 50, armTime: 0.8, blastRadius: 60, blastDamage: 18 },
  /**
   * 강하체 (03 3.6.4·5.3, 챕터 4) [잠정]. 작전 데이터 ChapterDef.gliders 가 있으면 from 초부터 interval 초마다 count 기씩 나온다.
   * 땅에서는 잿빛 사수 사격을 빌려 쓴다(2연사·사거리 300 은 후속). interval 초마다 분대가 jumpRange 안이면 riseTime 동안 날아오르고(피격 불가),
   * 분대 진행 방향 반대쪽 landMin~landMax 에 landTime 동안 착지 원(반경 landRadius, 피해 landDamage)을 예고하며 날아가 내려앉는다.
   * 착지 뒤 stallTime 동안 멈추고 쏘지 않는다
   */
  /**
   * 통제체 (03 3.6.4, 챕터 6) [잠정]. 작전 데이터 ChapterDef.controllers 가 있으면 from 초부터 interval 초마다 count 기씩 나오고,
   * 한 기마다 일반 생성 replaces 기를 건너뛴다(기존 적을 대신한다). 땅에서는 잿빛 사수 사격을 빌린다(피해 5 의 약한 사격은 후속).
   * interval 초마다 range 안 의지가 가장 낮은 대원에게 aimTime 예고 → 의지 판정(세기 strength) 실패 failTime, 성공 resistTime 초 교란.
   * 교란: 조준 0 취급, 기동 × moveMul. 예고 중 최대 HP × cancelDamage 피해나 대상의 연막 진입으로 취소
   */
  /**
   * 강습체 (03 3.6.4, 5.3 7번) [잠정]. 챕터 5·6 의 ChapterDef.troopers 로 나온다(level-design 측정 3.21절). 테스트 모드에서도 부른다.
   * 땅에서는 잿빛 사수 사격을 빌린다(3연발 퍼짐·받는 피해 −10% 는 후속). 활동 대원 clumpMin 명 이상이 반경 clumpRadius 안에 뭉쳐 있고
   * 그 중심이 throwRange 안이면 throwInterval 초마다 투척탄: fuse 초 예고 뒤 반경 blastRadius, 피해 blastDamage(위협도 배율).
   * 반경 roarRadius 안의 다른 적이 죽으면 포효: roarTime 초 동안 이동·사격 × roarMul, 끝난 뒤 roarCooldown 초 동안 다시 하지 않는다
   */
  /**
   * 돌파체 (03 5.3 8번, R7) [잠정]. 챕터 5 의 ChapterDef.breakers 로 나온다(level-design 3.23절). 테스트 모드에서도 부른다.
   * 맞힌 대원에게 표적 고정(lastAttacker), interval 초마다 dashRange 안이면 aimTime 예고 뒤 dashSpeed 로 dashDistance 돌진.
   * 닿은 대원은 dashDamage(위협도 배율) + knockback. 받는 피해 × damageMul
   */
  breaker: { hp: 300, speed: 70, contactDamage: 25, xp: 8, radius: 20, damageMul: 0.8, interval: 4, dashRange: 400, aimTime: 0.7, dashSpeed: 600, dashDistance: 380, dashDamage: 30, knockback: 60, stagger: 0.5 }, // stagger: 다른 돌파체가 예고를 시작한 지 이 초가 안 됐으면 기다린다 — 두 돌진선을 따로 읽고 비킬 수 있게 (level-design 3.23절)
  trooper: { hp: 160, speed: 60, contactDamage: 14, xp: 5, radius: 17, throwInterval: 10, throwRange: 450, clumpMin: 3, clumpRadius: 80, fuse: 1.2, blastRadius: 90, blastDamage: 20, poseTime: 0.3, roarRadius: 250, roarTime: 4, roarMul: 1.15, roarCooldown: 8 },
  controller: { hp: 220, speed: 65, contactDamage: 8, xp: 12, radius: 15, interval: 8, range: 520, aimTime: 1.2, strength: 60, failTime: 4, resistTime: 2, moveMul: 0.7, cancelDamage: 0.15, oneAtATime: true, squadRest: 4 }, // oneAtATime: 분대에 한 번에 한 기만 — 교란된 대원이 있거나, 다른 통제체가 예고 중이거나, 마지막 교란이 풀린 지 squadRest 초가 안 됐으면 기다린다. 최장 연속 감속 16.8 → 4초 (level-design 3.22절) [잠정]
  glider: { hp: 30, speed: 120, contactDamage: 6, xp: 3, radius: 12, interval: 5, jumpRange: 700, riseTime: 1, landTime: 1, landMin: 120, landMax: 200, landRadius: 40, landDamage: 8, stallTime: 1 },
  infestation: {
    enabled: true,
    seekRadius: 450,
    grabTime: 1.5, // 시민 하나를 숙주로 만든 뒤 멈추는 시간 — 뭉친 시민을 0.2초 안에 잇달아 잃지 않게 (level-design 측정) [잠정]
    infectReach: 4,
    host: { hp: 40, speed: 30, contactDamage: 6, radius: 14, hatchTime: 8, warnTime: 2, larvae: 3, larvaKind: 'chaser' as EnemyKind },
  },
  crowdRoles: {
    flank: { angleDeg: 30, straightDistance: 150 }, // 50° 는 첫 작전 초보 봇 승률 −25%p 라 낮췄다 (level-design 측정)
    armor: { threshold: 0.5, damageMul: 0.75, brokenSpeedMul: 1.2 },
    packs: { from: 175, every: 8, sizeMin: 4, sizeMax: 6, maxLeaders: 3, leaderHpMul: 3, leaderRadiusMul: 1.2, auraRadius: 90, auraSpeedMul: 1.1, freezeTime: 1, spacing: 26 },
  },
  /**
   * 지휘 개체 (추락지 승무원 지휘관, 적 설계 03 R4 warden 외형) [잠정]. 보호막이 있고 저격 우선 조준 대상이다.
   * 포획 목표가 아니므로 제압 HP 는 없다.
   */
  commander: { baseKind: 'brute' as EnemyKind, hp: 520, speed: 80, contactDamage: 16, radius: 24, shield: { max: 80, regenDelay: 3, regenRate: 20 } },
  /**
   * 연결체 (03 3.2 `linker`) [잠정]. 둘씩 짝으로 나와, linkDelay 초 뒤 원천(짝의 첫째)이 반경 linkRange 안의
   * 대형 개체(갑주 돌격체·보스·구조물)나 짝에게 연결선을 잇는다. 받는 쪽: 받는 피해 ×damageTakenMul, 이동 ×speedMul, 초당 regen 회복.
   * 원천이 죽으면 일반 받는 쪽은 즉사, 대형은 연결이 끊기고 최대 HP 의 largeBreakFrac 피해. 연결선이 연막을 지나면 끊긴다.
   * HP·접촉은 군중 추적체(chaser) 대비 배율이라 위협도 HP·피해 보정을 그대로 따른다
   */
  linker: { hpMul: 0.8, speed: 80, contactMul: 0.75, radius: 11, xp: 2, linkDelay: 3, linkRange: 200, damageTakenMul: 0.7, speedMul: 1.15, regen: 2, largeBreakFrac: 0.1 },
  /**
   * 챕터 4~7 보스 행동 (03 4.1, 작업 04) [잠정]. HP·접촉은 위협도 보정이 걸린 기본 보스(boss) 대비 배율.
   * 구역 피해(blast·pulse)와 탄 피해는 spawn.threatDamageMul 을 곱한다
   */
  chapterBosses: {
    /** 번식 모체 (챕터 4): 제자리에서 spawnInterval 초마다 번식체(runner) spawnCount 마리를 낳는다 */
    brood_mother: { hpMul: 1.2, contactMul: 1, radius: 34, spawnInterval: 5, spawnCount: 2 },
    /** 중보행 포대 (챕터 5): 느리게 다가오며 volleyInterval 초마다 대원 자리에 포격 예고 → telegraph 초 뒤 폭발 */
    walker: { hpMul: 1.8, contactMul: 1.25, radius: 36, speed: 32, volleyInterval: 4, volleyCount: 3, telegraph: 1.5, blastRadius: 70, blastDamage: 22, scatter: 60 },
    /**
     * 둥지 통제체 (챕터 6): linkInterval 초마다 연결체 linkPairs 쌍을 불러 자신에게 연결한다. 연결이 하나라도 있으면 받는 피해 ×linkedDamageMul.
     * pulseInterval 초마다 자기 둘레 pulseRadius 안에 정신 파동 예고 → pulseTelegraph 초 뒤 피해
     */
    nest_controller: { hpMul: 2.8, contactMul: 1, radius: 36, speed: 30, linkInterval: 12, linkPairs: 2, linkedDamageMul: 0.3, pulseInterval: 7, pulseRadius: 240, pulseTelegraph: 1.2, pulseDamage: 16 },
    /** 주재체 (챕터 7 1부): wardInterval 초마다 wardTime 초 동안 흰빛 막(피해 무효). summonInterval 초마다 정예 추적체 summonCount */
    overseer: { hpMul: 2.2, contactMul: 1, radius: 34, speed: 45, wardInterval: 10, wardCharge: 0.5, wardTime: 3, summonInterval: 8, summonCount: 3 },
    /**
     * 근원체 (챕터 7 2부, 최종): 주재체가 쓰러지고 stageDelay 초 뒤 나온다. ringInterval 초마다 ringShots 발 방사 탄.
     * HP 2/3 아래: 포격(walker 수치) 추가, 1/3 아래: 연결체 호위(nest_controller 수치)와 방사 간격 ×0.7
     */
    origin: { hpMul: 6, contactMul: 1.25, radius: 40, speed: 40, stageDelay: 4, ringInterval: 3, ringCharge: 0.6, ringShots: 12, shotSpeed: 230, shotDamage: 12, shotRadius: 7, shotRange: 700, phases: [0.66, 0.33] as number[] },
  },
  /** 거점 구조물 (챕터 5 파괴 목표, 03 4.1) [잠정]: 움직이지 않고 spawnInterval 초마다 spawnCount 마리를 내보낸다. HP 는 미션 HP 배율을 따른다 */
  structure: { hp: 320, radius: 30, spawnInterval: 10, spawnCount: 3 },
  /**
   * 추락지 회수 작전의 비행체 등급별 승무원 (전략층 04 4.11) [잠정]. 추락으로 승무원이 줄고 생존자는 다친 상태라
   * 생성률·HP 가 등급 기준보다 낮다. 소형 정찰선 < … < 전투함 < 지휘함 순으로 적 수·정예 비율·지휘 개체가 는다.
   * commanders: 지휘 개체 등장 시각(초)
   */
  crashSite: {
    scoutSmall: { rateMul: 0.6, hpMul: 0.85, eliteChance: 0, commanders: [] as number[] },
    scoutLarge: { rateMul: 0.75, hpMul: 0.9, eliteChance: 0.03, commanders: [] as number[] },
    abductor: { rateMul: 0.9, hpMul: 0.9, eliteChance: 0.05, commanders: [120] },
    transport: { rateMul: 1, hpMul: 0.95, eliteChance: 0.06, commanders: [120] },
    hunter: { rateMul: 1, hpMul: 1, eliteChance: 0.08, commanders: [100] },
    warship: { rateMul: 1.15, hpMul: 1, eliteChance: 0.1, commanders: [90, 180] },
    command: { rateMul: 1.3, hpMul: 1.05, eliteChance: 0.14, commanders: [60, 120, 180] },
  } as Record<string, { rateMul: number; hpMul: number; eliteChance: number; commanders: number[] }>,
  grenade: { damage: 45, radius: 90, range: 320, minDistance: 70, speed: 380, minCluster: 5, checkInterval: 0.5, cooldown: 3 },
  /**
   * 소형 장비 명령 사용 (분대 설계 12.4, 결정 36) [잠정 수치]. 수류탄의 피해·반경·사거리·탄속은 grenade 를 쓴다.
   * throwBusy/medkitBusy: 사용하는 동안 사격을 멈추는 시간. medkitRange: 구급 키트 대상 탐색 거리, medkitReach: 손이 닿는 거리,
   * medkitMoveMax: 대상까지 달려가는 최대 시간(넘으면 취소), medkitHealFrac: 서 있는 대원 회복량(최대 HP 비율).
   * alienGrenade: 투척탄(수류탄보다 강함) 피해·반경·밀어내기 배율. smoke: 은폐 연막탄 구름. stimInvuln: 전투 자극제 무적 시간.
   * 쿨타임은 장비 데이터(items.ts effect.cooldown)에 있다. twinCooldownMul: 같은 장비를 두 칸에 들었을 때의 쿨타임 배율 (결정 94).
   * push: 수류탄이 밀어내는 거리(폭심). 피해 반경의 pushRadiusMul 배까지 밀고, 끝에서는 pushFalloff 만큼 약하다.
   *   pushSec 동안 밀려난다. 분대에서 pushSquadRadius 안의 적은 분대 쪽으로는 밀리지 않는다. pushWeight: 무거운 적의 배율.
   * flash: 섬광탄. flashStop 초 멈추고(무거운 적은 flashHeavyMul 배) flashDaze 초 더 느리다. 보스는 느려지기만 한다.
   * smokeSlow·smokeLostSec·smokeLoseRange: 연막에 분대를 놓친 무리의 이동 배율, 놓친 채로 있는 시간, 분대가 다 숨었을 때 놓치는 거리.
   * blast: 폭탄이 분대와 함께 자란다 (19 문서 6절). 무기 단계의 피해 배율을 곱하고, 분대 레벨마다 피해·폭발 반경·섬광 반경·멈추는 시간이 는다(maxLevel 까지).
   *   dazeSec: 폭발에 밀려난 적이 비틀거리며 느려지는 시간. 열린 길이 바로 메워지지 않게 한다.
   * escape: 자동 투척에서 가는 길 앞 escapeAhead 자리에 적이 escapeCount 이상이면 길을 연다.
   * stun: 제압 충격기의 거리와 제압할 수 있는 체력 비율(plus 는 개량 공방 강화). haste: 이동 장비의 배율과 시간.
   */
  items: {
    throwBusy: 0.4,
    medkitBusy: 1.2,
    medkitRange: 360,
    medkitReach: 26,
    medkitMoveMax: 4,
    medkitHealFrac: 0.5,
    alienGrenadeDamageMul: 1.5,
    alienGrenadeRadiusMul: 1.15,
    alienGrenadePushMul: 1.25,
    twinCooldownMul: 0.7,
    push: 150,
    pushRadiusMul: 1.5,
    pushFalloff: 0.5,
    pushSec: 0.3,
    pushSquadRadius: 260,
    pushWeight: { brute: 0.5, elite: 0.6, huge: 0.25, rival: 0.6 },
    flashRadius: 170,
    flashStop: 1.6,
    flashHeavyMul: 0.5,
    flashDaze: 2.4,
    flashSlow: 0.5,
    flashBossSlow: 0.7,
    escapeAhead: 95,
    escapeCount: 6,
    blast: { damagePerLevel: 0.08, radiusPerLevel: 0.028, flashPerLevel: 0.012, stopPerLevel: 0.03, maxLevel: 26, dazeSec: 1.5 },
    smokeRadius: 150,
    smokeDuration: 7,
    smokeSlow: 0.5,
    smokeLostSec: 2.5,
    smokeLoseRange: 260,
    smokeReduction: 0.5,
    stimInvuln: 5,
    stunRange: 140,
    stunHpFrac: 0.25,
    stunHpFracPlus: 0.4,
    stunPlusCooldownMul: 0.5,
    reflexSpeedMul: 1.25,
    hasteSec: 10,
  },
  /**
   * 소형 장비 9종의 효과 (결정 101, src/simulation/gear.ts) [잠정]. 쿨타임은 items.ts effect.cooldown.
   * shieldSec: 개인 보호막이 다시 차는 시간. brace: 근접 피해 감소(cut, 수치 규칙)와 칸이 닳을 근접 공격을 every 번에 한 번 막기(칸 규칙), 막을 때 밀어내기 배율.
   * rebreather: 숨 고르기 시간 배율과 더 채우는 칸, 수치 규칙에서는 hpCalmSec 마다 hp 를 최대 체력의 hpUpTo 까지.
   * drone: 수리 간격, 거리, 수치 규칙의 회복량. mind: 정신 교란 시간 배율과 정신 파동 피해 배율(칸 규칙은 2칸 → 1칸).
   * scan: 위장 감지기. mist: 번식 억제제 구름. plate: 전개 장갑판(range 놓는 거리, ahead 자동으로 놓는 거리, slip 막힌 무리가 옆으로 흐르는 정도)
   */
  gear: {
    shieldSec: 45,
    brace: { toxin_liner: { cut: 0.2, every: 3, pushMul: 1 }, impact_plate: { cut: 0.2, every: 3, pushMul: 1.6 } },
    rebreather: { calmMul: 0.6, extraCells: 1, hpCalmSec: 6, hp: 20, hpUpTo: 0.67 },
    drone: { interval: 18, radius: 220, hp: 25, beamSec: 0.8 },
    mind: { timeMul: 0.3, pulseMul: 0.5 },
    scan: { radius: 380, sec: 6, damageMul: 1.2 },
    mist: { radius: 150, sec: 8, slow: 0.55, bossSlow: 0.8 },
    plate: { length: 140, width: 14, sec: 12, range: 170, ahead: 80, slip: 0.4 },
    /** 정신 방호구가 둘레 대원까지 지키는 거리 */
    mindAura: 220,
    /** 추진 보조 장치: 분대가 가는 쪽으로 sec 초 동안 speed 로 튀어 나가며 radius 안의 무리를 옆으로 push 만큼 민다. 나가는 동안과 그 뒤 graceSec 은 무적이다 */
    thrust: { sec: 0.35, speed: 680, radius: 95, push: 130, graceSec: 0.3 },
    /**
     * 들고 서는 방패 (shield.ts, 19 문서 6절). hp 내구, liftSec 깨진 뒤 다시 드는 시간, width 가리는 폭, pushMul 밀어내기 배율.
     * front 분대 중심에서 서는 거리, ahead 몸에서 방패까지, thick 판정 두께, turn 도는 빠르기(rad/s), spread 둘 이상일 때 벌리는 각, look 위협을 살피는 거리, weigh 무게.
     * cost 막을 때 닳는 내구, guardSec 막은 뒤 다시 맞지 않는 시간, frontCos 앞으로 치는 각, regen 쉬면 차는 내구, fireMul 든 동안의 발사 간격.
     * shove 저절로 밀기(count 마리 이상 붙으면 every 초마다), slam 버튼으로 크게 밀기
     */
    shield: {
      kinds: { riot_shield: { hp: 10, liftSec: 12, width: 76, pushMul: 1 }, carapace_shield: { hp: 16, liftSec: 9, width: 88, pushMul: 1.3 } },
      front: 54,
      ahead: 17,
      thick: 7,
      turn: 6,
      spread: 1.3,
      look: 340,
      weigh: { boss: 6, ranged: 3, shot: 2 },
      cost: { shot: 1, melee: 1, heavy: 5 },
      guardSec: 0.6,
      frontCos: 0.2,
      regen: { calmSec: 3, perSec: 1.5 },
      fireMul: 1.5,
      shove: { every: 2.5, count: 4, reach: 62, cos: 0.2, push: 70 },
      slam: { reach: 170, cos: 0.25, push: 190, stunSec: 0.7 },
    },
  },
  /**
   * 능력 효과 (ID 는 메타 쪽 classes.ts). 여기 없는 능력 ID 는 효과 없이 무시한다(후속 구현).
   * 후속: 연막·재기·표적 지정·제압 사격 등 새 행동이 필요한 능력.
   */
  /**
   * 발동형 능력 효과 수치 [잠정] (대원 육성 설계 07 4·10절). 쿨다운·작전당 횟수·지속 시간은 classes.ts ABILITIES 의
   * trigger 에서 읽고, 여기에는 효과 크기와 조건 기준만 둔다.
   */
  abilityFx: {
    /** 조건 판정 기준 (07 10절) */
    enemiesNearRadius: 150,
    enemiesNearCount: 3,
    enemyCloseRadius: 120,
    woundedAllyRadius: 220,
    massEnemiesCount: 80, // 일제 포격 (18 문서 1.1): 25이던 때는 첫 무리에 써 버렸다
    rangedThreatCount: 3,
    /** 조건 판정 주기 (틱). 대원 index 로 엇갈려 판정 비용을 나눈다 */
    checkEveryTicks: 6,
    /** 돌입: 연사 속도 +40%, 이동 +15%. 대형 자리에서 dist 까지 뛰쳐나가 적의 gap 앞에서 멈추고, 끝나면 returnSec 에 걸쳐 돌아온다 (18 문서 1.1) [잠정] */
    closeQuarters: { fireRateBonus: 0.4, speedBonus: 0.15, dist: 70, gap: 8, returnSec: 0.4 },
    /** 전력 질주 (07 개정 2) [잠정]: 돌입 쿨다운과 뛰쳐나가는 거리 덮어쓰기, 돌입 중 이동 가산 */
    dash: { closeQuartersCooldown: 8, speedBonus: 0.15, dist: 100 },
    /** 선봉: 처치마다 stackSec 동안 피해 +perStack (최대 maxStacks), 가득이면 이동 +fullSpeedBonus */
    spearhead: { perStack: 0.04, maxStacks: 10, stackSec: 3, fullSpeedBonus: 0.1 },
    /** 일제 포격: durationSec 동안 rockets 발. 적이 massEnemiesCount 에 못 미쳐도 분대 체력이 hpBelow 이하면 적 lowCount 부터 쓴다 [잠정] */
    barrage: { rockets: 6, hpBelow: 0.5, lowCount: 25 },
    /**
     * 제압 사격: 기관총에 맞은 적 sec 동안 이동 ×slowMul. 기관총 기본 제압(×0.8, 12.8)과 겹치지 않고 강한 쪽이라,
     * 예전 ×0.75·1초는 기본과 거의 같았다 (2026-12-23 level-design: 예비 로켓보다 13.7%p 낮음) → ×0.55·1.5초 [잠정]
     */
    pinning: { sec: 1.5, slowMul: 0.55 },
    /** 부식 탄두: 로켓에 맞은 적 sec 동안 받는 피해 ×damageMul */
    corrode: { sec: 5, damageMul: 1.2 },
    /** 충격 탄두: 로켓 폭발이 반경 안 적을 밀어내는 거리 */
    shockwave: { push: 120 },
    /** 화력 폭풍: 로켓 쿨다운 ×cooldownMul, 폭발 자리 sec 동안 초당 dps (tickSec 마다 나눠 준다) */
    firestorm: { cooldownMul: 0.75, sec: 3, dps: 15, tickSec: 0.5 },
    /** 정밀 사수 강화 사격 피해 배율 (퍼짐 0). 값진 표적이 없으면 waitSec 기다렸다가 아무 표적에나 쓴다 (18 문서 1.1) [잠정] */
    marksman: { damageMul: 2.5, waitSec: 3 },
    /** 표적 지정: 분대에게 받는 피해 ×damageMul */
    mark: { damageMul: 1.25 },
    /** 마무리 사격: HP 비율 hpBelow 이하 적에게 ×damageMul */
    finisher: { hpBelow: 0.4, damageMul: 1.6 },
    /** 연쇄 저격 최대 연쇄. 3 이면 무리 속에서 한 발이 늘 네 발이 되어 7계급 저격병 화력이 약 2.9배였다 → 1 (2026-12-24, 07 수치 조정 5) [잠정] */
    chain: { max: 1 },
    /** 연막: 분대 자리 반경 radius, 연막 안 원거리 피해 감소, 분대 HP 비율 hpBelow 이하 */
    smoke: { radius: 150, reduction: 0.4, hpBelow: 0.5 },
    /** 재기: 최대 HP 의 hpFrac 로 일으킨다 */
    rally: { hpFrac: 0.3, invuln: 1 },
    /** 전투 처치: 회복 뒤 sec 동안 분대 이동 +speedBonus, 연사 +fireRateBonus. 체력 칸 규칙(이중 방호)에서는 보호막을 건 뒤 */
    combatCare: { sec: 3, speedBonus: 0.15, fireRateBonus: 0.1 },
    /** 전투 자극제 (결정 45, 12.10): 발동한 의무병 반경 radius 안 대원 연사 +fireRateBonus, 장전 ×reloadMul (지속·쿨다운은 classes trigger) [잠정] */
    combatStim: { radius: 200, fireRateBonus: 0.25, reloadMul: 0.7 },
    /** 표적 공유 (12.10): 의무병이 맞힌 적이 sec 동안 분대에게 받는 피해 ×damageMul [잠정] */
    targetShare: { sec: 3, damageMul: 1.15 },
    /**
     * 사기 진작 (12.10): 대원이 쓰러지면 나머지 대원 sec 동안 피해 ×damageMul, 받는 피해 ×damageTakenMul.
     * 체력 칸 규칙에서는 1칸만 남아도 나가고, 그렇게 나간 뒤 lastCellRest 초 쉰다 (18 문서 1.1: 쓰러져야만 나가던 때는 거의 나가지 않았다) [잠정]
     */
    morale: { sec: 6, damageMul: 1.2, damageTakenMul: 0.85, lastCellRest: 20 },
    /** 결정 54 돌격: 돌파 사격 밀어내기(반경 150 안 명중), 재빠른 몸놀림 피격 뒤 이동, 투지 근접 처치 회복, 치고 빠지기, 반격 충격, 광란 돌격 [잠정] */
    breachPush: { push: 14 },
    // 재빠른 몸놀림: 피격 뒤 sec 동안 이동 +speedBonus, 받는 피해 −damageCut.
    // 반경 closeRadius 안에 적이 있는 동안 자신과 반경 closeRadius 안 동료가 받는 피해 −closeCut
    // (돌파 사격 밀어내기가 분대 전체를 지키는 것과 맞서게 2026-12-24 동료까지 넓힘)
    // (damageCut 2026-12-23, closeCut 2026-12-24 추가: level-design 측정에서 소탕 승률이 돌파 사격보다 21%p 낮음) [잠정]
    // allyRadius: 근접 감소를 받는 동료 거리 (0 이면 자신만 — 측정 비교용 끄기)
    quickRecover: { sec: 1.5, speedBonus: 0.25, damageCut: 0.3, closeRadius: 150, closeCut: 0.15, allyRadius: 150 },
    grit: { heal: 2, radius: 150 },
    hitAndRun: { sec: 1, speedBonus: 0.25, fireRateBonus: 0.25 },
    // 반격 충격 피해는 × 무기 단계. 모두가 하는 밀기(hpCells.push, 반경 130)보다 넓어야 티가 난다 (18 문서 1.1)
    counter: { radius: 150, push: 110, damage: 20 },
    frenzy: { perKillSec: 0.5, maxExtraSec: 3 },
    /** 결정 54 중화기: 가속 사격(rampSec 동안 쉬지 않고 쏘면 연사 +maxBonus, graceSec 넘게 쉬면 처음부터), 탄막(원거리 적 조준 막기) [잠정] */
    spinUp: { rampSec: 2, maxBonus: 0.3, graceSec: 0.5 },
    // 탄막 (18 문서 1.1): 맞은 원거리 적은 sec 동안 조준하지 못한다. 발동하면 표적을 가운데 두고 좌우 arc(rad)씩 훑으며 연사 ×fireRateMul.
    // 가운데 방향은 초당 turnPerSec(rad)까지만 표적을 따라가, 표적이 자주 바뀌는 무리 속에서도 부채꼴이 흔들리지 않는다 [잠정]
    suppress: { sec: 1.5, fireRateMul: 2, arc: 0.45, turnPerSec: 1.5 },
    /** 결정 54 저격: 경직탄(맞고 살아남은 적 sec 정지, 탄이 처음 맞은 자리 둘레 radius 의 적은 aroundSec), 엄호 경계 반경은 enemyCloseRadius [잠정] */
    stagger: { sec: 1, radius: 70, aroundSec: 0.8 },
    /** 보호 장막: 분대 HP 비율 hpBelow 이하 */
    shelter: { hpBelow: 0.35 },
    /**
     * 생명선: 분대 출혈 시간 ×bleedMul. 회복할 때 반경 안 쓰러진 대원도 downedHeal 만큼 HP 가 차고,
     * 최대 HP 의 reviveFrac 에 이르면 일어난다 [잠정 해석: 07 4.4 "쓰러진 대원도 HP 10 회복"]
     */
    lifeline: { bleedMul: 1.5, downedHeal: 10, reviveFrac: 0.3 },
  },
  /**
   * 시뮬레이션이 적용하는 개량 공방 효과 [잠정] (src/content/foundry.ts appliedBy 'sim', 05 5.2).
   * 켜진 과제는 launch.campaignMods.foundry 로 온다. 조준경 개량은 foundry.ts effect.scopeAimBonus 를 읽는다.
   * 제압 충격기 강화(foundry:stun-plus)는 items 의 stunHpFracPlus·stunPlusCooldownMul 을 쓴다 (items.ts).
   */
  foundrySim: {
    rocketRadiusMul: 1.2, // foundry:rocket-plus
    rangedDamageReduction: 0.15, // foundry:acid-coating
    mgHeatRiseMul: 0.5, // foundry:heavy-barrel (가열 속도 절반)
    medkitReviveFrac: 0.3, // foundry:medkit-plus (구급 키트가 안정화와 함께 HP 30%로 일으킨다)
  },
  abilities: {
    assault_breach_fire: { closeDamageMul: 1.2 }, // 반경 150 안 적에게만 +20% (07 개정)
    assault_quick_recover: { invulnMul: 2 },
    assault_dash: {}, // 07 개정 2: 개인 기동력 대신 돌입 쿨다운 12 → 8초, 돌입 중 이동 +15% 추가 (abilityFx.dash)
    // 산탄 갈래는 산탄총만 (classes.ts gunFit). 굵은 알은 앞의 몇을 깊이, 많은 알은 둘러싼 적을 넓게 (18 문서 1.1:
    // 둘 다 +2알이던 때는 측정값이 같았다) [잠정]
    assault_buckshot: { damageMul: 1.2, pierce: 1, coneMul: 0.75 },
    assault_wide_spread: { pellets: 4, coneMul: 1.6 },
    heavy_wide_blast: { rocketRadiusMul: 1.35 },
    heavy_extra_rocket: { rockets: 1 },
    heavy_ammo_belt: { magazineMul: 1.2, reloadMul: 0.65 }, // 기관총 탄창 +20%, 장전 −35% (07 개정)
    // 결정 54: 단순 수치 능력(강인함·보강 판·광폭 사격 연사·긴 연사·빠른 손·방벽 자세·신속 장전)은 행동형 능력으로 바꿨다 (abilityFx).
    support_ammo_share: { ammoShare: 1 },
    heavy_braced: { spreadMul: 0.6 }, // 기관총 퍼짐 ×0.6, 걸으면서도 거치 (weapons.ts isBraced)
    sniper_pierce: { pierce: 1 },
    sniper_far_sight: { rangeMul: 1.2 },
    sniper_steady_hand: { aim: 10 }, // 이동 중 퍼짐 증가 없음 (weapons.ts aimSpread)
    sniper_priority: { eliteDamageMul: 1.5 },
    // 두 발 × 한 발 피해 ×0.6 = 발사당 ×1.2 (2026-12-23 level-design 측정: 피해 그대로 두 발이면 승률 +26%p로 저격 쏠림) [잠정]
    sniper_twin_shot: { shots: 1, damageMul: 0.6 },
    support_field_care: { healMul: 1.5 },
    support_quick_care: { healIntervalMul: 0.75 },
  } as Record<string, Partial<SoldierMods>>,
  /** 감응병 (09 6절, src/content/psi.ts) [잠정] */
  psi: PSI_BALANCE,
  /** 체력 칸 규칙 (설계 17, src/content/healthCells.ts). RunLaunch.hpCells 가 켜진 런만 쓴다 [잠정] */
  hpCells: HP_CELLS_BALANCE,
  boss: {
    hp: 700, // 신병 4명 기준. 900 → 700: 위협도 가산을 크게 거는 대신 기본값을 낮췄다 (08 4절) [잠정]
    speed: 65,
    contactDamage: 20,
    radius: 40, // [보충]
    dashInterval: 4, // 돌진 시도 간격
    telegraphTime: 0.8, // 사전 예고
    dashSpeed: 620, // [보충]
    dashDistance: 420, // [보충]
  },
  xp: {
    // 다음 레벨 필요 XP = base + perLevel × (현재 레벨 - 1)
    base: 6,
    perLevel: 3,
  },
  levelUp: {
    choices: 3,
    fallbackHeal: 10, // 모든 강화가 최대 레벨일 때 회복량
    inputGuard: 0.15, // [보충] 레벨업 창 진입 직후 입력 무시 시간(초)
  },
  spawn: {
    maxActive: 250, // 일반 적 동시 활성 상한 (보스 별도)
    /** 많은 적 배율 (결정 82): 출격 때 missionScale.horde 에서 정한다. count 1 이면 꺼짐 */
    horde: { count: 1, hp: 1, damage: 1, open: 1, burst: 0, pass: 0 },
    /** 일반 생성 적이 정예 변형으로 나올 확률 (미션·위협도가 정한다. 0 이면 난수를 굴리지 않는다) */
    eliteChance: 0,
    /** 포획 목표(지휘 개체) HP·보호막 배율 (미션 HP 배율과 같게 resolveMissionBalance 가 정한다) */
    objectiveHpMul: 1,
    /** 위협도 피해 배율 (launch 가 정한다). 챕터 4~7 보스의 구역 피해·탄 피해에 곱한다 */
    threatDamageMul: 1,
    /** 지휘 개체 등장 시각(초) (추락지 작전이 정한다) */
    commanderTimes: [] as number[],
    /** 분대 이동 방향 앞쪽에서 생성할 확률 (위협도가 정한다. 0 이면 난수를 더 굴리지 않는다) */
    forwardBias: 0,
    forwardCone: 1,
    // 챕터 1·소탕 작전 (08 3절): 도입 → 물결 → 숨 고르기를 되풀이하며 오르고, 새 적은 혼자 먼저 나온다 [잠정]
    schedule: [
      { from: 0, to: 30, rate: 0.8, weights: { chaser: 1 } },
      { from: 30, to: 60, rate: 1.3, weights: { chaser: 1 } },
      { from: 60, to: 72, rate: 1, arc: 1.2, weights: { runner: 1 } }, // 새 적: 추진 척후체만 한쪽에서
      { from: 72, to: 88, rate: 2.2, arc: 1.6, weights: { chaser: 3, runner: 1.5 } },
      { from: 88, to: 108, rate: 0.7, weights: { chaser: 1 } }, // 숨 고르기
      { from: 108, to: 120, rate: 0.4, arc: 0.8, weights: { brute: 1 } }, // 새 적: 갑주 돌격체만
      { from: 120, to: 150, rate: 2, weights: { chaser: 3, runner: 1, brute: 0.4 } },
      { from: 150, to: 175, rate: 3.2, arc: 2, weights: { chaser: 3, runner: 2, brute: 0.4 } }, // 첫 절정
      { from: 175, to: 195, rate: 0.8, weights: { chaser: 1 } }, // 숨 고르기
      { from: 195, to: 240, rate: 2.3, weights: { chaser: 3, runner: 2, brute: 0.8 } },
      { from: 240, to: 260, rate: 3.5, arc: 2.4, weights: { chaser: 3, runner: 2, brute: 1 } }, // 두 번째 절정
      { from: 260, to: 300, rate: 0.5, weights: { chaser: 3, runner: 1 } }, // 보스 전 숨 고르기: 절정에서 남은 적을 치울 시간 (일지 3.18)
      { from: 300, to: 360, rate: 0.8, weights: { chaser: 3, runner: 2, brute: 0.6 } }, // 보스전
    ] as SpawnSegment[],
  },
  weapons: {
    projectile: {
      maxLevel: 3,
      cooldown: 0.85,
      damage: [15, 24, 35],
      range: 400,
      speed: 640, // [보충]
      radius: 5, // [보충]
    },
    orbit: {
      maxLevel: 3,
      orbitRadius: 65,
      damage: [8, 13, 20],
      rehitInterval: 0.5, // 적별 최소 재피격 간격
      blades: [2, 2, 3], // [보충]
      angularSpeed: 3.2, // [보충] rad/s
      bladeRadius: 12, // [보충]
    },
    pulse: {
      maxLevel: 3,
      cooldown: 3,
      radius: [80, 105, 130],
      damage: [15, 25, 40],
    },
  },
  passives: {
    speed: { maxLevel: 3, perLevel: 0.08 }, // 기본 이동 속도 대비 비율
    maxHp: { maxLevel: 3, perLevel: 15 }, // 최대 HP 및 현재 HP 증가량
    might: { maxLevel: 3, perLevel: 0.1 }, // 기본 피해 대비 비율
  },
};

export type Balance = typeof BALANCE;

/** 현재 레벨에서 다음 레벨까지 필요한 XP */
export function xpToNext(level: number, b: Balance = BALANCE): number {
  return b.xp.base + b.xp.perLevel * (level - 1);
}
