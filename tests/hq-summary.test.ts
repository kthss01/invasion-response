// 지구본 '본부' 칸 (결정 93, 예전 지휘실 첫 화면 요약 결정 52): 할 일 순서·위기·알림, '예정' 목록의 진행 중 작업
import { describe, expect, it } from 'vitest';
import { hqAlerts, hqTodos, hqView } from '../src/app/hqSummary';
import { campaignToCommandVm, createCommandClock } from '../src/app/commandAdapter';
import { THREAT } from '../src/content/missions';
import { listResearch, newCampaign, startResearch } from '../src/meta';
import { ok, rich } from './meta-helpers';
import { hqCount, initialCommandUi, structureKey } from '../src/presentation/command/model';

const vmOf = (c: ReturnType<typeof newCampaign>) => campaignToCommandVm(c, createCommandClock());

describe('다음에 할 일', () => {
  it('시작할 수 있는 연구가 있는데 멈춰 있으면 알리고, 시작하면 사라진다', () => {
    expect(hqTodos(newCampaign(7))).toEqual([]); // 새 캠페인은 재료가 없어 시작할 연구가 없다
    const c = rich(newCampaign(7));
    expect(hqTodos(c)).toMatchObject([{ id: 'research', go: 'lab' }]);
    const pick = listResearch(c).find((r) => r.status === 'available')!;
    expect(hqTodos(ok(startResearch(c, pick.def.id)).campaign)).toEqual([]);
  });

  it('병과 선택 → 능력 선택 → 파일럿 특기 → 구조한 사람 → 연구 순서', () => {
    const c = rich(newCampaign(7));
    const [rookie, soldier] = c.roster;
    Object.assign(rookie, { classId: 'rookie', rank: 0, xp: 9999, abilities: [] });
    Object.assign(soldier, { rank: Math.max(2, soldier.rank), abilities: soldier.abilities.slice(0, 1) });
    c.pilots[0].rank = 1;
    c.pilots[0].perks = [];
    c.rescue.candidates.push({ id: 's900' } as (typeof c.rescue.candidates)[number]);
    const ids = hqTodos(c).map((t) => t.id);
    expect(ids).toEqual(['class', 'promotion', 'pilot-perk', 'rescue', 'research'].filter((x) => ids.includes(x)));
    expect(ids).toEqual(expect.arrayContaining(['class', 'pilot-perk', 'rescue', 'research']));
  });
});

describe('위기 · 주의', () => {
  it('공포 4·5 지역은 그 지역으로 가고, 위기(빨강)가 주의(노랑)보다 먼저다', () => {
    const c = newCampaign(7);
    expect(hqAlerts(c).filter((a) => a.regionId)).toEqual([]);
    c.strategy.regions[0].panic = 4;
    c.strategy.regions[1].panic = 5;
    c.threat = THREAT.display;
    const a = hqAlerts(c);
    expect(a.find((x) => x.regionId === c.strategy.regions[1].id)).toMatchObject({ tone: 'risk' });
    expect(a.find((x) => x.regionId === c.strategy.regions[0].id)).toMatchObject({ tone: 'caution' });
    expect(a.map((x) => x.id)).toContain('threat');
    const tones = a.map((x) => x.tone);
    expect(tones.indexOf('caution')).toBeGreaterThan(tones.lastIndexOf('risk'));
  });

  it('나갈 수 있는 대원이 모자라면 병영으로 보낸다', () => {
    const c = newCampaign(7);
    for (const s of c.roster) s.status = 'wounded';
    expect(hqAlerts(c).find((x) => x.id === 'roster')).toMatchObject({ tone: 'risk', go: 'barracks' });
  });

  it('협약 이탈 수는 위쪽 띠에 있으므로 패배가 가까울 때만 적는다', () => {
    const c = newCampaign(7);
    c.strategy.regions.slice(0, 4).forEach((r) => (r.left = true));
    expect(hqAlerts(c).map((x) => x.id)).not.toContain('defection');
    c.strategy.regions[4].left = true;
    expect(hqAlerts(c)[0]).toMatchObject({ id: 'defection', tone: 'risk' });
  });
});

describe('지구본 뷰 모델', () => {
  it('본부 알림과 방금 끝난 연구를 담고, 있으면 그 탭으로 연다', () => {
    const c = newCampaign(7);
    const hq = hqView(c, { notices: ['개량 완료: 시험'], finishedResearch: ['analysis:alloy'], day: 0 });
    expect(hq.notices).toEqual(['개량 완료: 시험']);
    expect(hq.finished).toEqual([{ id: 'analysis:alloy', name: '외계 합금 분석' }]);
    const vm = vmOf(c);
    expect(hqCount(vm)).toBeGreaterThan(0);
    expect(initialCommandUi(vm).listTab).toBe('hq');
    expect(initialCommandUi({ ...vm, hq: { notices: [], finished: [], todos: [], alerts: [] } }).listTab).toBe('ops');
  });

  it('예정 목록: 공사는 진행률·남은 시간과 함께, 기다리는 공사는 "대기"로 맨 뒤에 나온다', () => {
    const c = newCampaign(7);
    const job = { kind: 'excavate' as const, floor: 2, days: 5, daysLeft: 5, active: true, paid: { funds: 0, items: {} } };
    c.base.jobs = [{ ...job, id: 1, col: 3, active: false }, { ...job, id: 2, col: 4, daysLeft: 3 }, { ...job, id: 3, col: 5 }];
    const jobs = vmOf(c).scheduled.filter((s) => s.kind === 'excavation');
    expect(jobs).toHaveLength(3);
    expect(jobs.every((j) => j.go === 'build')).toBe(true);
    expect(jobs[0]).toMatchObject({ id: 'job-2', label: '지하 2층 5열 굴착', frac: 0.4 });
    const waiting = jobs.filter((j) => j.hoursLeft === null);
    expect(waiting).toMatchObject([{ note: '대기', frac: 0 }]);
    expect(vmOf(c).scheduled.at(-1)).toEqual(waiting[0]);
    expect(vmOf(c).shortcuts?.[0]).toMatchObject({ id: 'build', note: '공사 3' });
    // 시각만 흐르면 구조 열쇠는 그대로다
    const vm = vmOf(c);
    expect(structureKey({ ...vm, scheduled: vm.scheduled.map((s) => ({ ...s, hoursLeft: s.hoursLeft === null ? null : s.hoursLeft - 1 })) })).toBe(structureKey(vm));
  });
});
