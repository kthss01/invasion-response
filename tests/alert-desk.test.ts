// 지휘소 보고 정리 (결정 74): 멈추지 않는 소식과 묶음 카드. 어떤 보고도 사라지지 않아야 한다.
import { describe, expect, it } from 'vitest';
import { NEWS_MAX, deliver, foldAlerts, isQuiet } from '../src/app/alertDesk';
import { advanceCommand, campaignToCommandVm, createCommandClock, repairAlert } from '../src/app/commandAdapter';
import { nowHour } from '../src/meta';
import { newCampaign } from '../src/meta/campaign';
import { initialCommandUi, unreadNews, type AlertNewsView, type AlertView, type CommandAlertType } from '../src/presentation/command/model';

let serial = 0;
const card = (type: CommandAlertType, more: Partial<AlertView> = {}): AlertView => ({ id: `t-${++serial}`, type, title: `${type} 제목`, body: [`${type} 본문 ${serial}`, '둘째 줄'], actions: [{ id: 'dismiss', label: '확인' }], ...more });
const news = (tone: AlertNewsView['tone'], before: number, after: number): AlertNewsView => ({ tone, text: `소식 ${++serial}`, shifts: [{ regionId: 'eu-west', name: '서유럽', before: before as never, after: after as never }] });
const desk = () => ({ alerts: [] as AlertView[], news: [] as ReturnType<typeof createCommandClock>['news'] });

describe('멈추지 않는 소식', () => {
  it('굴착·정비·위성 가동과 공포가 내려간 귀환 소식만 소식으로 돌린다', () => {
    expect(isQuiet(card('excavationDone'))).toBe(true);
    expect(isQuiet(card('satelliteOnline'))).toBe(true);
    expect(isQuiet(repairAlert(createCommandClock(), '송골매'))).toBe(true);
    expect(isQuiet(card('missionAftermath', { news: [news('good', 3, 1)] }))).toBe(true);
  });

  it('공포가 오른 곳, 월말 평가, 이탈 위험, 선택이 있는 사건은 언제나 카드로 멈춘다', () => {
    expect(isQuiet(card('missionAftermath', { news: [news('good', 3, 1), news('bad', 1, 3)] }))).toBe(false);
    expect(isQuiet(card('missionAftermath', { news: [news('note', 1, 2)] }))).toBe(false);
    for (const t of ['monthlyReport', 'panicWarning', 'regionLeft', 'missionLost', 'incident', 'abduction', 'terror', 'ufoDetected', 'researchDone', 'satelliteLost', 'interceptorReady'] as const) expect(isQuiet(card(t))).toBe(false);
  });

  it('소식만 오면 감시가 이어지고, 카드가 함께 오면 멈춘다', () => {
    const d = desk();
    expect(deliver(d, 30, [card('excavationDone')])).toBe(false);
    expect(d.alerts).toHaveLength(0);
    expect(d.news[0]).toMatchObject({ type: 'excavationDone', hour: 30 });
    expect(deliver(d, 40, [card('excavationDone'), card('terror')])).toBe(true);
    expect(d.alerts.map((a) => a.type)).toEqual(['terror']);
    expect(d.news.map((n) => n.hour)).toEqual([40, 30]);
    for (let i = 0; i < NEWS_MAX + 5; i++) deliver(d, 50 + i, [card('excavationDone')]);
    expect(d.news).toHaveLength(NEWS_MAX);
  });

  it('실제 감시 진행: 정비가 끝나도 멈추지 않고, 화면의 소식에 남는다', () => {
    const c = newCampaign(3);
    c.missions = [];
    c.interceptors[0].status = 'repairing';
    c.interceptors[0].repairDays = 1;
    const clock = createCommandClock();
    clock.running = true;
    const r = advanceCommand(c, clock, 24 - c.hour);
    expect(r.campaign.interceptors[0].status).toBe('ready');
    expect(clock.news.map((n) => n.title)).toContain('요격기 정비 완료');
    expect(clock.alerts.some((a) => a.type === 'interceptorReady')).toBe(false);
    const vm = campaignToCommandVm(r.campaign, clock);
    expect(vm.news![0].when).toMatch(/^1개월 차 2일 00:00$/);
    const ui = initialCommandUi(vm);
    expect(unreadNews(vm, ui)).toBe(vm.news!.length);
    expect(unreadNews(vm, { ...ui, readNewsId: vm.news![0].id })).toBe(0);
    expect(nowHour(r.campaign)).toBe(24);
  });
});

describe('한 장으로 묶기', () => {
  it('기지 완료 보고 두 장 이상은 한 장이 되고, 한 장이면 그대로다', () => {
    const one = card('facilityDone');
    expect(foldAlerts([one])).toEqual([one]);
    const out = foldAlerts([card('terror'), one, card('manufactureDone', { actions: [{ id: 'openEngineering', label: '정비소로' }, { id: 'dismiss', label: '확인' }] }), card('manufactureDone')]);
    expect(out.map((a) => a.type)).toEqual(['terror', 'baseReport']);
    expect(out[1].lines).toHaveLength(3);
    expect(out[1].actions.map((a) => a.id)).toEqual(['openEngineering', 'dismiss']);
    // 가리키는 시설이 다르면 버튼을 하나로 뭉치지 않고 시설마다 둔다 (결정 93)
    const mixed = foldAlerts([
      card('facilityDone', { actions: [{ id: 'openBase', label: '기지 건설로' }, { id: 'dismiss', label: '확인' }] }),
      card('manufactureDone', { actions: [{ id: 'openEngineering', label: '정비소로' }, { id: 'dismiss', label: '확인' }] }),
      card('recruitArrived', { actions: [{ id: 'openBarracks', label: '병영으로' }, { id: 'dismiss', label: '확인' }] }),
    ]);
    expect(mixed[0].actions.map((a) => a.id)).toEqual(['openBase', 'openEngineering', 'openBarracks', 'dismiss']);
  });

  it('기다리던 기지 보고에 새 완료를 더해도 한 장이고 줄이 모두 남는다', () => {
    const d = desk();
    deliver(d, 1, [card('facilityDone'), card('manufactureDone')]);
    deliver(d, 2, [card('facilityDone')], 'front');
    expect(d.alerts.map((a) => a.type)).toEqual(['baseReport']);
    expect(d.alerts[0].lines).toHaveLength(3);
  });

  it('월말에 떠난 지역은 월말 평가에 합치고, 테러로 떠난 지역은 따로 남긴다', () => {
    const out = foldAlerts([
      card('monthlyReport', { body: ['평가 C', '이탈: 서유럽'] }),
      card('regionLeft', { monthEnd: true, regionId: 'eu-west', body: ['떠났다', '이탈 2 / 7'] }),
      card('regionLeft', { regionId: 'na-east' }),
    ]);
    expect(out.map((a) => a.type)).toEqual(['monthlyReport', 'regionLeft']);
    expect(out[0].body[1]).toBe('이탈: 서유럽 · 이탈 2 / 7');
    expect(out[0].regionIds).toEqual(['eu-west']);
    expect(out[1].regionId).toBe('na-east');
  });

  it('놓친 곳은 귀환 보고에 합치고, 공포가 올랐으므로 카드로 멈춘다', () => {
    const d = desk();
    expect(deliver(d, 5, [card('missionAftermath', { news: [news('good', 2, 0)], regionIds: ['a'] }), card('missionLost', { news: [news('bad', 1, 3)], regionIds: ['b'] })])).toBe(true);
    expect(d.alerts).toHaveLength(1);
    expect(d.alerts[0].news).toHaveLength(2);
    expect(d.alerts[0].regionIds).toEqual(['a', 'b']);
  });

  it('섞여 와도 어떤 보고도 사라지지 않는다 (카드·묶음의 줄·소식 가운데 하나)', () => {
    const types: CommandAlertType[] = ['terror', 'facilityDone', 'excavationDone', 'manufactureDone', 'missionLost', 'interceptorReady', 'storyBrief', 'satelliteOnline', 'incidentResult', 'panicWarning', 'researchDone', 'baseReport'];
    const all = types.map((t) => card(t));
    const d = desk();
    deliver(d, 9, all);
    const shown = JSON.stringify([d.alerts, d.news]);
    for (const a of all) expect(shown).toContain(a.body[0]);
  });
});
