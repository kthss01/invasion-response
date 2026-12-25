// 격납고 화면의 표시 모델 (결정 89): 칸 목록, 상태 글, 부품 칸과 목록, 성능 비교 줄, 메뉴 순서
import { describe, expect, it } from 'vitest';
import { newCampaign, orderInterceptor } from '../src/meta';
import { TAB_NAMES, TAB_ORDER } from '../src/presentation/base/view';
import { ACTION_TABS, SHORTCUT_TABS } from '../src/app/commandAdapter';
import { bayStatus, changeLine, craftLook, craftSlots, hangarBays, hangarSummary, orderChoices, partChoices, statRows, withModule } from '../src/presentation/hangar/model';
import { ok } from './meta-helpers';

describe('격납고 칸', () => {
  it('기체 → 제작 중 → 빈칸 순서로 언제나 네 칸이다', () => {
    const c = newCampaign(1);
    c.materials.sample = 900;
    expect(hangarBays(c).map((b) => b.kind)).toEqual(['craft', 'craft', 'empty', 'empty']);
    const o = ok(orderInterceptor(c, 'interceptor')).campaign;
    const bays = hangarBays(o);
    expect(bays.map((b) => b.kind)).toEqual(['craft', 'craft', 'order', 'empty']);
    expect(bays[2].view).toMatchObject({ state: 'order', progress: 0 });
    expect(bayStatus(bays[2]).text).toContain('일 뒤 도착');
    expect(hangarSummary(o)).toBe('요격기 2 / 4기 · 출격 가능 2기 · 파일럿 2명');
  });

  it('수리·재무장·조종사 부상이 글과 그림에 나타난다', () => {
    const c = newCampaign(1);
    const [a, b] = c.interceptors;
    Object.assign(a, { status: 'repairing', repairDays: 4, hull: a.hullMax * 0.2 });
    Object.assign(b, { status: 'rearming', repairDays: 1 });
    const [x, y] = hangarBays(c);
    expect(bayStatus(x)).toEqual({ text: '수리 4일', tone: 'risk' });
    expect(x.view).toMatchObject({ state: 'repairing', look: { damage: 2 } });
    expect(bayStatus(y)).toEqual({ text: '재무장 1일', tone: 'caution' });
    expect(y.view.look?.missileReady).toBe(false);
    Object.assign(a, { status: 'ready', repairDays: 0 });
    Object.assign(c.pilots.find((p) => p.interceptorId === a.id)!, { status: 'wounded', restDays: 3 });
    expect(bayStatus(hangarBays(c)[0]).text).toContain('부상 3일');
  });

  it('주문할 수 없으면 이유가 붙고, 연구하지 않은 기체는 숨긴다', () => {
    const c = newCampaign(1);
    c.materials.sample = 0;
    const list = orderChoices(c);
    expect(list.map((o) => o.hullType)).toEqual(['interceptor']);
    expect(list[0].block).not.toBeNull();
    expect(list[0].cost).toContain('에너지 시료');
  });
});

describe('부품 칸', () => {
  it('칸 수는 기체마다 다르고, 못 쓰는 부품도 이유와 함께 보인다', () => {
    const c = newCampaign(1);
    const i = c.interceptors[0];
    expect(craftSlots(i)).toEqual(['weapon', 'missile', 'module0', 'pilot']);
    expect(craftSlots({ hullType: 'interceptor-adv' })).toContain('module1');
    const weapons = partChoices(c, i, 'weapon');
    expect(weapons.filter((w) => w.equipped)).toHaveLength(1);
    expect(weapons.find((w) => w.id === 'air-laser')?.block).toBe('연구 필요');
    const missiles = partChoices(c, i, 'missile');
    expect(missiles.at(-1)).toMatchObject({ id: '', name: '비움', block: null });
    // 마지막 일격이 무엇을 남기는지 고르는 자리에서 말한다 (결정 107)
    // 편대 동료의 미사일이 끝낼 수도 있고, 첫 격추는 미사일이어도 추락한다
    expect(missiles.at(-1)!.desc).toContain('편대가 모두 비우면');
    expect(missiles.at(-1)!.desc).not.toContain('언제나');
    for (const m of missiles.slice(0, -1)) expect(m.desc, m.id).toMatch(/잔해 지대.*첫 격추는 늘 추락/);
  });

  it('바꾸면 달라지는 수치만 앞뒤로 보이고, 그림도 바뀐다', () => {
    const c = newCampaign(1);
    const i = c.interceptors[0];
    expect(statRows(i, null, null).every((r) => r.to === null)).toBe(true);
    const rows = statRows(i, null, { modules: ['mod-plating'] });
    expect(rows.find((r) => r.key === 'armorPct')).toMatchObject({ tone: 'up' });
    expect(changeLine(rows)).toMatch(/피해 감소 0% → \d+% ▲/);
    expect(changeLine(statRows(i, null, { missile: null }))).toContain('▼');
    expect(craftLook(i, { weapon: 'air-laser' }).weapon).toBe('air-laser');
    expect(craftLook(i, { missile: null }).missile).toBeNull();
  });

  it('모듈 칸 하나만 바꾸고 빈칸은 당긴다', () => {
    expect(withModule(['mod-aim', 'mod-track'], 0, 'mod-plating')).toEqual(['mod-plating', 'mod-track']);
    expect(withModule(['mod-aim', 'mod-track'], 0, '')).toEqual(['mod-track']);
    expect(withModule([], 1, 'mod-aim')).toEqual(['mod-aim']);
  });
});

it('메뉴: 격납고는 7번, 분대는 8번, 출격 준비는 9번이고 지휘소의 격납고도 같은 곳을 가리킨다', () => {
  expect(TAB_ORDER.indexOf('hangar')).toBe(6);
  expect(TAB_ORDER.indexOf('squads')).toBe(7);
  expect(TAB_ORDER.indexOf('launch')).toBe(8);
  expect(TAB_NAMES.hangar).toBe('격납고');
  expect([ACTION_TABS.openHangar, SHORTCUT_TABS.hangar]).toEqual(['hangar', 'hangar']);
});
