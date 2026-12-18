// 개발·E2E 전용: 실제 기지 건설 규칙(src/meta/facilities)과 목업 자원으로 단면도 화면을 띄운다.
// 검증 훅 __sl.baseBuildMock() 에서만 불러온다. 캠페인 저장과는 연결하지 않는다.
import type { FacilityId } from '../../content/facilities';
import {
  advanceDays,
  build,
  cancelJob,
  dismantle,
  excavate,
  facilityEffects,
  newBaseLayout,
  type BaseEvent,
  type BaseLayout,
  type BaseResult,
  type BuildContext,
} from '../../meta/facilities';
import type { ResourceBag } from '../../squad/contract';
import type { BaseBuildViewModel } from './model';
import { createHubGrid } from './hubGrid';
import { BaseBuildScreen } from './screen';

export interface BaseBuildMockHandle {
  screen: BaseBuildScreen;
  vm: BaseBuildViewModel;
  events: BaseEvent[];
  /** 마지막 행동이 거부된 사유 (없으면 null) */
  lastRefusal: string | null;
  closes: number;
  close(): void;
  /** 지휘실 격자 위젯을 화면 위 고정 상자에 띄운다 (누른 칸은 hubClicks 에 "층-열"로 쌓인다). 다시 부르면 새로 만든다 */
  mountHubGrid(): void;
  hubClicks: string[];
}

/** 직원 수(공작동 보너스 제외) — 목업 */
const STAFF_ENGINEERS = 10;

function applyCost(ctx: BuildContext, funds: number, items: ResourceBag): BuildContext {
  const next: ResourceBag = { ...ctx.items };
  for (const [k, v] of Object.entries(items)) next[k as keyof ResourceBag] = (next[k as keyof ResourceBag] ?? 0) - (v ?? 0);
  return { ...ctx, funds: ctx.funds - funds, items: next };
}

function withEngineers(ctx: BuildContext, layout: BaseLayout): BuildContext {
  return { ...ctx, engineers: STAFF_ENGINEERS + facilityEffects(layout).engineersBonus };
}

/** 단면도의 여러 상태(완공·인접·건설 중·굴착 중·대기·지열)가 한 화면에 보이는 목업 기지 */
export function createMockBaseBuild(seed = 2026): BaseBuildViewModel {
  let layout = newBaseLayout(seed);
  let ctx: BuildContext = {
    funds: 2000,
    items: { alloy: 40, rare: 12, 'craft:ufo-nav': 1 },
    scientists: 12,
    engineers: STAFF_ENGINEERS,
    unlocks: ['facility:containment'],
    hasSergeant: true,
  };
  const step = (r: BaseResult): void => {
    if (!r.ok) throw new Error(`목업 기지 구성 실패: ${JSON.stringify(r.shortages)}`);
    layout = r.layout;
    ctx = withEngineers(applyCost(ctx, r.funds, r.items), layout);
  };
  const days = (n: number): void => {
    const r = advanceDays(layout, n);
    layout = r.layout;
    ctx = withEngineers({ ...ctx, funds: ctx.funds + r.refund }, layout);
  };
  // 1~10일: 1층 연구동, 2층 통로와 승강 통로
  step(excavate(layout, ctx, 1, 4));
  step(excavate(layout, ctx, 2, 3));
  days(5);
  step(build(layout, ctx, 1, 4, 'lab'));
  step(build(layout, ctx, 2, 3, 'lift'));
  step(excavate(layout, ctx, 1, 5));
  step(excavate(layout, ctx, 2, 2));
  days(5);
  // 11~15일: 2층 발전실(전력 확보), 굴착 확장
  step(excavate(layout, ctx, 2, 1));
  step(excavate(layout, ctx, 2, 4));
  step(build(layout, ctx, 2, 2, 'power'));
  days(5);
  // 16~25일: 연구동 둘째(인접), 공작동, 발전실 둘째(1층 발전실과 위아래 인접), 3층 통로
  step(build(layout, ctx, 1, 5, 'lab'));
  step(build(layout, ctx, 2, 4, 'workshop'));
  step(build(layout, ctx, 2, 1, 'power'));
  step(excavate(layout, ctx, 2, 5));
  step(excavate(layout, ctx, 3, 3));
  step(excavate(layout, ctx, 1, 6));
  step(excavate(layout, ctx, 2, 0));
  days(10);
  // 진행 중 상태: 3층 승강 통로 건설, 2층 관제소 건설, 3층 굴착 2칸 + 대기 1칸
  step(build(layout, ctx, 3, 3, 'lift'));
  step(build(layout, ctx, 2, 5, 'uplink'));
  step(excavate(layout, ctx, 3, 2));
  step(excavate(layout, ctx, 3, 4));
  step(excavate(layout, ctx, 3, 1));
  days(2);
  return { layout, ctx };
}

export function openBaseBuildMock(host: HTMLElement): BaseBuildMockHandle {
  const vm = createMockBaseBuild();
  const handle: BaseBuildMockHandle = {
    screen: null as unknown as BaseBuildScreen,
    vm,
    events: [],
    lastRefusal: null,
    closes: 0,
    close: () => handle.screen.hide(),
    hubClicks: [],
    mountHubGrid: () => {
      let box = document.getElementById('bb-hubgrid-preview');
      if (!box) {
        box = document.createElement('div');
        box.id = 'bb-hubgrid-preview';
        box.style.cssText = 'position:fixed;left:20px;top:20px;width:720px;z-index:20;pointer-events:auto;background:#06090b;padding:8px';
        host.append(box);
      }
      box.replaceChildren(createHubGrid(vm.layout, { onCell: (f, c) => handle.hubClicks.push(`${f}-${c}`) }));
    },
  };
  const apply = (r: BaseResult): void => {
    if (!r.ok) {
      handle.lastRefusal = r.shortages.map((s) => s.kind).join(',');
      return;
    }
    handle.lastRefusal = null;
    vm.layout = r.layout;
    vm.ctx = withEngineers(applyCost(vm.ctx, r.funds, r.items), vm.layout);
    handle.screen.update(vm);
  };
  handle.screen = new BaseBuildScreen(host, {
    excavate: (f, c) => apply(excavate(vm.layout, vm.ctx, f, c)),
    build: (f, c, id: FacilityId) => apply(build(vm.layout, vm.ctx, f, c, id)),
    cancel: (id) => apply(cancelJob(vm.layout, id)),
    dismantle: (f, c) => apply(dismantle(vm.layout, f, c)),
    advance: (n) => {
      const r = advanceDays(vm.layout, n);
      handle.events.push(...r.events);
      vm.layout = r.layout;
      vm.ctx = withEngineers({ ...vm.ctx, funds: vm.ctx.funds + r.refund }, vm.layout);
      handle.screen.update(vm);
    },
    close: () => {
      handle.closes++;
      handle.screen.hide();
    },
  });
  handle.screen.show(vm);
  return handle;
}
