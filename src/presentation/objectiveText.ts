// 작전 목표의 HUD·디브리핑 문구를 상태에서 계산한다. DOM·Canvas 를 쓰지 않는 순수 함수라 테스트할 수 있다.
import { withJosa } from '../core/josa';
import { CHAPTER_ENEMY_NAMES, CIVILIAN_NAME, ELITE_NAME } from '../content/campaignText';
import type { ObjectiveLoot } from '../content/chapters';
import type { CommandOrderId } from '../content/commandOrders';
import { ENEMY_NAMES, LOOT_NAMES, RANK_NAMES } from '../content/content';
import type { GameEvent, Outcome, RunState } from '../simulation/state';
import { covertLine, covertReason } from './covertText';
import type { DefendObjectiveState } from '../simulation/defend';
import { garrisonCounts } from '../simulation/garrison';
import { coreExposed } from '../simulation/defuse';
import { anyActiveWithin, holdFrac } from '../simulation/holdPoint';
import { dropshipEta, dropshipWaitLeft } from '../simulation/dropship';
import { evacReady, evacRescue, objectiveAchieved, type RecoverObjectiveState, type RescueObjectiveState } from '../simulation/objectives';

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 작전 보스 이름: 챕터 보스 행동이 있으면 그 이름(2부 작전은 지금 보스), 없으면 선봉 돌파체 */
export function bossName(state: RunState): string {
  const role = state.boss?.role ?? state.chapter.boss.profile;
  return (role && CHAPTER_ENEMY_NAMES[role]) || ENEMY_NAMES.boss;
}

/** HUD 목표 한 줄. progress 는 0~1 (없으면 막대를 숨긴다). */
export interface ObjectiveLine {
  text: string;
  progress: number | null;
}

/** 수송기 상태 문구 (분대 설계 12.1). 수송기가 없으면 null */
export function dropshipLine(state: RunState): string | null {
  const ship = state.dropship;
  if (!ship) return null;
  switch (ship.phase) {
    case 'inbound':
      return `착륙 지점으로 · 수송기 도착 ${formatClock(Math.ceil(dropshipEta(state)))}`;
    case 'landed':
      return `탑승! 이륙까지 ${Math.ceil(dropshipWaitLeft(state))}초`;
    default:
      return '수송기 이륙';
  }
}

/** 일반 구조 작전: 찾은 인원, 태운 인원, 지금 떠나도 되는지를 한 줄로 */
function evacLine(state: RunState, o: RescueObjectiveState, ship: string | null): ObjectiveLine {
  const d = o.def;
  const waiting = o.civilians.filter((c) => c.state === 'waiting').length;
  const alive = o.civilians.filter((c) => c.state !== 'dead').length;
  if (o.failed) return { text: `구조 실패: ${CIVILIAN_NAME} 생존 ${alive} / 필요 ${d.required}`, progress: null };
  const phase = state.dropship?.phase;
  if (phase === 'landed' || phase === 'departing' || phase === 'gone') {
    return { text: `${CIVILIAN_NAME} 탑승 ${o.boarded.length} / ${d.civilians} — ${ship}`, progress: o.boarded.length / d.civilians };
  }
  const left = alive < d.civilians ? ` · 생존 ${alive}` : '';
  if (ship) return { text: `${CIVILIAN_NAME} ${o.following}명 호위${left} — ${ship}`, progress: o.following / d.civilians };
  const freeing = o.civilians.find((c) => c.state === 'waiting' && c.freeTicks > 0);
  const tail = evacReady(o) ? `남은 신호 ${waiting} · X로 지금 떠날 수 있다` : freeing ? '곁에 머물러 꺼내는 중' : `성공까지 ${d.required - o.following}명 더`;
  return { text: `목표: ${CIVILIAN_NAME} 구조 ${o.following} / ${d.civilians}${left} — ${tail}`, progress: o.following / d.civilians };
}

/** 탈출 요청이 지금 무엇을 뜻하는지. 구조 작전에서 필요 인원이 모였으면 철수가 아니라 그 인원만 태우고 떠나기다 */
export function extractLabel(state: RunState): { label: string; confirm: string; title: string } {
  const evac = evacRescue(state);
  if (evac && evacReady(evac)) {
    const n = evac.following;
    return {
      label: `${n}명 태우고 떠나기`,
      confirm: '떠나기 확인: X 다시',
      title: `수송기가 30초 뒤 착륙 지점에 온다. 지금 데리고 있는 ${CIVILIAN_NAME} ${n}명만 태우고 떠난다. 남은 신호는 포기한다. 한 번 더 눌러 확인.`,
    };
  }
  return {
    label: '탈출 요청',
    confirm: '탈출 확인: X 다시',
    title: '탈출 요청: 수송기가 30초 뒤 착륙 지점에 온다. 목표 전이면 철수(작전 실패, 확보 전리품만). 한 번 더 눌러 확인.',
  };
}

/** 기지 방어전: 지금 막에서 할 일과 지휘실 장치 상태 */
function defendLine(state: RunState, o: DefendObjectiveState): ObjectiveLine {
  const key = o.devices.find((d) => d.key)!;
  const keyText = `지휘실 ${Math.ceil((key.hp / key.maxHp) * 100)}%`;
  if (o.held) return { text: '방어 성공', progress: 1 };
  if (o.fallen) return { text: '지휘실 함락', progress: 0 };
  const act = o.def.acts[o.act];
  // 구역 지도가 없는 방 하나짜리에서는 남은 아군을 여기에 적는다
  const allies = state.garrison ? ` · 아군 ${garrisonCounts(state).reduce((n, g) => n + g.active, 0)}명` : '';
  if (!o.def.leader) return { text: `목표: 지휘실 장치를 ${formatClock(Math.ceil(act.to - state.time))} 더 지켜라 — ${keyText}${allies}`, progress: state.time / act.to };
  if (state.time < act.from) return { text: `숨 고르기 — ${formatClock(Math.ceil(act.from - state.time))} 뒤 ${act.name} 침입. 이동하라`, progress: null };
  if (o.act < o.def.acts.length - 1) return { text: `목표: ${act.name} 방어 — 다음 막까지 ${formatClock(Math.ceil(act.to - state.time))} · ${keyText}`, progress: (state.time - act.from) / (act.to - act.from) };
  if (!o.leader) return { text: `목표: 지휘실 사수 — 침공 대장까지 ${formatClock(Math.ceil(o.def.leader.time - state.time))} · ${keyText}`, progress: key.hp / key.maxHp };
  return { text: `목표: 침공 대장 제거 · ${keyText}`, progress: 1 - o.leader.hp / o.leader.maxHp };
}

/** 전리품 한 마디. 목표 한 줄에 들어가야 하므로 합금은 짧게 쓴다: "합금 +4" */
export function lootText(g: ObjectiveLoot): string {
  return `${g.key === 'alloy' ? '합금' : LOOT_NAMES[g.key]} +${g.amount}`;
}

/** 필요한 만큼 주운 뒤에도 남은 조각이 있으면 덧붙이는 말 */
function spareText(o: RecoverObjectiveState): string {
  const left = o.debris.length - o.collected;
  return left > 0 && o.def.extra ? ` · 남은 조각 ${left} (하나마다 ${lootText(o.def.extra)})` : '';
}

/** 철수하면 어떻게 되는가. 회수 작전에서 조각을 다 모았으면 도착 시각까지 버티고 떠날 때 성공이다 */
function abortNote(state: RunState): string {
  const o = state.objective;
  if (o.kind !== 'recover' || o.collected < o.need) return '작전 실패';
  return `${formatClock(o.extractionOpenTick * state.balance.run.fixedDt)} 전에 떠나면 작전 실패`;
}

export function objectiveLine(state: RunState): ObjectiveLine {
  const o = state.objective;
  const ship = dropshipLine(state);
  // 철수(탈출 요청)나 시간 초과로 온 수송기면 목표보다 그 안내가 먼저다. 그사이 목표를 이루면 성공이므로 평소의 목표 줄로 돌아간다
  const achieved = objectiveAchieved(state);
  if (state.dropship?.cause === 'abort' && ship && !achieved) return { text: `철수: ${ship} (${abortNote(state)})`, progress: null };
  if (state.dropship?.cause === 'timeout' && ship && !achieved) return { text: `시간 초과: ${ship}`, progress: null };
  if (state.extraction?.cause === 'abort' && !achieved) return { text: '철수: 후송 지점으로 이동 (작전 실패, 대원 귀환)', progress: null };
  switch (o.kind) {
    case 'defend':
      return defendLine(state, o);
    case 'survive': {
      const boss = state.boss;
      const name = bossName(state);
      if (!boss) return { text: `목표: ${name} 제거 — ${formatClock(state.balance.run.bossTime)} 출현 예상`, progress: null };
      if (boss.alive) {
        const ward = boss.ai && boss.ai.wardLeft > 0 ? ' · 흰빛 막 — 사격 무효' : '';
        const link = (boss.linkCount ?? 0) > 0 ? ` · 연결 ${boss.linkCount} — 연결체를 끊어라` : '';
        return { text: `목표: ${name} 제거${ward}${link}`, progress: 1 - boss.hp / boss.maxHp };
      }
      // 2부 연속 작전: 주재체가 쓰러지고 근원체가 오는 중
      if (state.chapterRun.stageTick >= 0) return { text: '1부 돌파 — 근원 반응 급증. 대비하라', progress: null };
      return { text: `목표 달성: ${name} 제거 — ${ship ?? '후송 지점으로 이동'}`, progress: 1 };
    }
    case 'rescue': {
      const d = o.def;
      if (d.evac) return evacLine(state, o, ship);
      const alive = o.civilians.filter((c) => c.state !== 'dead').length;
      if (o.failed) return { text: `구조 실패: ${CIVILIAN_NAME} 생존 ${alive} / 필요 ${d.required}`, progress: null };
      const boss = state.chapter.boss.enabled && !state.bossDefeated ? ` · ${bossName(state)} 제거` : '';
      if (!o.achieved) return { text: `목표: ${CIVILIAN_NAME} 구조 ${o.following} / ${d.required} (생존 ${alive})${boss}`, progress: Math.min(1, o.following / d.required) };
      return { text: `목표 달성: ${CIVILIAN_NAME} ${o.following}명 호위 — ${ship ?? '후송 지점으로 이동'}`, progress: 1 };
    }
    case 'destroy': {
      const total = o.structures.length || o.def.structures;
      if (o.destroyed < total) return { text: `목표: 거점 구조물 파괴 ${o.destroyed} / ${total}`, progress: o.destroyed / total };
      return { text: `목표 달성: 거점 구조물 파괴 — ${ship ?? '후송 지점으로 이동'}`, progress: 1 };
    }
    case 'defuse': {
      if (o.core.done) return { text: `목표 달성: 확산기 정지 — ${ship ?? '후송 지점으로 이동'}`, progress: 1 };
      const left = `확산까지 ${formatClock(Math.ceil(o.leftTicks * state.balance.run.fixedDt))}`;
      if (coreExposed(o)) return { text: `목표: 확산기 본체 곁에서 정지 — ${left}`, progress: holdFrac(o.core) };
      return { text: `목표: 전원 장치 차단 ${o.cut} / ${o.def.required} — ${left}`, progress: o.cut / o.def.required };
    }
    case 'escort': {
      const v = o.vehicle;
      if (o.arrived) return { text: `목표 달성: 차량 도착 — ${ship ?? '후송 지점으로 이동'}`, progress: 1 };
      const hp = `차량 ${Math.ceil((v.hp / v.maxHp) * 100)}%`;
      const why = v.halt === 'squad' ? ' · 멈춤: 차량 곁으로' : v.halt === 'block' ? ' · 멈춤: 막힌 길을 치워라' : '';
      return { text: `목표: 차량 호송 — ${hp}${why}`, progress: v.traveled / o.def.distance };
    }
    case 'covert':
      return covertLine(state, o, ship);
    case 'raid': {
      if (o.leaderDown) return { text: `목표 달성: ${ELITE_NAME} 제거 — ${ship ?? '착륙장으로 이동'}`, progress: 1 };
      if (o.leader) {
        const e = o.leader;
        const shield = e.elite && e.elite.shield > 0 ? ` · 보호막 ${Math.ceil(e.elite.shield)}` : '';
        return { text: `목표: 조종실의 ${ELITE_NAME} 제거${shield}`, progress: 1 - e.hp / e.maxHp };
      }
      if (o.hatch && !o.hatch.done) return { text: '목표: 경비를 뚫고 출입구 곁에 머물러 문 열기', progress: holdFrac(o.hatch) };
      return { text: `목표: 제어반을 꺼 조종실 격문 열기 ${o.cut} / ${o.consoles.length}`, progress: o.consoles.reduce((n, c) => n + holdFrac(c), 0) / o.consoles.length };
    }
    case 'recover': {
      if (o.collected < o.need) return { text: `목표: 조각 회수 ${o.collected} / ${o.need}`, progress: o.collected / o.need };
      if (o.extracted) return { text: '목표 달성: 탈출 완료', progress: 1 };
      const spare = spareText(o);
      if (!o.extractionOpen) {
        const left = o.extractionOpenTick * state.balance.run.fixedDt - state.time;
        return { text: `목표: 수송기 도착 대기 — ${formatClock(Math.ceil(left))}${spare}`, progress: 1 };
      }
      return { text: `목표: ${ship ?? '후송 지점으로 이동'}${spare}`, progress: 1 };
    }
    case 'capture': {
      const t = o.target;
      if (!t) {
        const left = o.spawnTick * state.balance.run.fixedDt - state.time;
        return { text: `목표: ${ELITE_NAME} 출현 대기 — ${formatClock(Math.ceil(left))}`, progress: null };
      }
      if (!o.suppressed) {
        const el = t.elite;
        const shield = el && el.shieldMax > 0 ? ` · 보호막 ${Math.ceil(el.shield)}` : '';
        // 제압 임계값까지 깎은 비율
        const span = t.maxHp - t.captureHp;
        const done = span > 0 ? (t.maxHp - t.hp) / span : 0;
        return { text: `목표: ${ELITE_NAME} 무력화 — 마음껏 쏴라${shield}`, progress: Math.min(1, Math.max(0, done)) };
      }
      const secs = (o.holdTicks * state.balance.run.fixedDt).toFixed(1);
      const need = (o.holdTicksRequired * state.balance.run.fixedDt).toFixed(0);
      if (!o.captured) {
        // 곁을 떠나도 쌓인 시간은 남는다. 떨어져 있을 때만 그 사실을 알린다
        const near = anyActiveWithin(state, t.x, t.y, o.def.holdRadius);
        const tail = near ? '' : ' · 멈춤: 원 안으로 (쌓인 시간은 남는다)';
        return { text: `목표: ${ELITE_NAME} 곁에서 확보 ${secs} / ${need}초${tail}`, progress: o.holdTicks / o.holdTicksRequired };
      }
      return { text: `목표 달성: ${ELITE_NAME} 확보 — ${ship ?? '후송 지점으로 이동'}`, progress: 1 };
    }
  }
}

/** 남은 제한 시간 문구 */
export function timeLeftText(state: RunState): string {
  return `남은 시간 ${formatClock(state.balance.run.timeLimit - state.time)}`;
}

/** 목표 관련 이벤트를 짧은 알림 문구로 바꾼다(무전 배너에 함께 쓴다). 해당 없으면 null. */
export function eventNotice(ev: GameEvent): string | null {
  switch (ev.type) {
    case 'radio':
      return ev.text;
    case 'debrisCollected':
      // 필요한 만큼 줍는 동안은 목표 줄이 센다. 넘겨 주운 조각만 따로 알린다
      if (ev.bonus) return `조각을 모두 거뒀다${ev.extra ? ` — ${lootText(ev.extra)}` : ''}, ${lootText(ev.bonus)}.`;
      return ev.extra ? `추가 조각 확보 — ${lootText(ev.extra)}.` : null;
    case 'extractionOpen':
      return '조각 회수 완료. 후송 지점이 열렸다 — 표시된 지점으로 이동하라.';
    case 'extractionCalled':
      if (ev.cause === 'abort') return '철수 승인. 수송기를 보낸다 — 쓰러진 대원을 업고 착륙 지점으로. 두고 가면 전사한다.';
      if (ev.cause === 'timeout') return '작전 시간 초과. 수송기가 착륙 지점으로 온다 — 타지 못한 대원은 남는다.';
      return '목표 달성. 수송기 출발 — 쓰러진 대원을 업고 착륙 지점으로 이동하라.';
    case 'soldierLeftBehind':
      return ev.downed ? '쓰러진 대원을 두고 떠났다.' : '대원이 수송기를 놓쳤다. 실종 처리.';
    case 'civilianBoarded':
      return `${CIVILIAN_NAME} 탑승 — ${ev.boarded}명째.`;
    case 'civiliansLeft':
      return `${CIVILIAN_NAME} ${ev.count}명을 두고 떠났다.`;
    case 'itemFailed':
      return null;
    case 'soldierDowned':
      return '대원이 쓰러졌다. 출혈 시간 안에 업어서 데려가라.';
    case 'soldierKilled':
      return '대원을 잃었다.';
    case 'eliteSpawned':
      return `${ELITE_NAME} 출현. 보호막을 벗기고 무력화하라. 쓰러지기 직전에 멈추니 마음껏 쏴라.`;
    case 'shieldBroken':
      return `${ELITE_NAME}의 보호막 붕괴. 지금이다.`;
    case 'eliteSuppressed':
      return `${ELITE_NAME} 무력화. 원 안에서 확보하라. 밀리면 물러났다 돌아와도 된다.`;
    case 'hordeShock':
      // 보호막 붕괴·무력화는 위의 알림이 이미 말한다
      return ev.cause === 'wound' ? '놈이 비틀거린다. 둘레의 적이 밀려났다 — 지금 몰아쳐라.' : null;
    case 'nodeCut':
      return ev.remaining > 0 ? `전원 장치 차단. ${ev.addSec}초를 벌었다. ${ev.remaining}곳 남았다.` : '본체의 보호막이 사라졌다. 본체를 멈춰라.';
    case 'hatchOpened':
      return '출입구가 열렸다. 선체 안으로 들어가라.';
    case 'consoleCut':
      return ev.remaining > 0 ? `제어반 정지. ${ev.remaining}곳 남았다.` : '제어반이 꺼졌다. 조종실 격문이 열린다.';
    case 'leaderSpawned':
      return `조종실에 ${ELITE_NAME}가 기다린다. 들어가서 쓰러뜨려라.`;
    case 'leaderDown':
      return `${ELITE_NAME} 제거. 들어온 길로 착륙장까지 빠져나가라.`;
    case 'blockCleared':
      return ev.remaining > 0 ? `길을 치웠다. 막힌 곳 ${ev.remaining}곳.` : '길이 모두 열렸다.';
    case 'vehicleArrived':
      return '차량이 도착했다.';
    case 'breachWarning':
      return '침입 예고 — 벽 너머에서 소리가 난다.';
    case 'allyArrived':
      return `${ev.name} ${ev.count}명이 도착했다.`;
    case 'allyGroupLost':
      return `${withJosa(ev.name, '이')} 모두 쓰러졌다. 곁에 머물면 일으킬 수 있다.`;
    case 'deviceLost':
      return ev.key ? '지휘실이 함락됐다.' : `${ev.name} 상실 — 적이 더 몰려온다.`;
    case 'coreStopped':
      return '확산기 정지.';
    case 'dataTaken':
      return ev.remaining > 0 ? `확보했다. ${ev.remaining}곳 남았다.` : null; // 마지막은 무전이 알린다
    default:
      return null;
  }
}

/** 명령을 내리는 장교의 짧은 무전 (18 문서 4.2). 명령마다 말이 다르다 [잠정] */
const ORDER_SHOUT: Readonly<Record<CommandOrderId, string>> = {
  order_charge: '전원, 돌격 앞으로!',
  order_fire: '전탄 발사! 아끼지 마라!',
  order_focus: '표적 지시. 저놈부터 잡는다!',
  order_hold: '버텨라! 아무도 쓰러지지 않는다!',
  order_cover: '내 뒤로! 내가 받아 낸다!',
  order_link: '정신 연결. 내 눈으로 겨눠라.',
  order_advance: '엄호 전진! 서로 봐주며 움직여!',
  order_barrage: '화력 요청! 머리 숙여!',
  order_fortify: '여기에 진지를 세운다!',
};

/**
 * 지휘 명령과 지휘 승계의 무전 글. 이름이 있어야 해서 상태와 함께 읽는다 (eventNotice 는 이벤트만 본다).
 * 지휘관이 쓰러진 순간은 '대원이 쓰러졌다' 알림이 이미 말하므로, 여기서는 지휘가 넘어가는 순간을 알린다.
 */
export function commandRadio(state: RunState, events: readonly GameEvent[]): string[] {
  const out: string[] = [];
  const who = (index: number): string => {
    const m = state.squad[index];
    return m ? `${m.name} ${RANK_NAMES[m.rank]}` : '대원';
  };
  for (const ev of events) {
    if (ev.type === 'commandOrder') out.push(`${who(ev.index)}: ${ORDER_SHOUT[ev.id]}`);
    else if (ev.type === 'commandHandover') {
      if (ev.to < 0) out.push('지휘 공백 — 지휘를 이어받을 대원이 없다. 명령이 끊긴다.');
      else if (ev.back) out.push(`분대장 복귀 — ${withJosa(who(ev.to), '이')} 다시 지휘한다.`);
      else out.push(`지휘 공백 — ${withJosa(who(ev.to), '이')} 지휘를 넘겨받는다.`);
    }
  }
  return out;
}

/** 디브리핑 사유 한 줄 */
export function outcomeReason(state: RunState, outcome: Outcome): string {
  if (outcome.result === 'victory') {
    switch (outcome.reason) {
      case 'boss':
        return `${withJosa(bossName(state), '을')} 제거했다.`;
      case 'rescued':
        if (state.objective.kind === 'rescue' && state.objective.def.evac) {
          return `${CIVILIAN_NAME} ${state.objective.civilians.length}명 중 ${state.objective.boarded.length}명을 수송기에 태웠다.`;
        }
        return `${CIVILIAN_NAME}을 구해 후송했다.`;
      case 'destroyed':
        return '거점 구조물을 모두 파괴했다.';
      case 'held':
        return state.objective.kind === 'defend' && state.objective.def.leader ? '침공 대장을 쓰러뜨리고 기지를 지켰다.' : '지휘실을 끝까지 지켰다.';
      case 'raided':
        return `비행체의 ${ELITE_NAME}를 쓰러뜨렸다.`;
      case 'delivered':
        return '차량을 도착 지점까지 지켰다.';
      case 'covert':
        return state.objective.kind === 'covert' ? covertReason(state, state.objective) : '비밀 작전을 마쳤다.';
      case 'defused':
        return '확산기를 멈췄다.';
      case 'extracted':
        if (state.objective.kind === 'recover' && state.objective.collected < state.objective.debris.length) {
          return `조각 ${state.objective.debris.length}개 중 ${state.objective.collected}개를 회수해 돌아왔다.`;
        }
        return '조각을 모두 회수해 돌아왔다.';
      case 'captured':
        return `${ELITE_NAME}를 산 채로 확보했다.`;
    }
  }
  if (outcome.reason === 'overrun') return '지휘실이 함락됐다.';
  if (outcome.reason === 'death') return '분대가 전멸했다. 쓰러진 대원은 모두 전사했다.';
  const evac = evacRescue(state);
  if (evac && evac.boarded.length < evac.def.required) {
    return `${CIVILIAN_NAME}을 충분히 태우지 못하고 떠났다. 태운 인원 ${evac.boarded.length} / 필요 ${evac.def.required}.`;
  }
  if (outcome.reason === 'aborted') return '목표를 달성하지 못하고 수송기로 철수했다.';
  return `제한 시간 ${formatClock(state.balance.run.timeLimit)} 안에 목표를 달성하지 못했다. 수송기에 탄 대원만 귀환했다.`;
}
