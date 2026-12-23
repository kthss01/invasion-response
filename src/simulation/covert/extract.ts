// 자료 빼내기 (계획 12 의 4.2): 숨은 요원과 합류 → 신호기 두 곳에서 자료를 뺀다 → 탈출할 때 마지막 조가 요원을 노린다.
import { COVERT } from '../../content/covertMissions';
import { distSq } from '../../core/math';
import { dropshipEta } from '../dropship';
import { requestAbort } from '../objectives';
import { addBeacon } from '../rival/beacon';
import { callCell, rivalRun } from '../rival/cell';
import { RIVAL } from '../../content/rival';
import type { RunState } from '../state';
import { agentAlive, covertAgent, covertRadio, dataTaken, joinAgent, squadNear, type CovertObjectiveState } from './index';

export function updateExtract(state: RunState, o: CovertObjectiveState): void {
  const c = COVERT.extract;
  const run = rivalRun(state);
  // 신호기는 부술 수 없다: 부수면 자료를 뺄 수 없어 진행이 막힌다
  if (run.beacons.length === 0) for (const p of o.points) addBeacon(state, run, p.x, p.y, false);
  if (o.hideout) {
    const h = o.hideout;
    h.leftTicks -= 1;
    if (squadNear(state, h.x, h.y, COVERT.agent.joinRadius)) {
      joinAgent(state, o, h.x, h.y);
      covertRadio(state, '요원: 늦지 않게 왔군요. 신호기로 갑시다.');
    } else if (h.leftTicks <= 0) {
      // 들켰다: 분대 쪽으로 뛰어나오고, 한 조가 뒤를 쫓는다
      const a = joinAgent(state, o, h.x, h.y);
      state.events.push({ type: 'covertAgent', status: 'exposed', x: h.x, y: h.y });
      covertRadio(state, '요원: 들켰다! 그쪽으로 뛴다!');
      callCell(state, { from: h, hunt: a.index });
    }
  }
  const agent = covertAgent(state, o);
  if (!o.failed && !agentAlive(state, o)) {
    o.failed = true;
    state.events.push({ type: 'covertAgent', status: 'lost', x: agent!.x, y: agent!.y });
    covertRadio(state, '관제: 요원을 잃었다. 자료는 포기한다. 철수하라.');
    requestAbort(state);
  }
  if (o.failed) return;
  o.points.forEach((p, i) => {
    if (p.done) return;
    // 처음 다가갈 때 한 조가 온다. 전장에 자리가 없으면 다음 틱에 다시 부른다
    if (!o.alerted[i] && squadNear(state, p.x, p.y, c.alertRadius)) o.alerted[i] = callCell(state, { from: p }) !== null;
    if (!agent) return;
    const speed = agent.state === 'active' ? 2 : agent.state === 'carried' ? 1 : 0;
    if (speed === 0 || distSq(agent.x, agent.y, p.x, p.y) > c.radius * c.radius) return;
    p.ticks += speed;
    if (p.ticks < p.need) return;
    p.done = true;
    run.hackLeft = RIVAL.hackSec;
    state.events.push({ type: 'dataTaken', x: p.x, y: p.y, remaining: o.points.filter((q) => !q.done).length });
  });
  // 마지막 조: 수송기가 내리기 직전에 요원을 노리고 온다
  if (!o.finalCalled && agent && dataTaken(o) && state.dropship && dropshipEta(state) <= c.finalEta) {
    o.finalCalled = callCell(state, { hunt: agent.index }) !== null;
    if (o.finalCalled) covertRadio(state, '관제: 저들이 요원을 노린다. 감싸고 태워라.');
  }
}
