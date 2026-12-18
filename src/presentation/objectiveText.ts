// 작전 목표의 HUD·디브리핑 문구를 상태에서 계산한다. DOM·Canvas 를 쓰지 않는 순수 함수라 테스트할 수 있다.
import { ELITE_NAME } from '../content/campaignText';
import { ENEMY_NAMES } from '../content/content';
import type { GameEvent, Outcome, RunState } from '../simulation/state';

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** HUD 목표 한 줄. progress 는 0~1 (없으면 막대를 숨긴다). */
export interface ObjectiveLine {
  text: string;
  progress: number | null;
}

export function objectiveLine(state: RunState): ObjectiveLine {
  const o = state.objective;
  // 철수 요청 중이면 목표보다 철수 안내가 먼저다
  if (state.extraction?.cause === 'abort') return { text: '철수: 후송 지점으로 이동 (작전 실패, 대원 귀환)', progress: null };
  switch (o.kind) {
    case 'survive': {
      const boss = state.boss;
      if (!boss) return { text: `목표: ${ENEMY_NAMES.boss} 제거 — ${formatClock(state.balance.run.bossTime)} 출현 예상`, progress: null };
      if (boss.alive) return { text: `목표: ${ENEMY_NAMES.boss} 제거`, progress: 1 - boss.hp / boss.maxHp };
      return { text: `목표 달성: ${ENEMY_NAMES.boss} 제거 — 후송 지점으로 이동`, progress: 1 };
    }
    case 'recover': {
      const total = o.debris.length;
      if (o.collected < total) return { text: `목표: 잔해 회수 ${o.collected} / ${total}`, progress: o.collected / total };
      if (!o.extractionOpen) {
        const left = o.extractionOpenTick * state.balance.run.fixedDt - state.time;
        return { text: `목표: 후송기 도착 대기 — ${formatClock(Math.ceil(left))}`, progress: 1 };
      }
      if (!o.extracted) return { text: '목표: 후송 지점으로 이동', progress: 1 };
      return { text: '목표 달성: 후송 완료', progress: 1 };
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
        return { text: `목표: ${ELITE_NAME} 무력화 (처치 금지)${shield}`, progress: Math.min(1, Math.max(0, done)) };
      }
      const secs = (o.holdTicks * state.balance.run.fixedDt).toFixed(1);
      const need = (o.holdTicksRequired * state.balance.run.fixedDt).toFixed(0);
      if (!o.captured) return { text: `목표: ${ELITE_NAME} 곁에서 확보 ${secs} / ${need}초`, progress: o.holdTicks / o.holdTicksRequired };
      return { text: `목표 달성: ${ELITE_NAME} 확보 — 후송 지점으로 이동`, progress: 1 };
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
    case 'extractionOpen':
      return '잔해 회수 완료. 후송 지점이 열렸다 — 표시된 지점으로 이동하라.';
    case 'extractionCalled':
      return ev.cause === 'abort'
        ? '철수 승인. 후송 지점으로 이동하라 — 쓰러진 대원을 두고 가면 전사한다.'
        : '목표 달성. 후송 지점이 열렸다 — 쓰러진 대원을 업고 표시된 지점으로 이동하라.';
    case 'soldierDowned':
      return '대원이 쓰러졌다. 출혈 시간 안에 업어서 데려가라.';
    case 'soldierKilled':
      return '대원을 잃었다.';
    case 'eliteSpawned':
      return `${ELITE_NAME} 출현. 보호막을 벗기고 무력화하라. 처치하면 안 된다.`;
    case 'shieldBroken':
      return `${ELITE_NAME}의 보호막 붕괴. 지금이다.`;
    case 'eliteSuppressed':
      return `${ELITE_NAME} 무력화. 확보될 때까지 곁을 지켜라.`;
    default:
      return null;
  }
}

/** 디브리핑 사유 한 줄 */
export function outcomeReason(state: RunState, outcome: Outcome): string {
  if (outcome.result === 'victory') {
    switch (outcome.reason) {
      case 'boss':
        return `${ENEMY_NAMES.boss}를 제거했다.`;
      case 'extracted':
        return '잔해를 모두 회수해 후송했다.';
      case 'captured':
        return `${ELITE_NAME}를 산 채로 확보했다.`;
    }
  }
  if (outcome.reason === 'death') return '분대가 전멸했다. 쓰러진 대원은 모두 전사했다.';
  if (outcome.reason === 'aborted') return '목표를 달성하지 못하고 철수했다.';
  return `제한 시간 ${formatClock(state.balance.run.timeLimit)} 안에 목표를 달성하지 못했다. 생존 대원은 강제 후송되었다.`;
}
