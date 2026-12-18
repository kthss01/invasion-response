// 개발·E2E 전용: 목업 캠페인으로 기지 화면을 띄운다 (검증 훅 __sl.baseMock 에서만 불러온다).
// 출격하면 RunLaunch 를 기록만 하고 런은 시작하지 않는다(런 연결은 작업 A가 app.ts 에서 한다).
import type { RunLaunch } from '../../squad/contract';
import { soldierPortrait } from '../sprites';
import { BaseScreen } from './baseScreen';
import { DebriefScreen, buildDebrief } from './debrief';
import { createMockBase, createMockDebrief, mockActions } from './mock';
import type { BaseViewModel } from './model';
import type { BaseRenderOptions } from './view';

export interface BaseMockHandle {
  screen: BaseScreen;
  vm: BaseViewModel;
  launches: RunLaunch[];
  exits: number;
  /** 디브리핑 목업을 띄운다. 복귀를 누르면 기지 화면으로 돌아오고 debriefsDone 이 오른다 */
  debrief(): void;
  debriefsDone: number;
  close(): void;
}

export function openBaseMock(host: HTMLElement, options: BaseRenderOptions = { portrait: soldierPortrait }): BaseMockHandle {
  const vm = createMockBase();
  const handle: BaseMockHandle = {
    screen: null as unknown as BaseScreen,
    vm,
    launches: [],
    exits: 0,
    debriefsDone: 0,
    debrief: () => {
      const d = createMockDebrief(vm);
      handle.screen.hide();
      debrief.show(buildDebrief(d.report, d.mission, d.before, d.after, d.loot), () => {
        handle.debriefsDone++;
        handle.screen.show(vm);
      });
    },
    close: () => {
      handle.screen.hide();
      debrief.hide();
    },
  };
  const debrief = new DebriefScreen(host, options);
  const refresh = (): void => handle.screen.update(vm);
  handle.screen = new BaseScreen(
    host,
    {
      equip: (id, change) => (mockActions.equip(vm, id, change), refresh()),
      promote: (id, ability) => (mockActions.promote(vm, id, ability), refresh()),
      recruit: () => (mockActions.recruit(vm), refresh()),
      craft: (id) => (mockActions.craft(vm, id), refresh()),
      research: (id) => (mockActions.research(vm, id), refresh()),
      squadUpgrade: (size) => (mockActions.squadUpgrade(vm, size), refresh()),
      launch: (l) => handle.launches.push(l),
      exit: () => {
        handle.exits++;
        handle.screen.hide();
      },
    },
    options,
  );
  handle.screen.show(vm);
  return handle;
}
