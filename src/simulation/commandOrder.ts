// 장교의 지휘 명령과 지휘 승계 (docs/design/18-identity-overhaul.md 4절). 수치는 content/commandOrders.ts [잠정].
// RunLaunch.commandOrders 가 있고 분대장이 있는 런에서만 state.command 가 생긴다. 없으면 이 파일의 함수는 아무것도 바꾸지 않는다.
// 명령은 피해를 주는 스킬이 아니다. 그 병과의 싸우는 방식을 몇 초 동안 분대 전체에 퍼뜨린다. 난수를 쓰지 않는다.
import { COMMAND, type CommandOrderId } from '../content/commandOrders';
import { distSq } from '../core/math';
import type { Enemy, RunState, Soldier } from './state';

/** 지휘 진행 상태 (표시층은 읽기만 한다) */
export interface CommandRun {
  /** 지금 지휘하는 대원 index. 이어받는 중이거나 이어받을 장교가 없으면 -1 */
  index: number;
  /** 지휘 대행인가 (원래 분대장이 쓰러져 다음 장교가 맡았다) */
  acting: boolean;
  /** 다음 장교가 이어받을 때까지 남은 시간(초). 0 이면 이어받는 중이 아니다 */
  handover: number;
  /** 다음 명령까지 남은 시간과 전체 시간(초). 남은 시간이 0 이면 조건이 맞기를 기다린다 */
  cooldownLeft: number;
  cooldownMax: number;
  /** 지금 걸려 있는 명령과 남은 시간, 전체 시간(초) */
  order: CommandOrderId | null;
  left: number;
  total: number;
  /** 대위부터 세지는 값을 쓰는 명령인가 */
  senior: boolean;
  /** 표적 지시의 표적과 옮긴 횟수 */
  target: Enemy | null;
  moves: number;
  /** 내 뒤로: 앞으로 받아 낼 수 있는 횟수 */
  blocks: number;

  // ─── 아래는 규칙 내부용 ───
  /** 조건을 다시 볼 때까지 남은 시간(초) */
  checkLeft: number;
}

export type CommandEvent =
  /** 명령이 나갔다. index = 명령한 장교, (tx, ty) = 표적 지시의 표적 자리(그 밖은 장교 자리) */
  | { type: 'commandOrder'; id: CommandOrderId; index: number; senior: boolean; x: number; y: number; tx: number; ty: number }
  /** 지휘가 넘어갔다. to 는 새로 지휘하는 대원, -1 이면 이어받을 장교가 없다. back = 원래 분대장이 돌아왔다 */
  | { type: 'commandHandover'; from: number; to: number; back: boolean; x: number; y: number };

export function createCommand(state: RunState): CommandRun | null {
  if (!state.launch.commandOrders || state.commandLeader < 0) return null;
  return {
    index: state.commandLeader,
    acting: false,
    handover: 0,
    cooldownLeft: COMMAND.firstSec,
    cooldownMax: COMMAND.firstSec,
    order: null,
    left: 0,
    total: 0,
    senior: false,
    target: null,
    moves: 0,
    blocks: 0,
    checkLeft: 0,
  };
}

/** 매 틱 한 번 (능력 뒤, 무기 앞) */
export function updateCommand(state: RunState, dt: number): void {
  if (!state.command || dt <= 0) return;
}

/** 지금 지휘하는 대원 index. state.commandLeader 는 원래 분대장을 그대로 뜻하므로 지금 지휘하는 사람은 이 함수로 읽는다 */
export function commandingIndex(state: RunState): number {
  return state.command ? state.command.index : state.commandLeader;
}

/** 계급 보너스의 몫: 지휘 대행이면 일부만 */
export function commandShare(state: RunState): number {
  return state.command?.acting ? COMMAND.succession.share : 1;
}

/** 이 명령이 걸려 있는가 */
export function orderOn(state: RunState, id: CommandOrderId): boolean {
  return state.command !== undefined && state.command.order === id && state.command.left > 0;
}

// ─── 다른 규칙이 부르는 값 (명령이 없으면 모두 그대로) ───────────

/** 전탄 발사: 연사에 더하는 비율 (abilities.ts abilityCooldownMul) */
export function orderFireRate(state: RunState): number {
  return orderOn(state, 'order_fire') ? COMMAND.fire.rate : 0;
}

/** 전탄 발사: 탄을 쓰지 않는다 (weapons.ts shoot) */
export function orderFreeAmmo(state: RunState): boolean {
  return orderOn(state, 'order_fire');
}

/** 정신 연결: 흩어짐 배율 (weapons.ts aimSpread) */
export function orderSpreadMul(state: RunState): number {
  return orderOn(state, 'order_link') ? COMMAND.link.spreadMul : 1;
}

/** 정신 연결: 더 뚫는 적 수 (weapons.ts fireAt) */
export function orderPierce(state: RunState): number {
  return orderOn(state, 'order_link') ? COMMAND.link.pierce : 0;
}

/** 정신 연결: 정신 교란에 걸리지 않는다 (controllers.ts) */
export function orderGuardsMind(state: RunState): boolean {
  return orderOn(state, 'order_link');
}

/** 표적 지시: 모두가 겨눌 적 (weapons.ts chooseTarget). 이 적에게 쏘는 탄은 무리를 지나간다 */
export function orderTarget(state: RunState): Enemy | null {
  const t = orderOn(state, 'order_focus') ? state.command!.target : null;
  return t && t.alive && !t.suppressed ? t : null;
}

/** 표적 지시: 표적이 대원에게서 받는 피해 배율 (abilities.ts enemyDamageTakenMul). 표적에는 enemyFx 를 만들어 두어야 불린다 */
export function orderDamageMul(state: RunState, e: Enemy, owner: number): number {
  if (owner < 0 || orderTarget(state) !== e) return 1;
  return e.kind === 'boss' ? COMMAND.focus.bossMul : COMMAND.focus.damageMul;
}

/** 돌격 앞으로: 대원의 탄이 맞힌 적을 밀어낸다 (abilities.ts onProjectileHit) */
export function onOrderHit(state: RunState, _s: Soldier, e: Enemy): void {
  if (!orderOn(state, 'order_charge') || !e.alive) return;
}

/** 버텨라: 쓰러질 공격에도 마지막 칸을 잃지 않는다 (healthCells.ts takeCellHit, squad.ts damageSoldier) */
export function orderHolds(state: RunState, s: Soldier): boolean {
  return orderOn(state, 'order_hold') && s.state === 'active';
}

/** 내 뒤로: 이 대원에게 온 공격을 가까이 있는 기갑 장교가 대신 받아 냈으면 true. 받아 낼 때마다 남은 횟수가 준다 */
export function orderCovers(state: RunState, s: Soldier): boolean {
  if (!orderOn(state, 'order_cover')) return false;
  const c = state.command!;
  const m = state.squad[c.index];
  if (!m || m === s || m.state !== 'active' || c.blocks <= 0 || distSq(m.x, m.y, s.x, s.y) > COMMAND.cover.reach ** 2) return false;
  c.blocks -= 1;
  return true;
}
