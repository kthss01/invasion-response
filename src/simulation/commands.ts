// 플레이어 명령 (결정적 입력). 앱은 명령을 큐에 넣기만 하고, 시뮬레이션이 다음 틱 시작에 적용한다.
// 같은 시드 + 같은 (틱, 명령) 기록이면 같은 결과가 나온다: commandLog 를 그대로 다시 넣으면 리플레이된다.
// 이동 입력(moveX·moveY)은 누름 상태라 여기 넣지 않는다(setMoveInput).
import { requestAbort } from './objectives';
import { useItem } from './items';
import { orderReload } from './reload';
import { callSupport } from './squadSkill';
import type { RunState } from './state';

export type RunCommand =
  /** 탈출(철수) 요청: 수송기 호출 (분대 설계 12.1) */
  | { type: 'requestExtraction' }
  /** 분대 장전 (결정 73, 12.12): 탄이 줄어든 대원이 적은 순서로 차례차례 장전한다 */
  | { type: 'reload' }
  /** 본부 지원 부르기 (결정 108, squadSkill.ts): 준비된 분대 스킬을 먼저 부른다 */
  | { type: 'callSupport' }
  /**
   * 소형 장비 사용 (12.4). soldier = 대원 id, slot = 소형 장비 칸(0부터).
   * target = 투척 지점(월드 좌표). null 이면 자동(투척형은 가장 밀집한 적, 구급 키트는 가장 위급한 아군).
   */
  | { type: 'useItem'; soldier: string; slot: number; target: { x: number; y: number } | null };

/** 명령을 큐에 넣는다. 런이 끝났으면 무시한다 */
export function queueCommand(state: RunState, cmd: RunCommand): void {
  if (state.outcome) return;
  state.commands.push(cmd);
}

/** 큐의 명령을 순서대로 적용하고 기록한다. step() 이 틱 시작에 부른다 */
export function applyCommands(state: RunState): void {
  if (state.commands.length === 0) return;
  const list = state.commands;
  state.commands = [];
  for (const cmd of list) {
    state.commandLog.push({ tick: state.tick, cmd });
    switch (cmd.type) {
      case 'requestExtraction':
        requestAbort(state);
        break;
      case 'reload':
        orderReload(state);
        break;
      case 'callSupport':
        callSupport(state);
        break;
      case 'useItem': {
        const s = state.squad.find((m) => m.id === cmd.soldier);
        if (s) useItem(state, s, cmd.slot, cmd.target);
        break;
      }
    }
  }
}
