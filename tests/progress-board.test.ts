// 진행 상황판 (결정 118): 진행 중인 일의 순서와 값, 놀고 있는 자리, 막 끝난 일
import { describe, expect, it } from 'vitest';
import { advanceCommand, campaignToCommandVm, createCommandClock, rushAlerts } from '../src/app/commandAdapter';
import { deliver } from '../src/app/alertDesk';
import { addFinished, finishedBetween, idleItems, progressItems, progressView, rushItemId } from '../src/app/progressBoard';
import { nowHour, rushFinish, rushQuote } from '../src/meta';
import { structureKey } from '../src/presentation/command/model';
import { byFinish, dayText, leftLabel } from '../src/presentation/progress/model';
import { busyCampaign, idleCampaign } from './progress-helper';

describe('진행 중인 일', () => {
  it('건설·굴착·연구·개량·위성·요격기·정비·강화·모집·휴식·부상을 끝나는 순서로 모은다', () => {
    const c = busyCampaign();
    const items = progressItems(c);
    expect(new Set(items.map((i) => i.kind))).toEqual(new Set(['build', 'dig', 'research', 'foundry', 'satellite', 'interceptor', 'craft', 'enhance', 'recruit', 'pilot', 'wound']));
    expect(items.slice().sort(byFinish)).toEqual(items);
    const timed = items.filter((i) => i.hoursLeft !== null);
    expect(timed.map((i) => i.hoursLeft)).toEqual(timed.map((i) => i.hoursLeft).sort((a, b) => a! - b!));
    // 날로 끝나는 일 → 작전 수로 세는 부상 → 기다리는 굴착
    expect(items.at(-1)).toMatchObject({ kind: 'dig', state: 'wait', note: '대기' });
    expect(items.filter((i) => i.kind === 'wound').map((i) => leftLabel(i))).toEqual(['작전 1번', '작전 2번']);
  });

  it('서두를 수 있는 일에는 규칙과 같은 값이 붙고, 사람의 일과 기다리는 공사에는 없다', () => {
    const c = busyCampaign();
    const items = progressItems(c);
    const research = items.find((i) => i.kind === 'research')!;
    const q = rushQuote(c, { kind: 'research', id: c.research.active! })!;
    expect(research.rush).toMatchObject({ currency: 'sample', cost: q.cost, after: q.after, ok: q.ok });
    expect(items.find((i) => i.kind === 'craft')!.rush).toMatchObject({ currency: 'alloy', cost: 9, after: 31, ok: true });
    for (const i of items) {
      if (['enhance', 'recruit', 'pilot', 'wound'].includes(i.kind) || i.state === 'wait') expect(i.rush, i.id).toBeUndefined();
      if (i.rush && i.rush.target.kind !== 'repair') expect(rushItemId(i.rush.target)).toBe(i.id);
    }
  });
});

describe('놀고 있는 자리', () => {
  it('연구 없음, 빈 칸, 굴착 없음, 개량 공방, 창고의 위성', () => {
    const c = idleCampaign();
    const idle = idleItems(c);
    expect(idle.map((i) => i.id)).toEqual(expect.arrayContaining(['research', 'dig', 'foundry', 'satellite']));
    expect(idle.find((i) => i.id === 'satellite')!.go.region).toBeDefined();
    expect(idle.every((i) => i.ready)).toBe(true);
    c.materials.sample = 0;
    const poor = idleItems(c);
    expect(poor.find((i) => i.id === 'dig')).toMatchObject({ ready: false });
    // 바로 시킬 수 있는 것이 앞에 온다
    expect(poor.map((i) => i.ready)).toEqual(poor.map((i) => i.ready).sort((a, b) => Number(b) - Number(a)));
  });

  it('일하고 있는 자리는 알리지 않는다', () => {
    const ids = idleItems(busyCampaign()).map((i) => i.id);
    for (const id of ['research', 'dig', 'foundry']) expect(ids).not.toContain(id);
  });
});

describe('막 끝난 일', () => {
  it('감시 진행으로 끝난 일을 남기고, 지구본의 뷰 모델에 실린다', () => {
    let c = busyCampaign();
    const clock = createCommandClock();
    const first = progressItems(c)[0];
    for (let i = 0; i < 40 && clock.finished.length === 0; i++) c = advanceCommand(c, clock, 6).campaign;
    expect(clock.finished[0]).toMatchObject({ fresh: true, day: c.day });
    expect(clock.finished.map((f) => f.id)).toContain(first.id);
    expect(campaignToCommandVm(c, clock).progress!.finished).toEqual(clock.finished);
  });

  it('서둘러 끝낸 일은 그 일만 남기고 같은 완료 보고를 올린다', () => {
    const c = busyCampaign(2000);
    const target = { kind: 'research', id: c.research.active! } as const;
    const r = rushFinish(c, target);
    if (!r.ok) throw new Error(r.error);
    expect(finishedBetween(c, r.campaign, rushItemId(target)).map((f) => f.id)).toEqual([`research-${target.id}`]);
    const clock = createCommandClock();
    deliver(clock, nowHour(r.campaign), rushAlerts(clock, c, r.campaign, r.done));
    expect(clock.alerts.map((a) => a.type)).toContain('researchDone');
  });

  it('목록은 새것부터 쌓이고 같은 일은 한 번만 남는다', () => {
    const c = busyCampaign();
    const f = (id: string, day: number) => ({ ...progressItems(c)[0], id, day, fresh: true });
    const list = addFinished(addFinished([], [f('a', 1), f('b', 1)]), [f('a', 3)]);
    expect(list.map((x) => [x.id, x.day])).toEqual([['a', 3], ['b', 1]]);
    expect(addFinished([], Array.from({ length: 20 }, (_, i) => f(`x${i}`, i)))).toHaveLength(12);
  });
});

describe('지구본 연결', () => {
  it('예정 목록은 진행 상황에서 나오고, 시각만 흐르면 화면 구조가 그대로다', () => {
    const c = busyCampaign();
    const clock = createCommandClock();
    const vm = campaignToCommandVm(c, clock);
    const ids = vm.scheduled.map((s) => s.id);
    for (const i of vm.progress!.items) if (!['wound', 'pilot'].includes(i.kind)) expect(ids).toContain(i.id);
    expect(vm.scheduled.find((s) => s.kind === 'excavation')!.label).toMatch(/^지하 \d층 .+ 굴착$/);
    const later = structuredClone(c);
    later.hour += 3;
    // 작전 정보는 현지 시각이 있어 따로 바뀐다. 여기서는 진행 상황과 예정만 견준다
    const key = (x: typeof vm): string => structureKey({ ...x, missions: [] });
    expect(key(campaignToCommandVm(later, clock))).toBe(key(vm));
  });

  it('한 번 만드는 데 걸리는 시간은 매 프레임 불러도 될 만큼 짧다', () => {
    const c = busyCampaign();
    progressView(c);
    const t0 = performance.now();
    for (let i = 0; i < 200; i++) progressView(c);
    expect((performance.now() - t0) / 200).toBeLessThan(4);
  });

  it('날 표시', () => expect(dayText(38)).toBe('2개월 차 9일'));
});
