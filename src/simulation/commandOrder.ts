// 장교의 지휘 명령과 지휘 승계 (docs/design/18-identity-overhaul.md 4절). 수치는 content/commandOrders.ts [잠정].
// RunLaunch.commandOrders 를 켜고 지휘할 대원(장교, 없으면 병장)이 있는 런에서만 state.command 가 생긴다. 없으면 이 파일의 함수는 아무것도 바꾸지 않는다.
// 명령은 피해를 주는 스킬이 아니다. 그 병과의 싸우는 방식을 몇 초 동안 분대 전체에 퍼뜨린다. 난수를 쓰지 않는다.
import { COMMAND, COMMAND_ORDERS, commandInterval, type CommandOrderDef, type CommandOrderId } from '../content/commandOrders';
import { combatRole } from '../content/roles';
import { distSq } from '../core/math';
import { cutHaste, enemyFx, hasteSquad, isHighValue } from './abilities';
import { isWarded, pushWeight } from './crowdControl';
import { callBarrage, raiseWalls } from './classActs';
import { cellsOn, giveShield, healCells, healSoldier } from './healthCells';
import { crowdSpots } from './shiftTactics';
import { inSuit, onMechBlock } from './mech';
import { onShiftReloaded } from './shift';
import { nearestActiveSoldier } from './squad';
import type { Enemy, RunState, Soldier } from './state';
import { sees, shove } from './walls';

/** 지휘 진행 상태 (표시층은 읽기만 한다) */
export interface CommandRun {
  /** 지금 지휘하는 대원 index. 이어받는 중이거나 이어받을 대원이 없으면 -1 */
  index: number;
  /** 지휘 대행인가: 분대장이 쓰러져 다음 대원이 맡았거나, 장교가 없는 분대의 병장이다 */
  acting: boolean;
  /** 다음 대원이 이어받을 때까지 남은 시간(초). 0 이면 이어받는 중이 아니다 */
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
  /** 마지막으로 지휘한 대원 index */
  last: number;
  /** 이어받을 대원이 없다고 알렸는가 */
  vacant: boolean;
  /** 분대가 지금까지 쓰러진 횟수, 누가 방금 쓰러졌다고 볼 남은 시간(초) */
  downs: number;
  downLeft: number;
  /** 분대가 지금까지 잃은 체력(칸)과, 아직 lossSec 초가 지나지 않은 손실들 [남은 시간(초), 잃은 양] */
  taken: number;
  losses: [left: number, amount: number][];
  /** 돌격 앞으로: 적 id → 마지막으로 밀린 틱 */
  pushed: Map<number, number>;
}

export type CommandEvent =
  /** 명령이 나갔다. index = 명령한 대원, (tx, ty) = 표적 지시의 표적 자리(그 밖은 명령한 대원 자리) */
  | { type: 'commandOrder'; id: CommandOrderId; index: number; senior: boolean; x: number; y: number; tx: number; ty: number }
  /** 지휘가 넘어갔다. to 는 새로 지휘하는 대원, -1 이면 이어받을 대원이 없다. back = 원래 분대장이 돌아왔다. (x, y) = 새로 지휘하는 대원 자리(없으면 쓰러진 자리) */
  | { type: 'commandHandover'; from: number; to: number; back: boolean; x: number; y: number }
  /** 표적 지시의 표적이 쓰러져 다음 표적(tx, ty)으로 옮겼다 (대위부터) */
  | { type: 'orderMoved'; index: number; x: number; y: number; tx: number; ty: number }
  /** 버텨라: 이 대원이 쓰러질 공격을 버텼다 */
  | { type: 'orderHeld'; index: number; x: number; y: number }
  /** 내 뒤로: 기갑병(index, x, y)이 곁의 대원(ally, fromX, fromY)에게 온 공격을 대신 받아 냈다. left = 더 받아 낼 수 있는 횟수 */
  | { type: 'orderBlocked'; index: number; ally: number; x: number; y: number; fromX: number; fromY: number; left: number };

const scratch: Enemy[] = [];

/** 대위 전 값이면 0, 대위부터의 값이면 1 (COMMAND 배열의 자리) */
const grade = (senior: boolean): 0 | 1 => (senior ? 1 : 0);

/** 지휘를 이어받을 대원: 활동 중인 대원 가운데 계급이 가장 높은 장교(같으면 앞자리), 장교가 없으면 병장. 아무도 없으면 -1 */
function successor(state: RunState): number {
  let best = -1;
  for (const s of state.squad) {
    if (s.state !== 'active' || s.rank < COMMAND.succession.minRank) continue;
    if (best < 0 || s.rank > state.squad[best].rank) best = s.index;
  }
  return best;
}

/** 섞인 분대(혜택이 꺼진 분대)에는 지휘가 없다. 장교가 없는 분대는 처음부터 병장이 지휘 대행을 맡는다 */
export function createCommand(state: RunState): CommandRun | null {
  if (!state.launch.commandOrders || state.launch.squadBonus === false) return null;
  const index = state.commandLeader >= 0 ? state.commandLeader : successor(state);
  if (index < 0) return null;
  return {
    index,
    acting: index !== state.commandLeader,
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
    last: index,
    vacant: false,
    downs: 0,
    downLeft: 0,
    taken: state.stats.damageTaken,
    losses: [],
    pushed: new Map(),
  };
}

/** 매 틱 한 번 (능력 뒤, 무기 앞) */
export function updateCommand(state: RunState, dt: number): void {
  const c = state.command;
  if (!c) return;
  watchDowns(state, c, dt);
  watchLosses(state, c, dt);
  succeed(state, c, dt);
  const m = state.squad[c.index];
  if (m?.state !== 'active') return;
  if (c.order) runOrder(state, c, m, dt);
  c.cooldownLeft = Math.max(0, c.cooldownLeft - dt);
  c.checkLeft = Math.max(0, c.checkLeft - dt);
  if (c.order || c.cooldownLeft > 0 || c.checkLeft > 0) return;
  c.checkLeft = COMMAND.checkSec;
  const role = combatRole({ classId: m.classId, mech: inSuit(m), psi: m.psi }); // 슈트를 잃은 기갑병은 원래 병과로 명령한다
  const def = role && COMMAND_ORDERS[role];
  if (def && called(state, c, m, def.id)) startOrder(state, c, m, def);
}

// ─── 지휘 승계 (18 문서 4.3) ───────────

/** 누가 쓰러졌는지 본다. 쓰러짐은 이 규칙보다 뒤에 처리되므로 다음 틱에 안다 */
function watchDowns(state: RunState, c: CommandRun, dt: number): void {
  let downs = 0;
  for (const s of state.squad) downs += s.downedCount;
  c.downLeft = downs > c.downs ? COMMAND.hold.downedSec : Math.max(0, c.downLeft - dt);
  c.downs = downs;
}

/** 분대가 최근에 잃은 체력을 센다 (버텨라의 조건). 회복은 빼지 않는다 */
function watchLosses(state: RunState, c: CommandRun, dt: number): void {
  for (const l of c.losses) l[0] -= dt;
  if (c.losses.length > 0 && c.losses[0][0] <= 1e-9) c.losses = c.losses.filter((l) => l[0] > 1e-9);
  const { damageTaken } = state.stats;
  if (damageTaken > c.taken) c.losses.push([COMMAND.hold.lossSec, damageTaken - c.taken]);
  c.taken = damageTaken;
}

/** 지휘하던 대원이 쓰러지면 걸려 있던 명령이 끊기고 delaySec 뒤 다음 대원이 맡는다. 원래 분대장이 일어나면 바로 돌아온다 */
function succeed(state: RunState, c: CommandRun, dt: number): void {
  if (c.index !== state.commandLeader && state.squad[state.commandLeader]?.state === 'active') return passTo(state, c, state.commandLeader, true);
  const last = state.squad[c.last];
  if (c.index >= 0) {
    if (last?.state === 'active') return;
    cutOrder(state, c);
    c.index = -1;
    c.handover = COMMAND.succession.delaySec;
    c.vacant = false;
  } else c.handover = Math.max(0, c.handover - dt);
  // 지휘하던 대원이 수송기에 탔으면 남은 대원도 타러 가는 길이다. 새로 맡지 않는다
  if (last?.state === 'extracted') c.handover = 0;
  else if (c.handover <= 0) passTo(state, c, successor(state), false);
}

/** 지휘를 넘긴다. 이어받을 대원이 없으면(-1) 한 번만 알리고, 누가 일어날 때까지 비워 둔다 */
function passTo(state: RunState, c: CommandRun, to: number, back: boolean): void {
  if (to < 0 && c.vacant) return;
  cutOrder(state, c);
  const at = state.squad[to] ?? state.squad[c.last];
  state.events.push({ type: 'commandHandover', from: c.last, to, back, x: at.x, y: at.y });
  c.handover = 0;
  c.vacant = to < 0;
  if (to < 0) return;
  c.index = c.last = to;
  c.acting = !back;
  c.cooldownLeft = c.cooldownMax = COMMAND.succession.firstSec;
}

// ─── 명령 ───────────

/** 적이 range 안에 count 이상 보이는가 */
function crowded(state: RunState, m: Soldier, need: { range: number; count: number }): boolean {
  let n = 0;
  for (const e of state.hash.query(m.x, m.y, need.range, scratch, state.balance.boss.radius)) {
    if (!e.alive || e.suppressed || distSq(m.x, m.y, e.x, e.y) > (need.range + e.radius) ** 2 || !sees(state, m, e)) continue;
    if (++n >= need.count) return true;
  }
  return false;
}

/** 다음 한 번에 쓰러질 만큼 위험한 대원인가 */
function endangered(state: RunState, s: Soldier): boolean {
  return s.state === 'active' && s.hp <= (cellsOn(state) ? COMMAND.hold.lowCells : s.maxHp * COMMAND.hold.lowFrac);
}

/** 분대가 짧은 동안 몰아 맞았는가 */
function battered(state: RunState, c: CommandRun): boolean {
  const { lossCells } = COMMAND.hold;
  const need = cellsOn(state) ? lossCells : lossCells * state.balance.hpCells.hpPerCell;
  return c.losses.reduce((n, l) => n + l[1], 0) >= need;
}

/** 겨눌 수 있는 적인가. 흰빛 막을 두른 보스에게는 사격이 듣지 않는다 (bossRelief.ts 와 같은 규칙) */
function aimable(e: Enemy): boolean {
  return e.alive && !e.suppressed && !isWarded(e);
}

/** 표적 지시의 표적: 장교에게 보이는 정예·지휘 개체·보스 가운데 체력이 가장 많은 적 (같으면 id 가 작은 적) */
function focusTarget(state: RunState, m: Soldier): Enemy | null {
  const { range } = COMMAND.focus;
  let best: Enemy | null = null;
  for (const e of state.hash.query(m.x, m.y, range, scratch, state.balance.boss.radius)) {
    if (!aimable(e) || !isHighValue(e) || distSq(m.x, m.y, e.x, e.y) > (range + e.radius) ** 2 || !sees(state, m, e)) continue;
    if (!best || e.hp > best.hp || (e.hp === best.hp && e.id < best.id)) best = e;
  }
  return best;
}

/** 지금이 이 명령을 내릴 때인가 */
function called(state: RunState, c: CommandRun, m: Soldier, id: CommandOrderId): boolean {
  switch (id) {
    case 'order_charge':
      return crowded(state, m, COMMAND.charge);
    case 'order_fire':
      return crowded(state, m, COMMAND.fire);
    case 'order_focus':
      return focusTarget(state, m) !== null;
    case 'order_hold':
      return c.downLeft > 0 || battered(state, c) || state.squad.filter((s) => endangered(state, s)).length >= COMMAND.hold.lowCount;
    case 'order_cover':
      return crowded(state, m, COMMAND.cover);
    case 'order_link':
      return crowded(state, m, COMMAND.link);
    case 'order_advance':
      return crowded(state, m, COMMAND.advance);
    case 'order_barrage':
      return crowded(state, m, COMMAND.barrage);
    case 'order_fortify':
      return crowded(state, m, COMMAND.fortify);
  }
}

function startOrder(state: RunState, c: CommandRun, m: Soldier, def: CommandOrderDef): void {
  c.order = def.id;
  c.senior = m.rank >= COMMAND.seniorRank;
  c.left = c.total = def.sec[grade(c.senior)];
  c.cooldownLeft = c.cooldownMax = commandInterval(def, m.rank, state.launch.campaignMods?.commandBonusMul, c.acting);
  c.moves = 0;
  if (def.id === 'order_charge') hasteSquad(state, c.total, COMMAND.charge.moveMul);
  if (def.id === 'order_advance') hasteSquad(state, c.total, COMMAND.advance.moveMul);
  if (def.id === 'order_barrage') callBarrage(state, m, crowdSpots(state, COMMAND.barrage.spots[grade(c.senior)], COMMAND.barrage.range, COMMAND.barrage.radius), COMMAND.barrage);
  if (def.id === 'order_fortify') {
    raiseWalls(state, c.total, COMMAND.fortify.distance);
    if (c.senior) for (const s of state.squad) giveShield(state, s);
  }
  if (def.id === 'order_fire') fillMagazines(state);
  if (def.id === 'order_focus') aimAt(c, focusTarget(state, m));
  if (def.id === 'order_cover') c.blocks = COMMAND.cover.blocks[grade(c.senior)];
  const at = c.target ?? m;
  state.events.push({ type: 'commandOrder', id: def.id, index: m.index, senior: c.senior, x: m.x, y: m.y, tx: at.x, ty: at.y });
}

/** 표적을 정한다. 표적이 받는 피해 배율은 상태(fx)가 있는 적에게만 걸린다 */
function aimAt(c: CommandRun, target: Enemy | null): void {
  c.target = target;
  if (target) enemyFx(target);
}

/** 걸려 있는 명령을 진행한다. 다 되면 끝낸다 */
function runOrder(state: RunState, c: CommandRun, m: Soldier, dt: number): void {
  c.left -= dt;
  if (c.left <= 1e-9) {
    if (c.order === 'order_hold') healWeakest(state, COMMAND.hold.heal[grade(c.senior)]);
    clearOrder(c);
  } else if (c.order === 'order_focus' && !(c.target?.alive && !c.target.suppressed)) moveTarget(state, c, m);
}

/** 표적 지시: 표적이 쓰러졌다. 대위부터는 다음 표적으로 한 번 옮기고, 옮길 수 없으면 명령이 끝난다 */
function moveTarget(state: RunState, c: CommandRun, m: Soldier): void {
  const next = c.moves < COMMAND.focus.moves[grade(c.senior)] ? focusTarget(state, m) : null;
  if (!next) return clearOrder(c);
  c.moves += 1;
  aimAt(c, next);
  state.events.push({ type: 'orderMoved', index: m.index, x: m.x, y: m.y, tx: next.x, ty: next.y });
}

/** 엄호 전진이 걸려 있는가: 걸으며 쏴도 흔들리지 않고 장전이 빠르다 (weapons.ts) */
export function orderAdvancing(state: RunState): boolean {
  return state.command?.order === 'order_advance';
}

function clearOrder(c: CommandRun): void {
  c.order = null;
  c.left = 0;
  c.total = 0;
  c.target = null;
  c.blocks = 0;
  c.pushed.clear();
}

/** 지휘하던 대원이 쓰러져 명령이 끊긴다. 돌격 앞으로와 엄호 전진이 건 가속도 함께 거둔다 (소형 장비의 더 긴 가속은 남긴다) */
function cutOrder(state: RunState, c: CommandRun): void {
  if (c.order === 'order_charge') cutHaste(state, c.left, COMMAND.charge.moveMul);
  if (c.order === 'order_advance') cutHaste(state, c.left, COMMAND.advance.moveMul);
  clearOrder(c);
}

/** 전탄 발사: 활동 중인 대원의 탄창을 바로 채운다. 장전 중이면 끝낸다 */
function fillMagazines(state: RunState): void {
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    s.ammo = s.magazine;
    s.reloadQueued = false;
    if (!s.reloading) continue;
    s.reloading = false;
    s.reloadLeft = 0;
    s.heat = 0;
    onShiftReloaded(state, s);
  }
}

/** 버텨라가 끝날 때 (대위부터): 체력이 가장 적은 위험한 한 명을 회복한다 (같으면 앞자리). 칸 규칙이 꺼진 런은 최대 체력의 비율로 */
function healWeakest(state: RunState, cells: number): void {
  if (cells <= 0) return;
  let weak: Soldier | null = null;
  for (const s of state.squad) if (endangered(state, s) && (!weak || s.hp < weak.hp)) weak = s;
  if (!weak) return;
  if (cellsOn(state)) healCells(state, weak, cells);
  else healSoldier(state, weak, Math.round(weak.maxHp * COMMAND.hold.healFrac));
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
  return t && aimable(t) ? t : null;
}

/** 표적 지시: 표적이 대원에게서 받는 피해 배율 (abilities.ts enemyDamageTakenMul). 표적에는 enemyFx 를 만들어 두어야 불린다 */
export function orderDamageMul(state: RunState, e: Enemy, owner: number): number {
  if (owner < 0 || orderTarget(state) !== e) return 1;
  return e.kind === 'boss' ? COMMAND.focus.bossMul : COMMAND.focus.damageMul;
}

/**
 * 돌격 앞으로: 대원의 탄이 맞힌 적을 밀어낸다 (abilities.ts onProjectileHit). 무거운 적은 덜 밀리고, 보스와 고정된 개체는 밀리지 않는다.
 * 쏜 대원이 아니라 가장 가까운 대원에게서 멀어지게 한다. 쏜 대원만 보면 대원들 사이로 파고든 적이 건너편 대원에게 떠밀린다
 */
export function onOrderHit(state: RunState, s: Soldier, e: Enemy): void {
  if (!orderOn(state, 'order_charge') || !e.alive) return;
  const c = state.command!;
  const before = c.pushed.get(e.id);
  if (before !== undefined && state.tick - before < Math.round(COMMAND.charge.pushGapSec / state.balance.run.fixedDt)) return;
  const push = COMMAND.charge.push[grade(c.senior)] * pushWeight(state, e);
  if (push <= 0) return;
  c.pushed.set(e.id, state.tick);
  const near = nearestActiveSoldier(state, e.x, e.y) ?? s;
  const d = Math.sqrt(distSq(near.x, near.y, e.x, e.y));
  shove(state, e, d > 1e-6 ? ((e.x - near.x) / d) * push : push, d > 1e-6 ? ((e.y - near.y) / d) * push : 0);
}

/** 버텨라: 쓰러질 공격에도 마지막 칸을 잃지 않는다. 쓰러질 공격일 때만 부른다 (healthCells.ts takeCellHit, squad.ts damageSoldier) */
export function orderHolds(state: RunState, s: Soldier): boolean {
  if (!orderOn(state, 'order_hold') || s.state !== 'active') return false;
  state.events.push({ type: 'orderHeld', index: s.index, x: s.x, y: s.y });
  return true;
}

/** 내 뒤로: 이 대원에게 온 공격을 가까이 있는 기갑 장교가 대신 받아 냈으면 true. 받아 낼 때마다 막아서기의 힘이 모이고(18 문서 5절) 남은 횟수가 줄며, 다 쓰면 명령이 끝난다 */
export function orderCovers(state: RunState, s: Soldier): boolean {
  if (!orderOn(state, 'order_cover')) return false;
  const c = state.command!;
  const m = state.squad[c.index];
  if (!m || m === s || m.state !== 'active' || c.blocks <= 0 || distSq(m.x, m.y, s.x, s.y) > COMMAND.cover.reach ** 2) return false;
  c.blocks -= 1;
  onMechBlock(state, m, s.x, s.y);
  state.events.push({ type: 'orderBlocked', index: m.index, ally: s.index, x: m.x, y: m.y, fromX: s.x, fromY: s.y, left: c.blocks });
  if (c.blocks <= 0) clearOrder(c);
  return true;
}
