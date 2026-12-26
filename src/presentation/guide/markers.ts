// 전장 표식 (결정 66): 미니맵과 화면 가장자리 화살표가 함께 쓰는 "어디에 무엇이 있나" 목록.
// 상태를 읽기만 하는 순수 함수다. 그리는 쪽(minimap/, compass.ts)은 작전 종류를 몰라도 되고,
// 새 목표가 생기면 objectiveMarkers 에만 더하면 미니맵과 화살표에 함께 나온다.
import { assertNever } from '../../content/chapters';
import { CIVILIAN_NAME, ELITE_NAME } from '../../content/campaignText';
import { LOOT_COLORS, OBJECTIVE_COLORS, lootKindOf } from '../../content/visuals';
import { COVERT_AGENT_NAME } from '../../content/covertMissions';
import { SUPPLIES } from '../../content/fieldSupply';
import type { CovertObjectiveState } from '../../simulation/covert';
import { activeRelay } from '../../simulation/covert/defend';
import { coreExposed } from '../../simulation/defuse';
import { urgentDevice } from '../../simulation/defend';
import { escortGoal } from '../../simulation/escort';
import { gelWaiting } from '../../simulation/gel';
import type { RunState } from '../../simulation/state';
import { bossName } from '../objectiveText';

export type MarkerKind =
  | 'debris'
  | 'capture'
  | 'civilian'
  | 'structure'
  | 'node'
  | 'core'
  | 'vehicle'
  | 'block'
  | 'goal'
  | 'device'
  | 'breach'
  | 'evac'
  | 'agent'
  | 'beacon'
  | 'chief'
  | 'boss'
  | 'commander'
  | 'downed'
  | 'gel'
  | 'loot'
  | 'crate'
  | 'radio'
  | 'supply'
  | 'prop';

/**
 * 화살표에서의 역할. target = 지금 갈 곳 후보(가장 가까운 것이 큰 화살표), side = 작은 화살표,
 * none = 미니맵에만 나온다
 */
export type GuideRole = 'target' | 'side' | 'none';

export interface MapMarker {
  kind: MarkerKind;
  x: number;
  y: number;
  label: string;
  guide: GuideRole;
  /** 아직 쓸 수 없는 곳 (닫힌 후송 지점, 보호막에 덮인 본체) */
  dim?: boolean;
  /** 서둘러야 하는 것 (쓰러진 대원, 멈춘 차량): 깜빡인다 */
  urgent?: boolean;
  /** 종류 색 대신 쓸 색 (전리품) */
  color?: string;
}

/** 종류별 색. 뜻은 docs/design/08-ui-design-system.md 1절. 색만으로 나누지 않고 그림(markerIcons.ts)도 다르다 */
export const MARKER_COLORS: Record<MarkerKind, string> = {
  debris: OBJECTIVE_COLORS.goal,
  capture: OBJECTIVE_COLORS.goal,
  civilian: '#f2f2e6',
  structure: '#ff8c3c',
  node: OBJECTIVE_COLORS.goal,
  core: '#c98bff',
  vehicle: '#5aa8ff',
  block: '#c9b27a',
  goal: OBJECTIVE_COLORS.extract,
  device: OBJECTIVE_COLORS.goal,
  breach: '#ff6b4a',
  evac: OBJECTIVE_COLORS.extract,
  agent: '#8fe3ff',
  beacon: '#ff8c3c',
  chief: '#ff6b4a',
  boss: '#ff3d6e',
  commander: '#ff6668',
  downed: '#ff6668',
  gel: LOOT_COLORS.gel,
  loot: LOOT_COLORS.sample,
  crate: '#ffc65a',
  radio: '#ff7a4a',
  supply: '#9fd66a',
  prop: '#a89a78',
};

/** 미니맵 범례 이름 */
export const MARKER_NAMES: Record<MarkerKind, string> = {
  debris: '조각',
  capture: '포획 대상',
  civilian: CIVILIAN_NAME,
  structure: '구조물',
  node: '전원 장치',
  core: '본체',
  vehicle: '호송 차량',
  block: '막힌 길',
  goal: '도착 지점',
  device: '지킬 장치',
  breach: '침입 지점',
  evac: '후송 지점',
  agent: '요원',
  beacon: '신호기',
  chief: '수석 응답자',
  boss: '보스',
  commander: '지휘 개체',
  downed: '쓰러진 대원',
  gel: '공생 겔 통',
  loot: '전리품',
  crate: SUPPLIES.airdrop.name,
  radio: SUPPLIES.radio.name,
  supply: '보급품',
  prop: '군용 물건',
};

/** 작전 목표·후송 지점·보스·쓰러진 대원. 매 프레임 불러도 될 만큼 가볍다 (적 목록을 훑지 않는다) */
export function objectiveMarkers(state: RunState): MapMarker[] {
  const out: MapMarker[] = [];
  const o = state.objective;
  const ex = state.extraction;
  // 후송 지점이 열리면 갈 곳은 후송 지점 하나다. 남은 목표는 미니맵에만 둔다
  const target: GuideRole = ex ? 'none' : 'target';
  let bossRole: GuideRole = 'side';
  switch (o.kind) {
    case 'survive':
      bossRole = target === 'target' ? 'target' : 'side';
      break;
    case 'recover': {
      const done = o.collected >= o.need;
      // 필요한 만큼 모으면 갈 곳은 후송 지점이고, 남은 조각은 덤이다 (작은 화살표)
      const role: GuideRole = done ? 'side' : target;
      for (const d of o.debris) if (!d.collected) out.push({ kind: 'debris', x: d.x, y: d.y, label: done ? '추가 조각' : '조각', guide: role });
      if (!ex) out.push({ kind: 'evac', x: o.extraction.x, y: o.extraction.y, label: '후송 지점', guide: done ? 'target' : 'none', dim: !done });
      break;
    }
    case 'capture':
      if (o.target?.alive && !o.captured) out.push({ kind: 'capture', x: o.target.x, y: o.target.y, label: ELITE_NAME, guide: target });
      break;
    case 'rescue': {
      // 필요한 인원을 다 데려왔는데 보스가 남았으면 보스가 갈 곳이다 (챕터 4)
      const bossFirst = !o.def.evac && o.following >= o.def.required && state.boss?.alive === true;
      if (bossFirst && !ex) bossRole = 'target';
      const role: GuideRole = ex ? (o.def.evac ? 'side' : 'none') : bossFirst ? 'side' : 'target';
      for (const c of o.civilians) if (c.state === 'waiting') out.push({ kind: 'civilian', x: c.x, y: c.y, label: CIVILIAN_NAME, guide: role });
      break;
    }
    case 'destroy':
      // 구조물은 첫 틱에 선다. 그 전에는 자리만 정해져 있다
      if (o.structures.length === 0) for (const s of o.sites) out.push({ kind: 'structure', x: s.x, y: s.y, label: '구조물', guide: target });
      for (const e of o.structures) if (e.alive) out.push({ kind: 'structure', x: e.x, y: e.y, label: '구조물', guide: target });
      break;
    case 'defuse': {
      if (o.failed || o.core.done) break;
      const exposed = coreExposed(o);
      if (!exposed) for (const n of o.nodes) if (!n.done) out.push({ kind: 'node', x: n.x, y: n.y, label: '전원 장치', guide: target });
      out.push({ kind: 'core', x: o.core.x, y: o.core.y, label: '본체', guide: exposed ? target : 'none', dim: !exposed });
      break;
    }
    case 'escort': {
      if (o.failed || o.arrived) break;
      const v = o.vehicle;
      out.push({ kind: 'vehicle', x: v.x, y: v.y, label: v.halt ? '차량 멈춤' : '차량', guide: target, urgent: v.halt !== null });
      let next = true;
      for (const b of o.blocks) {
        if (b.done) continue;
        out.push({ kind: 'block', x: b.x, y: b.y, label: '막힌 길', guide: next && !ex ? 'side' : 'none' });
        next = false;
      }
      const g = escortGoal(o);
      out.push({ kind: 'goal', x: g.x, y: g.y, label: '도착 지점', guide: 'none' });
      break;
    }
    case 'covert':
      out.push(...covertMarkers(state, o, target));
      break;
    case 'defend': {
      // 큰 화살표는 지금 지킬 장치 하나, 같은 막의 다른 장치는 작은 화살표
      const now = urgentDevice(state, o);
      for (const d of o.devices) {
        if (d.hp <= 0) continue;
        const role: GuideRole = d === now ? target : d.act === o.act ? 'side' : 'none';
        out.push({ kind: 'device', x: d.x, y: d.y, label: d.name, guide: role, dim: d.act > o.act });
      }
      for (const b of o.breaches) if (b.state === 'open' || b.state === 'warning') out.push({ kind: 'breach', x: b.x, y: b.y, label: '침입 지점', guide: 'none', urgent: b.state === 'warning' });
      if (o.leader?.alive) out.push({ kind: 'boss', x: o.leader.x, y: o.leader.y, label: '침공 대장', guide: 'side' });
      break;
    }
    case 'raid':
      if (o.leader) {
        // 미니맵의 지휘 개체 표식(fieldMarkers)과 겹치지 않게 여기서만 낸다
        if (!o.leaderDown) out.push({ kind: 'commander', x: o.leader.x, y: o.leader.y, label: ELITE_NAME, guide: target });
      } else if (o.hatch && !o.hatch.done) out.push({ kind: 'node', x: o.hatch.x, y: o.hatch.y, label: '출입구', guide: target });
      else for (const c of o.consoles) if (!c.done) out.push({ kind: 'node', x: c.x, y: c.y, label: '제어반', guide: target });
      break;
    default:
      assertNever(o);
  }
  if (ex) out.push({ kind: 'evac', x: ex.x, y: ex.y, label: ex.cause === 'abort' ? '철수' : '후송 지점', guide: 'target' });
  const boss = state.boss;
  if (boss?.alive) out.push({ kind: 'boss', x: boss.x, y: boss.y, label: bossName(state), guide: bossRole });
  // 공생 겔 통: 목표가 아니라 고르는 것이므로 큰 화살표를 차지하지 않는다. 이름표에 남은 시간이 함께 나온다
  for (const c of state.gel?.cans ?? []) {
    if (!gelWaiting(c)) continue;
    const sec = Math.ceil(c.left * state.balance.run.fixedDt);
    out.push({ kind: 'gel', x: c.x, y: c.y, label: `겔 ${sec}초`, guide: 'side', urgent: sec <= 10 });
  }
  // 보급 상자와 폭격 요청 무전기 (19 문서 5.2절): 목표가 아니라 덤이므로 작은 화살표다. 나머지 물건은 미니맵에만 나온다
  const supply = state.shift?.supply;
  for (const d of supply?.drops ?? []) out.push({ kind: 'crate', x: d.x, y: d.y, label: SUPPLIES.airdrop.name, guide: 'side' });
  for (const i of supply?.items ?? []) if (i.kind === 'radio') out.push({ kind: 'radio', x: i.x, y: i.y, label: SUPPLIES.radio.name, guide: 'side' });
  for (const s of state.squad) if (s.state === 'downed') out.push({ kind: 'downed', x: s.x, y: s.y, label: s.nickname ?? s.name, guide: 'side', urgent: !s.stabilized });
  return out;
}

/** 비밀 작전 (계획 12 의 4절): 숨은 요원 → 신호기, 중계 장치, 본부의 다음 방 */
function covertMarkers(state: RunState, o: CovertObjectiveState, target: GuideRole): MapMarker[] {
  if (o.failed || o.done) return [];
  if (o.mode === 'extract') {
    const points: MapMarker[] = o.points.filter((p) => !p.done).map((p) => ({ kind: 'beacon', x: p.x, y: p.y, label: '신호기', guide: o.hideout ? 'none' : target, dim: o.hideout !== null }));
    return o.hideout ? [{ kind: 'agent', x: o.hideout.x, y: o.hideout.y, label: COVERT_AGENT_NAME, guide: target, urgent: true }, ...points] : points;
  }
  if (o.mode === 'defend') {
    const r = activeRelay(o);
    return r ? [{ kind: 'node', x: r.x, y: r.y, label: '중계 장치', guide: target, urgent: r.ticks > 0 }] : [];
  }
  if (o.stage === 0) return (state.rival?.beacons ?? []).filter((b) => b.on).map((b) => ({ kind: 'beacon', x: b.x, y: b.y, label: '신호기', guide: target }));
  if (o.stage <= 2) return [{ kind: 'goal', x: o.room.x, y: o.room.y, label: '기록실', guide: target }];
  const chief = state.enemies.find((e) => e.id === o.chiefId && e.alive);
  return [chief ? { kind: 'chief', x: chief.x, y: chief.y, label: MARKER_NAMES.chief, guide: target } : { kind: 'goal', x: o.hall.x, y: o.hall.y, label: '수신실', guide: target }];
}

/**
 * 미니맵에만 나오는 것: 지휘 개체와 바닥의 전리품. 적 목록을 훑으므로 미니맵 주기로만 부른다.
 * 야간 작전에서는 시야 안의 것만 준다 (어둠 속을 미니맵으로 들여다보지 못하게)
 */
export function fieldMarkers(state: RunState): MapMarker[] {
  const out: MapMarker[] = [];
  const p = state.player;
  const v = state.chapter.visibility;
  const seen = (x: number, y: number): boolean => v === undefined || (x - p.x) ** 2 + (y - p.y) ** 2 <= v * v;
  for (const d of state.loot.drops) {
    const kind = d.alive && seen(d.x, d.y) ? lootKindOf(d.key) : null;
    if (kind) out.push({ kind: 'loot', x: d.x, y: d.y, label: MARKER_NAMES.loot, guide: 'none', color: LOOT_COLORS[kind] });
  }
  for (const i of state.shift?.supply.items ?? []) if (i.kind !== 'radio' && seen(i.x, i.y)) out.push({ kind: 'supply', x: i.x, y: i.y, label: SUPPLIES[i.kind].name, guide: 'none' });
  for (const q of state.shift?.supply.props ?? []) if (seen(q.x, q.y)) out.push({ kind: 'prop', x: q.x, y: q.y, label: MARKER_NAMES.prop, guide: 'none' });
  const leader = state.objective.kind === 'raid' ? state.objective.leader : null;
  for (const e of state.enemies) {
    if (e.alive && e.commander && e !== leader && seen(e.x, e.y)) out.push({ kind: 'commander', x: e.x, y: e.y, label: MARKER_NAMES.commander, guide: 'none' });
  }
  return out;
}

/** 지금 갈 곳: target 가운데 분대 중심에서 가장 가까운 것 */
export function nearestTarget(markers: readonly MapMarker[], x: number, y: number): MapMarker | null {
  let best: MapMarker | null = null;
  let bd = Infinity;
  for (const m of markers) {
    if (m.guide !== 'target') continue;
    const d = (m.x - x) ** 2 + (m.y - y) ** 2;
    if (d < bd) {
      bd = d;
      best = m;
    }
  }
  return best;
}

/** 월드 단위 → 화면에 적는 미터 [잠정]: 10 단위 = 1m, 5m 단위로 반올림해 숫자가 떨리지 않게 한다 */
export function metersText(worldDist: number): string {
  return `${Math.max(5, Math.round(worldDist / 50) * 5)}m`;
}
