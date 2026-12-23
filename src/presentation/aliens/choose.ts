// 시뮬레이션 상태 → 외형·자세 고르기 (순수 함수, 상태를 읽기만 한다).
import { ALIEN_SKINS, skinForEnemy, type CrowdFamily } from '../../content/visuals';
import type { Balance } from '../../content/balance';
import { isCrowdFrozen, isPackLeader } from '../../simulation/crowdRoles';
import { isAirborne } from '../../simulation/gliders';
import { isGrabbing } from '../../simulation/infestation';
import type { Enemy } from '../../simulation/state';
import type { Trim } from './body';
import { DIRS, variant, type AlienVariant, type LookId } from './bake';
import { LOOKS } from './catalog';

/** 역할 ID(적 설계 03) 가운데 외형 이름이 다른 것 */
const ROLE_LOOK: Record<string, { look: LookId; elite?: boolean }> = {
  invasion_leader: { look: 'boss' },
  elite_trooper: { look: 'trooper', elite: true },
};
/** 겉모습 단계를 남은 HP 로 정하는 보스 (3분의 1마다) */
const WOUNDED: ReadonlySet<LookId> = new Set<LookId>(['boss', 'brood_mother', 'walker', 'nest_controller', 'overseer', 'origin', 'outpost_spire']);

/** 새 적은 기존 kind 를 빌리고 role 로 구분한다. 아직 시뮬레이션에 없는 역할·변형 이름도 받도록 넓게 읽는다 */
type Extra = { role?: string; variant?: string };
/** 통제체가 정신 교란을 예고하는 중이면 그 상태 (target = 노리는 대원 index) */
export const mindAim = (e: Enemy): NonNullable<Enemy['mind']> | null => (e.mind?.phase === 'aim' ? e.mind : null);
/** 숙주 부화·드론 자폭 직전의 깜빡임: 초당 3번 (빛 과민을 피해 더 빠르게 하지 않는다). 남은 시간으로 정하므로 터지는 순간은 늘 붉은 쪽이다 */
const blinkStage = (left: number, blink: boolean): number => (blink && Math.floor(left * 6) % 2 ? 0 : 1);

/** 응답회 사람과 신호기의 외형 (단계는 rivals/choose.ts 가 정한다) */
export const rivalVariant = (e: Enemy, stage: number): AlienVariant => cached(e.role as LookId, stage, false, e.variant === 'elite', false);

/** 외형 → 변형 표. 적마다 매 프레임 부르므로 문자열과 객체를 새로 만들지 않는다 */
const cache = new Map<LookId, AlienVariant[]>();
function cached(look: LookId, stage: number, leader: boolean, elite: boolean, nest: boolean, frozen = false): AlienVariant {
  let list = cache.get(look);
  if (!list) cache.set(look, (list = []));
  const at = stage * 16 + (frozen ? 8 : 0) + (leader ? 4 : 0) + (elite ? 2 : 0) + (nest ? 1 : 0);
  const hit = list[at];
  if (hit) return hit;
  const trim: Trim = { ...(stage ? { stage } : {}), ...(leader ? { leader } : {}), ...(elite ? { elite } : {}), ...(nest ? { nest } : {}), ...(frozen ? { frozen } : {}) };
  return (list[at] = variant(look, trim));
}
const crowdLook = (kind: string, skin: string): LookId => (skin === ALIEN_SKINS[0] ? kind : `${kind}@${skin}`) as LookId;
const CROWD: Record<string, Record<string, LookId>> = Object.fromEntries(
  ['chaser', 'runner', 'brute'].map((k) => [k, Object.fromEntries(ALIEN_SKINS.map((s) => [s, crowdLook(k, s)]))]),
);

/** 이 적이 입을 외형. hatchWarn = 숙주 부화 예고 시간(초), blink = 깜빡임 허용 (끄면 예고 동안 달아오른 채로 둔다) */
export function chooseVariant(e: Enemy, family: CrowdFamily, hatchWarn = 2, blink = true): AlienVariant {
  const x: Extra = e;
  const alias = x.role ? ROLE_LOOK[x.role] : undefined;
  const role = alias?.look ?? (x.role && x.role in LOOKS ? (x.role as LookId) : undefined);
  const elite = e.variant === 'elite' || alias?.elite === true;
  const hp = e.maxHp > 0 ? e.hp / e.maxHp : 1;
  const special: LookId | undefined = role ?? (e.ranged ? 'spitter' : e.elite ? 'warden' : e.kind === 'boss' ? 'boss' : undefined);
  if (special) {
    let stage = WOUNDED.has(special) ? (hp > 2 / 3 ? 0 : hp > 1 / 3 ? 1 : 2) : 0;
    if (special === 'origin' && e.ai) stage = Math.min(2, e.ai.phase); // 행동 단계와 겉모습을 맞춘다
    if (special === 'linker' && ((e.link?.targetId ?? -1) >= 0 || (e.linkCount ?? 0) > 0)) stage = 1; // 연결 중
    if (special === 'host' && e.hatchLeft !== undefined && e.hatchLeft <= hatchWarn) stage = blinkStage(e.hatchLeft, blink); // 부화 예고
    if (special === 'controller' && mindAim(e)) stage = 1; // 정신 교란 예고 (보통 사격과 다른 모습)
    if (e.assault) stage = e.assault.poseLeft > 0 ? 1 : e.assault.roarLeft > 0 ? 2 : 0; // 강습체: 투척·포효
    if (e.breach) stage = e.breach.target < 0 ? 0 : !blink || e.breach.phase !== 'walk' || Math.floor(Math.max(0, e.breach.timer) * 4) % 2 ? 2 : 1; // 돌파체의 광분: 진홍 테가 맥동하고, 돌진할 때는 켜 둔다
    if (e.glide) stage = isAirborne(e) ? 1 : e.glide.phase === 'stall' ? 2 : 0; // 강하체: 땅·공중·날개 접음
    if (e.drone?.mode === 'arming') stage = blinkStage(e.drone.armLeft, blink); // 자폭 예고
    return cached(special, stage, false, elite, false);
  }
  const kind = e.kind as 'chaser' | 'runner' | 'brute';
  const look = CROWD[kind][skinForEnemy(family, e.id)];
  // 갑주 돌격체의 깨진 갑주: 규칙이 정한 상태만 따른다 (규칙이 없는 적이 약해진 것처럼 보이지 않게)
  const broken = look === 'brute' && e.armorBroken === true;
  return cached(look, broken ? 1 : 0, kind === 'chaser' && isPackLeader(e), elite, family === 'mixed', isCrowdFrozen(e));
}

/** 준비 자세를 시작하는 거리와 때리는 거리 (판정 반지름 합 바깥 여유, 월드 단위) */
const REACH = { wind: 30, strike: 5 };
/** 닿아 있을 때 준비 → 공격을 되풀이하는 주기(초) */
const SWIPE = 0.5;

/**
 * 열 번호. near = 가장 가까운 활동 중 대원까지의 거리에서 두 판정 반지름을 뺀 값.
 * 원거리·보스는 시뮬레이션의 예고 상태를 그대로 보여 주고, 근접 개체는 거리로 준비·공격 자세를 고른다(표시 전용).
 */
export function chooseColumn(e: Enemy, look: LookId, time: number, near: number, moving: boolean, telegraphTime: number): number {
  const l = LOOKS[look];
  const wind = l.frames;
  const strike = wind + 2;
  const hurt = wind + 3;
  // 지배된 적(아군)은 규칙에서 suppressed 이지만 다친 것이 아니다: 평소 자세로 걷고 싸운다
  if ((e.suppressed && !((e.psi?.dominateLeft ?? 0) > 0)) || isCrowdFrozen(e)) return hurt;
  if (e.link?.source && e.link.targetId < 0 && e.link.delayLeft < 0.6) return wind + 1; // 연결 직전
  if (e.drone?.mode === 'arming') return wind + 1;
  if (mindAim(e)) return wind + 1;
  if (e.breach && e.breach.phase !== 'walk') return e.breach.phase === 'dash' ? strike : e.breach.timer > 0.45 ? wind : wind + 1;
  if (e.assault && e.assault.poseLeft > 0) return e.assault.poseLeft > 0.2 ? wind + 1 : strike; // 치켜들었다가 던진다
  if (isGrabbing(e)) return Math.floor(e.grabLeft! * 4) % 2 ? strike : wind + 1; // 시민을 붙잡은 번식체: 갈고리를 벌렸다 죈다
  if (e.glide && e.glide.phase !== 'ground') {
    // 날아오르기 직전 움츠렸다가 날갯짓한다. 착지한 뒤에는 멈춰 있다
    if (e.glide.phase === 'stall') return e.hitFlash > 0 ? hurt : 0;
    if (e.glide.phase === 'rise' && e.glide.timer > 0.8) return wind + 1;
    return Math.floor((time * l.rate + e.id * 0.137) * l.frames) % l.frames;
  }
  if (e.ranged) {
    if (e.ranged.mode === 'aim') return e.ranged.timer < telegraphTime * 0.5 ? wind : wind + 1;
    if (e.ranged.timer >= 0 && e.ranged.timer < 0.14) return strike;
  } else if (e.brain) {
    if (e.brain.mode === 'telegraph') return e.brain.timer < telegraphTime * 0.4 ? wind : wind + 1;
    if (e.brain.mode === 'dash') return strike;
  } else if (e.drone || (e.fixed && e.contactDamage <= 0)) {
    // 구조물과 보수 드론: 때리지 않는다
  } else if (near <= REACH.strike) {
    const t = time / SWIPE + e.id * 0.37;
    return t - Math.floor(t) < 0.45 ? wind + 1 : strike;
  } else if (near <= REACH.wind) return near < REACH.wind * 0.5 ? wind + 1 : wind;
  if (e.hitFlash > 0) return hurt;
  if (!moving) return 0;
  const g = time * l.rate + e.id * 0.137;
  return Math.floor((g - Math.floor(g)) * l.frames) % l.frames;
}

/** 강하체가 떠 있는 정도 (0 = 땅, 1 = 가장 높음). 천천히 떠올라 날다가 마지막 0.3초에 내리꽂는다 */
export function glideLift(e: Enemy, riseTime: number): number {
  const g = e.glide;
  if (!g || !isAirborne(e)) return 0;
  if (g.phase === 'air') return Math.min(1, Math.max(0, g.timer / 0.3));
  const k = Math.min(1, Math.max(0, 1 - g.timer / riseTime));
  return k * k * (3 - 2 * k);
}

/** 챕터 보스가 큰 행동 앞에 몸을 준비하는 시간과, 행동 직후 공격 자세를 보이는 시간(초) */
const BOSS_POSE = { wind: 0.8, strike: 0.25 };

/** 챕터 보스(ai 타이머를 쓰는 보스)의 준비·공격 자세 열. 해당 없으면 -1 */
export function chapterBossColumn(e: Enemy, look: LookId, balance: Balance): number {
  const ai = e.ai;
  if (!ai) return -1;
  const wind = LOOKS[look].frames;
  if (ai.charge) return wind + 1; // 흰빛 막·방사 탄 예고 (시뮬레이션 상태)
  const B = balance.chapterBosses;
  // 예고가 행동 뒤에 남는 것(포격·정신 파동): 예고 동안 준비, 터질 때 공격
  const after = (t: number, tele: number): number => (t < tele ? (t < tele * 0.4 ? wind : wind + 1) : t < tele + BOSS_POSE.strike ? wind + 2 : -1);
  // 간격이 차면 바로 일어나는 것(산란·소환·방사): 직전에 준비, 직후 공격
  const before = (t: number, every: number): number => (t < BOSS_POSE.strike ? wind + 2 : t > every - BOSS_POSE.wind ? (t > every - BOSS_POSE.wind / 2 ? wind + 1 : wind) : -1);
  switch (e.role) {
    case 'brood_mother':
      return before(ai.timerA, B.brood_mother.spawnInterval);
    case 'walker':
      return after(ai.timerA, B.walker.telegraph);
    case 'nest_controller':
      return Math.max(after(ai.timerB, B.nest_controller.pulseTelegraph), before(ai.timerA, B.nest_controller.linkInterval));
    case 'overseer':
      return ai.wardLeft > 0 ? wind + 1 : Math.max(before(ai.timerB, B.overseer.summonInterval), before(ai.timerA, B.overseer.wardInterval));
    case 'origin':
      return before(ai.timerA, B.origin.ringInterval * (ai.phase >= 2 ? 0.7 : 1));
    default:
      return -1;
  }
}

/** 각도 → 방향 행. 경계에서 좌우로 떨리지 않게 지금 행을 조금 더 붙든다 */
export function chooseRow(angle: number, current: number): number {
  const t = (angle / (Math.PI * 2)) * DIRS;
  if (current >= 0) {
    let d = t - current;
    d -= Math.round(d / DIRS) * DIRS;
    if (Math.abs(d) < 0.62) return current;
  }
  return ((Math.round(t) % DIRS) + DIRS) % DIRS;
}

/** 그림 배율: 판정이 기준과 비슷하면 픽셀이 깨지지 않게 1배로 그린다 */
export function drawScale(radius: number, look: LookId): number {
  const s = radius / LOOKS[look].radius;
  return s > 0.8 && s < 1.3 ? 1 : s;
}
