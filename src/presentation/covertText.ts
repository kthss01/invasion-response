// 비밀 작전 문구 (계획 12 의 4절) [잠정]: 목표 줄, 결과 사유, 요원의 결과
import { COVERT, COVERT_AGENT_NAME, COVERT_AGENT_RESULT } from '../content/covertMissions';
import { covertAgent, covertAgentStatus, dataTaken, type CovertObjectiveState } from '../simulation/covert';
import { activeRelay } from '../simulation/covert/defend';
import { ticksPerSecond, type RunState } from '../simulation/state';

function clock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function covertLine(state: RunState, o: CovertObjectiveState, ship: string | null): { text: string; progress: number | null } {
  const tps = ticksPerSecond(state.balance);
  const out = ship ?? '후송 지점으로 이동';
  if (o.mode === 'extract') {
    if (o.failed) return { text: `${COVERT_AGENT_NAME}을 잃었다 — ${out}`, progress: null };
    if (o.hideout) return { text: `목표: 숨은 ${COVERT_AGENT_NAME}과 합류 — 들킬 때까지 ${clock(o.hideout.leftTicks / tps)}`, progress: null };
    const a = covertAgent(state, o);
    const n = o.points.filter((p) => p.done).length;
    if (dataTaken(o)) return { text: `목표 달성: ${COVERT_AGENT_NAME}을 태워라 — ${out}`, progress: 1 };
    const how = a?.state === 'downed' ? ` · ${COVERT_AGENT_NAME} 쓰러짐 — 업어라` : a?.state === 'carried' ? ' · 업힌 채라 절반 속도' : ` · ${COVERT_AGENT_NAME}이 신호기 곁에`;
    const now = Math.max(...o.points.map((p) => (p.done ? 0 : p.ticks / p.need)));
    return { text: `목표: 자료 빼내기 ${n} / ${o.points.length}${how}`, progress: (n + now) / o.points.length };
  }
  if (o.mode === 'defend') {
    if (o.done) return { text: `목표 달성: 전송 완료 — ${out}`, progress: 1 };
    const r = activeRelay(o);
    if (!r) return { text: `장치를 모두 잃었다 — ${out}`, progress: null };
    const which = r === o.relays[0] ? '중계 장치' : '예비 장치';
    const danger = r.ticks > 0 ? ` · 넘어가기까지 ${((r.need - r.ticks) / tps).toFixed(1)}초` : '';
    return { text: `목표: ${which} 지키기 — ${o.waves} / ${COVERT.defend.cells}번째 조, 남은 시간 ${clock((o.holdUntil - state.tick) / tps)}${danger}`, progress: Math.min(1, state.tick / o.holdUntil) };
  }
  if (o.done) return { text: `목표 달성: 수석 응답자 제압 — ${out}`, progress: 1 };
  if (o.stage === 0) {
    const b = state.rival?.beacons ?? [];
    return { text: `목표: 바깥 신호기 파괴 ${b.filter((x) => !x.on).length} / ${COVERT.base.beacons}`, progress: 0 };
  }
  if (o.stage === 1) return { text: '목표: 기록실로 진입', progress: 0.25 };
  if (o.stage === 2) return { text: '목표: 기록실의 응답회 격퇴', progress: 0.4 };
  if (o.stage === 3) return { text: '목표: 수신실로 진입', progress: 0.55 };
  const chief = state.enemies.find((e) => e.id === o.chiefId);
  const mode = chief?.rival?.channel ? ' · 신호기 켬 — 단단하다, 무리부터' : ' · 신호기 끔 — 지금 쏴라';
  return { text: `목표: 수석 응답자 제압${mode}`, progress: chief ? 1 - chief.hp / chief.maxHp : 0.6 };
}

export function covertReason(state: RunState, o: CovertObjectiveState): string {
  if (o.mode === 'base') return '수석 응답자를 쓰러뜨리고 본부를 무너뜨렸다.';
  const agent = `${COVERT_AGENT_NAME} ${COVERT_AGENT_RESULT[covertAgentStatus(state) ?? 'home']}.`;
  if (o.mode === 'extract') return `자료를 모두 빼냈다. ${agent}`;
  return `자료 전송을 끝까지 지켰다${o.relays[0].lost ? ' (첫 장치는 잃음)' : ''}. ${agent}`;
}
