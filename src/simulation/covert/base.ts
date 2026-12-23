// 본부 습격 (계획 12 의 4.5): 바깥 신호기 두 개 → 기록실의 한 조 → 수신실의 정예 조와 수석 응답자.
import { COVERT } from '../../content/covertMissions';
import { placeBeacons } from '../rival/beacon';
import { callCell, cellPresent, orderRetreat, rivalRun } from '../rival/cell';
import type { RunState } from '../state';
import { covertRadio, squadNear, type CovertObjectiveState } from './index';

export function updateBase(state: RunState, o: CovertObjectiveState): void {
  const c = COVERT.base;
  const run = rivalRun(state);
  switch (o.stage) {
    case 0:
      if (run.beacons.length === 0) placeBeacons(state, run, c.beacons, true);
      else if (run.beacons.every((b) => !b.on)) {
        o.stage = 1;
        covertRadio(state, '관제: 바깥이 조용해졌다. 기록실로 들어가라.');
      }
      break;
    case 1:
      if (!squadNear(state, o.room.x, o.room.y, c.alertRadius)) break;
      o.cellId = callCell(state, { branches: c.room, from: o.room })?.id ?? -1;
      if (o.cellId >= 0) o.stage = 2;
      break;
    case 2:
      if (cellPresent(state, o.cellId)) break;
      o.stage = 3;
      state.events.push({ type: 'dataTaken', x: o.room.x, y: o.room.y, remaining: 1 });
      covertRadio(state, '관제: 기록실을 확보했다. 수신실로 가라. 수석 응답자가 거기 있다.');
      break;
    case 3: {
      if (run.cells.length > 0 || !squadNear(state, o.hall.x, o.hall.y, c.alertRadius)) break;
      callCell(state, { branches: c.guard, from: o.hall, steadfast: true, elite: true });
      const chief = callCell(state, { branches: ['chief'], from: o.hall, steadfast: true })!;
      o.chiefId = state.enemies.find((e) => e.rival?.cellId === chief.id)!.id;
      o.stage = 4;
      covertRadio(state, '수석 응답자: 우리는 대답했을 뿐이다. 너희도 듣게 될 것이다.');
      break;
    }
    case 4:
      if (state.enemies.some((e) => e.id === o.chiefId && e.alive)) break;
      o.stage = 5;
      o.done = true;
      orderRetreat(state);
      state.events.push({ type: 'dataTaken', x: o.hall.x, y: o.hall.y, remaining: 0 });
      covertRadio(state, '관제: 수석 응답자가 쓰러졌다. 남은 자들이 흩어진다. 수송기를 보낸다.');
      break;
  }
}
