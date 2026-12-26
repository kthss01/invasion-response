// 기갑병(기계화 병사) 규칙 데이터 (강화 병사 계획 docs/design/09-enhanced-soldiers.md 4절).
// 역할: 앞에서 무리를 받아 내는 중장갑. 기관총병(멀리서 넓게 묶는 제압 사격)과 겹치지 않게 사거리가 짧고, 감속·거치가 없다.
// 이름과 수치는 모두 [잠정]이며 원작 명칭을 쓰지 않는다. 규칙은 src/simulation/mech.ts 가 읽는다.
import type { CombatClassId, AbilityDef } from './classes';
import type { MechBuild, RankIndex, ResourceBag, UnlockId, WeaponTier } from '../squad/contract';

/** 슈트 단계 */
export type MechSuitTier = MechBuild['suit'];

/** 수송기에서 차지하는 자리 [잠정]. 계획의 추천안이고 사용자가 따로 정하지 않았다. 바꾸려면 이 값만 고친다 */
export const MECH_SEATS = 1;

/** 기갑병 전용 총기 ID. guns.ts 목록(병과별 선택지)에는 없다 */
export const MECH_GUN = 'rotaryCannon';

export const MECH_SUIT_NAMES: Readonly<Record<MechSuitTier, string>> = { 1: '1단계 슈트', 2: '2단계 슈트', 3: '3단계 슈트' }; // [잠정]
export const MECH_GUN_NAME = '회전식 기관포'; // [잠정]
/** 화면에 보이는 이름. 병과(classId)는 원래 병과 그대로라서 표시만 바꾼다 */
export const MECH_NAME = '기갑병'; // [잠정]
export const MECH_SHORT = '기갑';

export interface MechAbilityDef extends Omit<AbilityDef, 'classId' | 'rank' | 'line' | 'gunFit'> {
  /** 슈트를 입으면 누구나 갖는 능력 (18 문서 5절) */
  innate?: true;
  /** 이 능력을 고르는 슈트 단계 (타고난 능력과 흔적 능력은 없음) */
  suit?: MechSuitTier;
  /** 흔적 능력이면 원래 병과 */
  trace?: CombatClassId;
}

/** 타고난 능력, 슈트 능력(단계마다 2개 중 1개), 원래 병과의 흔적. 모두 자동 발동. 타고난 능력과 흔적의 아이콘은 기존 것을 빌린다 */
export const MECH_ABILITIES: readonly MechAbilityDef[] = [
  { id: 'mech_guard', innate: true, name: '막아서기', description: '적이 조금 더 멀어도 기갑병을 먼저 노린다. 맞을 때마다 힘을 모아, 다 차면 적이 몰린 쪽을 내리쳐 밀어내고 잠깐 멈춘다', trigger: { kind: 'cooldown', cooldownSec: 4, condition: 'onHit' }, icon: 'counter' },
  { id: 'mech_charge_punch', suit: 1, name: '돌진 주먹', description: '적이 가까이 모이면 무리를 뚫고 달려가 내리친다. 지나는 길의 적을 헤치고, 끝에서 주변 적에게 큰 피해를 주며 멀리 밀어낸다', trigger: { kind: 'cooldown', cooldownSec: 7, condition: 'enemiesNear' }, icon: 'mech-charge-punch' },
  { id: 'mech_flamer', suit: 1, name: '화염 방사', description: '2.6초 동안 무리 쪽으로 멀리까지 불을 뿜는다. 불길이 지나간 세 자리가 잠시 더 타올라 지나는 적을 태운다', trigger: { kind: 'cooldown', cooldownSec: 8, condition: 'enemiesNear', durationSec: 2.6 }, icon: 'mech-flamer' },
  { id: 'mech_grenade', suit: 2, name: '유탄', description: '중간 거리에 모인 적에게 유탄 3발을 잇달아 쏜다. 떨어지는 자리가 옆으로 조금씩 벌어진다', trigger: { kind: 'cooldown', cooldownSec: 8, condition: 'cluster' }, icon: 'mech-grenade' },
  { id: 'mech_repair_mist', suit: 2, name: '수리 안개', description: '주변에 다친 대원이 있으면 안개를 뿜어 바로 회복한다. 기갑병은 두 배로 회복한다. 안개는 5초 동안 남아 쓰러진 기갑병도 일으킨다', trigger: { kind: 'cooldown', cooldownSec: 20, condition: 'woundedAllyNear', durationSec: 5 }, icon: 'mech-repair-mist' },
  { id: 'mech_mines', suit: 3, name: '기뢰 살포', description: '적이 오는 쪽에 기뢰 5개를 벽처럼 뿌린다. 밟으면 터지며 파편이 바깥쪽으로 튄다', trigger: { kind: 'cooldown', cooldownSec: 14, condition: 'targetInRange' }, icon: 'mech-mines' },
  { id: 'mech_shock', suit: 3, name: '전기 충격파', description: '둘러싸이면 전기가 적과 적 사이로 튀어 피해를 주고 1.8초 동안 멈춘다. 보스는 멈추지 않는다', trigger: { kind: 'cooldown', cooldownSec: 11, condition: 'enemiesNear' }, icon: 'mech-shock' },
  { id: 'mech_trace_assault', trace: 'assault', name: '몸싸움', description: '돌격병의 흔적: 닿은 적에게 받는 피해가 줄어든다', trigger: { kind: 'passive', condition: 'always' }, icon: 'dodge' },
  { id: 'mech_trace_infantry', trace: 'infantry', name: '이동 사격', description: '보병의 흔적: 걸으면서 쏘면 기관포가 덜 퍼진다', trigger: { kind: 'passive' }, icon: 'focus-fire' },
  { id: 'mech_trace_rocketeer', trace: 'rocketeer', name: '폭발 내성', description: '로켓병의 흔적: 원거리 공격에 받는 피해가 줄어든다', trigger: { kind: 'passive', condition: 'always' }, icon: 'shock' },
  { id: 'mech_trace_heavy', trace: 'heavy', name: '등 뒤 지키기', description: '기관총병의 흔적: 기갑병 뒤쪽 대원이 받는 피해가 줄어든다', trigger: { kind: 'passive', condition: 'always' }, icon: 'guard' },
  { id: 'mech_trace_sniper', trace: 'sniper', name: '고정 조준', description: '저격병의 흔적: 멈춰서 쏘면 기관포가 덜 퍼진다', trigger: { kind: 'passive' }, icon: 'steady' },
  { id: 'mech_trace_support', trace: 'support', name: '보호 구역', description: '의무병의 흔적: 기갑병 주변 대원이 받는 피해가 줄어든다', trigger: { kind: 'passive', condition: 'always' }, icon: 'shelter' },
  { id: 'mech_trace_engineer', trace: 'engineer', name: '자가 정비', description: '기술병의 흔적: 쓰러졌을 때 더 빨리 수리된다', trigger: { kind: 'passive', condition: 'always' }, icon: 'turret' },
];

/** 그 단계에서 고를 수 있는 능력 2개 */
export function mechOptions(suit: MechSuitTier): MechAbilityDef[] {
  return MECH_ABILITIES.filter((a) => a.suit === suit);
}

export function mechTrace(classId: string): MechAbilityDef | undefined {
  return MECH_ABILITIES.find((a) => a.trace === classId);
}

/** 슈트 구성 → 능력 ID: 타고난 것 + 단계마다 고른 것(고르지 않았거나 모르는 값이면 첫째) + 원래 병과의 흔적 */
export function mechAbilityIds(build: MechBuild, classId: string): string[] {
  const out = MECH_ABILITIES.filter((a) => a.innate).map((a) => a.id);
  for (let t = 1; t <= build.suit; t++) {
    const opts = mechOptions(t as MechSuitTier);
    out.push((opts.find((o) => build.picks.includes(o.id)) ?? opts[0]).id);
  }
  const trace = mechTrace(classId);
  if (trace) out.push(trace.id);
  return out;
}

/** 공용 능력 조회(classes.ts findAbility)에 맞춘 형태. HUD·통계가 병과 능력과 같은 길로 읽는다 */
const AS_ABILITY = new Map<string, AbilityDef>(MECH_ABILITIES.map((a) => [a.id, { id: a.id, name: a.name, description: a.description, trigger: a.trigger, icon: a.icon, classId: a.trace ?? 'heavy', rank: a.suit ?? 1 }]));
export function findMechAbility(id: string): AbilityDef | undefined {
  return AS_ABILITY.get(id);
}

// ─── 기지: 개조와 제작 (메타 규칙은 src/meta/mech.ts) [잠정] ───

/** 개조 조건 계급과 기간. 기갑 연구실에서 한다 */
export const MECH_CONVERT = { minRank: 1 as RankIndex, days: 3 } as const;

/** 슈트 단계별 재료와 열려 있어야 하는 해금. 1단계는 개조할 때 함께 만든다 */
export const MECH_SUIT_COST: Readonly<Record<MechSuitTier, { cost: ResourceBag; unlock?: UnlockId }>> = {
  1: { cost: { gel: 15, alloy: 30, core: 1 } },
  2: { cost: { gel: 15, alloy: 35, core: 1 }, unlock: 'craft:armor_alloy' },
  3: { cost: { gel: 20, alloy: 50, core: 2 }, unlock: 'craft:armor_top' },
};

/** 잃은 슈트를 같은 단계로 다시 만들 때의 재료 비율 (올림) */
export const MECH_REBUILD_RATE = 0.5;

/** 기관포를 그 단계로 올리는 재료. 해금은 병과 무기(guns.ts TIER_UNLOCK)와 같다. balance.ts 가 이 파일을 읽어 guns.ts 를 가져오면 순환하므로 직접 적는다 */
export const MECH_CANNON_COST: Readonly<Record<Exclude<WeaponTier, 'conventional'>, { cost: ResourceBag; unlock?: UnlockId }>> = {
  laser: { cost: { sample: 25, alloy: 20 }, unlock: 'craft:weapon_laser' },
  pulse: { cost: { sample: 35, alloy: 30, core: 1 }, unlock: 'craft:weapon_pulse' },
};

interface SuitStats {
  /** 대원 체력에 더하는 슈트 체력 */
  hp: number;
  /** 받는 피해 감소 (0~1) */
  armor: number;
  /** 대원 기동력에 더하는 값 (음수 = 느림). 분대는 가장 느린 대원에게 맞춘다 */
  mobility: number;
  radius: number;
}

/** 전투 수치 [잠정]. balance.mech 로 읽는다 (측정 도구의 --patch 로 바꿔 볼 수 있다) */
export const MECH_BALANCE = {
  suits: {
    // 방어구를 입지 못하는 몫까지 넣은 값. 이보다 약하면 한 번 쓰러진 뒤 분대가 묶여 연쇄로 무너졌다 (2026-12-24 측정, 작업 일지)
    1: { hp: 200, armor: 0.3, mobility: -15, radius: 18 },
    2: { hp: 270, armor: 0.35, mobility: -12, radius: 19 },
    3: { hp: 350, armor: 0.4, mobility: -10, radius: 20 },
  } as Record<MechSuitTier, SuitStats>,
  /**
   * 분대 앞(적이 몰린 쪽)에 서는 자리. distance = 혼자일 때 앞거리, manyDistance = 여럿일 때 앞거리, side = 옆으로 벌리는 거리(이웃과의 간격은 두 배), senseRadius = 앞을 재는 반경.
   * 그림이 폭 약 60, 머리에서 발밑 막대까지 약 90이라 간격이 그보다 좁으면 겹쳐 보인다. 벌리기만 하면 분대에서 멀어져 피해가 20% 늘어, 여럿일 때는 앞거리를 줄여 중심까지의 거리를 지킨다 (2026-12-24 측정, 작업 일지)
   */
  front: { distance: 62, manyDistance: 42, side: 46, senseRadius: 360 },
  /** 적이 가장 가까운 대원보다 이만큼 멀어도 기갑병을 먼저 노린다 */
  taunt: 110,
  /**
   * 막아서기: 막거나 칸이 닳을 때마다 1씩 모아 charge 가 차면 적이 몰린 쪽 부채꼴(반각 halfAngle)을 내리친다.
   * 맞는 순간에는 공통 밀어내기가 먼저 둘레를 비우므로, 부채꼴 안에 다시 triggerCount 만큼 모일 때까지 힘을 쥐고 있는다. 간격은 능력의 쿨다운.
   * charge 가 2(처음 계획)면 후반 작전에서 6~8초마다 내리쳐 4로 올렸다: 둘러싸이는 작전에서 12~14초에 한 번 (2026-12-25 측정)
   */
  guard: { charge: 4, triggerCount: 3, radius: 150, halfAngle: Math.PI / 2, push: 120, stunSec: 0.8 },
  /** 돌진 주먹: distance 만큼 달리며 폭 width 의 길에 있던 적을 옆으로 헤치고(pathDamage·pathPush), 끝에서 반경 radius 를 내리친다(damage·push) */
  punch: { triggerRadius: 150, triggerCount: 4, distance: 170, speed: 700, width: 36, pathDamage: 30, pathPush: 60, radius: 115, damage: 48, push: 110 },
  /**
   * 화염 방사: 부채꼴 반각(rad), 초당 피해. scorch = 불길이 지나간 자리에 남는 불(squadFx.fires). at = 남기는 차례대로 기갑병에서 떨어진 거리.
   * 뱀서 전환의 무리(체력 10~25)는 무엇에 닿아도 한두 번에 죽어 처치 수를 넓이가 정한다. 거리가 는 만큼 피해와 폭을 줄였다: 불 속에서 1초쯤 버틴다
   */
  flamer: { triggerRadius: 130, triggerCount: 4, range: 210, halfAngle: 0.5, dps: 10, tickSec: 0.25, scorch: { at: [80, 130, 180], radius: 45, dps: 14, sec: 3.5 } },
  /** 유탄: 로켓(반경 85, 피해 40, 사거리 460)보다 작고 가깝다. gapSec 간격으로 shots 발을 쏘고, 겨눈 자리에서 옆으로 spread 씩 벌려 떨어뜨린다 */
  grenade: { range: 300, minDistance: 70, radius: 62, damage: 20, speed: 420, minCluster: 4, shots: 3, gapSec: 0.18, spread: 45 },
  /** 수리 안개: 닿은 다친 대원을 한 번에 cells 칸(기갑병은 suitCells 칸) 회복한다. 칸 규칙이 꺼진 런은 그만큼의 HP. reviveSec = 쓰러진 기갑병이 일어나는 데 걸리는 초 */
  mist: { radius: 120, cells: 1, suitCells: 2, reviveSec: 3 },
  /** 기뢰: distance 앞에 spreadAngle 간격의 부채꼴 벽으로 뿌린다. 밟히면 반경 radius 와 바깥쪽 부채꼴(길이 length, 반각 halfAngle)에 피해 */
  mines: { count: 5, max: 10, senseRadius: 320, senseCount: 4, distance: 110, spreadAngle: 0.42, armSec: 0.5, lifeSec: 20, triggerRadius: 26, radius: 40, length: 130, halfAngle: 0.32, damage: 40 },
  /** 전기 충격파: 무리도 대개 살아남아 멈춘 모습이 보이도록 피해가 작다. arcs = 그림에 쓸 전기 줄기: 줄기 수, 줄기마다 건너뛰는 적의 수, 한 번에 건너뛰는 거리 */
  shock: { triggerRadius: 110, triggerCount: 5, radius: 135, damage: 8, stunSec: 1.8, arcs: { count: 4, hops: 5, jump: 90 } },
  /** 흔적 능력 */
  trace: {
    assaultMeleeCut: 0.2,
    infantryMoveSpreadMul: 0.65,
    rocketeerRangedCut: 0.2,
    engineerRepairMul: 1.7,
    heavyBackCut: 0.2,
    heavyBackRadius: 150,
    sniperSpreadMul: 0.55,
    supportCut: 0.12,
    supportRadius: 120,
  },
  /**
   * 쓰러진 기갑병: 업을 수 없다. 의무병이 repairSec 동안 곁에 있으면 일어난다(작전당 repairs 번). 구급 키트·수리 안개로도 일어난다.
   * 수송기를 불렀거나 일으킬 수단이 없으면 아무나 hatchSec 동안 곁에 있어 대원만 빼낸다(슈트는 잃는다).
   * reach = 두 몸의 가장자리 사이. 앞자리(front.distance)에서 쓰러져도 가운데에 선 대원이 닿는 값이다
   */
  down: { repairs: 2, repairSec: 3, hatchSec: 2.5, reach: 34, reviveFrac: 0.35, bleedMul: 1.5 },
};
