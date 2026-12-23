// 수석 응답자 (계획 12 의 4.5): 등에 진 큰 신호기를 켰다 껐다 한다. 켜면 무리가 몰려오고 본인은 단단해진다. 끄면 직접 싸운다.
import { RIVAL, RIVAL_STATS } from '../../content/rival';
import { nearestActiveSoldier } from '../squad';
import type { Enemy, RunState } from '../state';
import { bigTelegraphs, fireRocket } from './branches';
import type { RivalCell, RivalRun } from './cell';
import { pinned, startAim } from './fire';

/** 이번 틱에 멈춰 있어야 하면 true */
export function updateChief(state: RunState, run: RivalRun, cell: RivalCell, e: Enemy, dt: number): boolean {
  const a = e.rival!;
  const g = RIVAL.chief;
  if (cell.phase !== 'engage') return false;
  if (run.hackLeft > 0) return false;
  a.rocket -= dt;
  a.cool -= dt;
  if (a.cool <= 0) {
    a.channel = !a.channel;
    a.cool = a.channel ? g.channelSec : g.fightSec;
    a.timer = 0;
    state.events.push({ type: 'bossAction', role: 'rival_chief', action: a.channel ? 'summon' : 'phase', x: e.x, y: e.y });
  }
  if (a.channel) return true;
  const t = nearestActiveSoldier(state, e.x, e.y);
  if (!t || pinned(e) || a.timer < g.attackGap || bigTelegraphs(state) >= RIVAL.maxBigTelegraphs) return false;
  if (Math.hypot(t.x - e.x, t.y - e.y) > RIVAL_STATS.chief.fireRange) return false;
  if (a.rocket <= 0) {
    fireRocket(state, e, t);
    a.rocket = RIVAL.rocket.interval / 2;
    a.timer = 0;
    return false;
  }
  startAim(state, e, t, 'suppress');
  return true;
}

/** 받는 피해 배율: 신호기를 켠 수석 응답자는 피해를 덜 받는다 */
export function rivalDamageTakenMul(e: Enemy): number {
  return e.rival?.channel ? RIVAL.chief.channelDamageMul : 1;
}
