// 개발·E2E 전용: 목업 상황판으로 지휘소 화면을 띄운다 (검증 훅 __sl.commandMock 에서만 불러온다).
// 7.7 콜백을 목업 상태(mock.ts)에 그대로 잇는다. 메타 통합 때는 이 자리에 캠페인 상태 → CommandViewModel 변환 함수가 들어간다.
// 요격 출격·기지 화면 이동은 기록만 한다(공중전 런·기지 화면 연결은 chapter-system 세션이 app.ts 통합 때 한다).
import { CommandScreen } from './commandScreen';
import { buildVm, createMockCommand, mockAct, mockAdvance, mockLaunchSatellite, type CommandMockState } from './mock';
import type { CommandViewModel } from './model';

export interface CommandMockHandle {
  screen: CommandScreen;
  state: CommandMockState;
  /** 지금 상태의 뷰 모델 (검증용) */
  vm(): CommandViewModel;
  close(): void;
}

export function openCommandMock(host: HTMLElement): CommandMockHandle {
  const state = createMockCommand();
  const refresh = (): void => handle.screen.update(buildVm(state));
  const handle: CommandMockHandle = {
    screen: null as unknown as CommandScreen,
    state,
    vm: () => buildVm(state),
    close: () => handle.screen.hide(),
  };
  handle.screen = new CommandScreen(host, {
    toggleScan: () => {
      if (state.alerts.length > 0) return;
      state.running = !state.running;
      refresh();
    },
    advance: (hours) => {
      mockAdvance(state, hours);
      refresh();
    },
    act: (alertId, actionId) => {
      mockAct(state, alertId, actionId);
      refresh();
    },
    launchSatellite: (regionId) => {
      mockLaunchSatellite(state, regionId);
      refresh();
    },
    openFacility: (id) => {
      state.opened.push(id);
      refresh();
    },
    openResearchReport: (id) => {
      state.opened.push(`report:${id}`);
      refresh();
    },
    // 브리핑 "출격 준비로" (결정 49): 기록만 한다
    openMission: (id) => {
      state.opened.push(`launch:${id}`);
      refresh();
    },
    contact: (id) => {
      state.opened.push(`intercept:${id}`);
      refresh();
    },
    exit: () => {
      state.exits++;
      handle.screen.hide();
    },
  });
  handle.screen.show(buildVm(state));
  return handle;
}
