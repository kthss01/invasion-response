// 기지 단면도 화면의 순수 함수: 칸 표시 상태, 지휘실 단면도 변환, 캔버스 칸 좌표·클릭 판정, 부족 사유 문구.
import { describe, expect, it } from 'vitest';
import { SHAFT_COL } from '../src/content/facilities';
import { advanceDays, build, cloneLayout, excavate, newBaseLayout, type BaseLayout, type BaseResult, type BuildContext } from '../src/meta/facilities';
import { CANVAS_H, CANVAS_W, HUB_H, HUB_TOP, SURFACE_H, SURFACE_TOP, cellRect, hitCell } from '../src/presentation/basebuild/draw';
import { canDigCell, cellStatus, dayLabel, shortageText, toBaseLayoutView } from '../src/presentation/basebuild/model';
import { diffLayouts, lightUp, liveFx } from '../src/presentation/basebuild/fx';
import { roomBusy } from '../src/presentation/basebuild/rooms';
import { groundRoomRect, groundRoomSize, groundRooms } from '../src/presentation/basebuild/surface';

const CTX: BuildContext = { funds: 5000, items: {}, scientists: 20, engineers: 20, unlocks: [], hasSergeant: true };
const ok = (r: BaseResult): BaseLayout => {
  if (!r.ok) throw new Error(JSON.stringify(r.shortages));
  return r.layout;
};

describe('칸 표시 상태', () => {
  it('암반·굴착 중·대기·빈 칸·건설 중·완공', () => {
    let l = newBaseLayout(1);
    l = ok(excavate(l, CTX, 1, 4));
    l = ok(excavate(l, CTX, 1, 5));
    l = ok(build(l, CTX, 1, 4, 'lab'));
    expect(cellStatus(l, 1, 6).phase).toBe('rock');
    expect(cellStatus(l, 1, 4)).toMatchObject({ phase: 'digging', facility: 'lab', progress: 0 });
    expect(cellStatus(l, 1, 5).phase).toBe('digWait');
    l = advanceDays(l, 5).layout;
    expect(cellStatus(l, 1, 4)).toMatchObject({ phase: 'building', facility: 'lab' });
    expect(cellStatus(l, 1, 5).phase).toBe('digging');
    l = advanceDays(l, 5).layout;
    expect(cellStatus(l, 1, 4).progress).toBeCloseTo(0.5);
    expect(cellStatus(l, 1, 5).phase).toBe('empty');
    expect(cellStatus(l, 1, SHAFT_COL)).toMatchObject({ phase: 'built', facility: 'lift', shaft: true });
  });

  it('지휘실 단면도(BaseLayoutView) 변환: 상태·이름·남은 일수·지열·화면 연결', () => {
    let l = newBaseLayout(4);
    l = ok(excavate(l, CTX, 1, 4));
    l = advanceDays(l, 5).layout;
    l = ok(build(l, CTX, 1, 4, 'officer-school'));
    l = advanceDays(l, 2).layout;
    const v = toBaseLayoutView(l);
    expect(v.cells).toHaveLength(28);
    expect(v.cells.find((c) => c.floor === 1 && c.col === 2)).toMatchObject({ state: 'built', name: '위성 관제소' });
    expect(v.cells.find((c) => c.floor === 1 && c.col === 4)).toMatchObject({ state: 'building', name: '장교 훈련 시설', daysLeft: 6 });
    expect(v.cells.filter((c) => c.steam).length).toBeGreaterThanOrEqual(2);
    expect(v.power).toEqual({ used: 10, supply: 16 });
    const done = toBaseLayoutView(advanceDays(l, 6).layout);
    expect(done.cells.find((c) => c.floor === 1 && c.col === 4)).toMatchObject({ state: 'built', tab: 'training' });
  });
});

describe('캔버스 좌표', () => {
  it('칸 사각형과 클릭 판정이 서로 맞고 캔버스 안에 있다', () => {
    for (let f = 1; f <= 4; f++) {
      for (let c = 0; c < 7; c++) {
        const r = cellRect(f, c);
        expect(r.x + r.w).toBeLessThanOrEqual(CANVAS_W);
        expect(r.y + r.h).toBeLessThanOrEqual(CANVAS_H);
        expect(hitCell(r.x + r.w / 2, r.y + r.h / 2)).toEqual({ floor: f, col: c });
      }
    }
    expect(hitCell(1, 1)).toBeNull();
    // 칸 사이 틈은 칸이 아니다
    const a = cellRect(1, 0);
    expect(hitCell(a.x + a.w + 1, a.y + 5)).toBeNull();
  });

  it('결정 57에서 픽셀 단위를 줄여도 캔버스 크기와 칸 좌표는 그대로다 (위젯 비율·칸 버튼 위치 유지)', () => {
    expect([CANVAS_W, CANVAS_H]).toEqual([726, 438]);
    expect(cellRect(1, 0)).toEqual({ x: 42, y: 132, w: 90, h: 66 });
    expect(cellRect(4, 6)).toEqual({ x: 618, y: 348, w: 90, h: 66 });
    // 지휘실 위젯 자르기 계산에 쓰는 값 (alien-theme-dev 가 import 한다)
    expect([HUB_TOP, HUB_H, SURFACE_TOP, SURFACE_H]).toEqual([126, 312, 34, 92]);
    // 지상 방: 왼쪽 2개(넓음)·오른쪽 3개, 승강 통로를 피하고 격자 위에 있다 (시설 화면이 groundRoomSize 로 재사용)
    expect(groundRooms().map((r) => [r.id, groundRoomSize(r.id).w, groundRoomSize(r.id).h])).toEqual([
      ['command', 69, 24],
      ['hangar', 69, 24],
      ['barracks', 45, 24],
      ['lab', 45, 24],
      ['engineering', 45, 24],
    ]);
    for (const r of groundRooms()) expect(groundRoomRect(r).y + groundRoomRect(r).h).toBeLessThanOrEqual(HUB_TOP);
  });
});

describe('단면도 연출 판정 (결정 57)', () => {
  it('굴착 가능한 암반: 뚫린 칸 옆, 승강 통로가 닿은 층만', () => {
    const l = newBaseLayout(1);
    expect(canDigCell(l, 1, 4)).toBe(true); // 1층 승강 통로 옆
    expect(canDigCell(l, 1, 6)).toBe(false); // 이웃이 안 뚫렸다
    expect(canDigCell(l, 2, 4)).toBe(false); // 2층 승강 통로가 아직 없다
    expect(canDigCell(l, 2, SHAFT_COL)).toBe(true); // 통로 칸은 위층 승강 통로가 있으면 판다
    expect(canDigCell(l, 1, SHAFT_COL)).toBe(false); // 이미 뚫림
  });

  it('배치 비교: 굴착 주문·착공·굴착 완료·완공을 찾고, 날짜가 거꾸로 가면(다른 기지) 비운다', () => {
    let l = newBaseLayout(1);
    const before = l;
    l = ok(excavate(l, CTX, 1, 4));
    expect(diffLayouts(before, l, 3)).toEqual([{ kind: 'digStart', floor: 1, col: 4, start: 3 }]);
    // 이웃이 굴착 중이면 대기열에 들어간다 → 주문 표시
    let next = ok(excavate(l, CTX, 1, 5));
    next = ok(excavate(next, CTX, 1, 6));
    expect(diffLayouts(l, next, 0).map((f) => f.kind)).toEqual(['order', 'order']);
    const dug = advanceDays(next, 5).layout;
    expect(diffLayouts(next, dug, 0).map((f) => `${f.kind}@${f.floor}-${f.col}`)).toEqual(['dug@1-4', 'digStart@1-5']);
    const building = ok(build(dug, CTX, 1, 4, 'officer-school'));
    expect(diffLayouts(dug, building, 0).map((f) => f.kind)).toEqual(['buildStart']);
    const done = advanceDays(building, 10).layout;
    expect(diffLayouts(building, done, 0).map((f) => `${f.kind}@${f.floor}-${f.col}`)).toContain('built@1-4');
    expect(diffLayouts(null, done, 0)).toEqual([]);
    expect(diffLayouts(done, before, 0)).toEqual([]);
  });

  it('연출 수명과 완공 직후 조명 켜짐', () => {
    const fx = [
      { kind: 'built' as const, floor: 1, col: 4, start: 10 },
      { kind: 'order' as const, floor: 1, col: 5, start: 10 },
    ];
    expect(liveFx(fx, 10.5)).toHaveLength(2);
    expect(liveFx(fx, 11)).toEqual([fx[0]]); // 주문 표시는 0.8초
    expect(liveFx(fx, 12.1)).toEqual([]); // 완공은 2초
    expect(lightUp(fx, 1, 4, 10)).toBe(0); // 막 완공: 꺼진 상태에서 깜빡이며 켜진다
    expect(lightUp(fx, 1, 4, 11)).toBe(1);
    expect(lightUp(fx, 2, 2, 10)).toBe(1); // 연출 없는 칸은 늘 켜짐
  });

  it('연구·제작 방은 활동이 있을 때만 움직이고, 발전·관제는 늘 돌아간다', () => {
    expect(roomBusy('lab', undefined)).toBe(false);
    expect(roomBusy('lab', { research: true })).toBe(true);
    expect(roomBusy('workshop', { research: true })).toBe(false);
    expect(roomBusy('workshop', { engineering: true })).toBe(true);
    expect(roomBusy('foundry', { engineering: true })).toBe(true);
    expect(roomBusy('foundry', { engineering: true, foundry: false })).toBe(false);
    expect(roomBusy('containment', { captives: 0 })).toBe(false);
    expect(roomBusy('containment', { captives: 2 })).toBe(true);
    expect(roomBusy('power', undefined)).toBe(true);
    expect(roomBusy('uplink', undefined)).toBe(true);
  });
});

describe('시설 손상 그림 판정 [잠정] (13-base-defense 4.2절)', () => {
  function withLab(): BaseLayout {
    const l = newBaseLayout(1);
    Object.assign(l.cells[4], { excavated: true, facility: 'lab' });
    return l;
  }
  const repairJob = (active: boolean) => ({ id: 99, kind: 'repair' as const, floor: 1, col: 4, facility: 'lab' as const, days: 4, daysLeft: 3, active, paid: { funds: 36, items: {} } });

  it('칸 상태: 손상은 완공 시설 위에 얹히고, 수리 작업과 진행률을 함께 준다', () => {
    const l = withLab();
    expect(cellStatus(l, 1, 4)).toMatchObject({ phase: 'built', facility: 'lab', damaged: false });
    l.cells[4].damaged = true;
    expect(cellStatus(l, 1, 4)).toMatchObject({ phase: 'built', facility: 'lab', damaged: true, progress: 0 });
    l.jobs = [repairJob(true)];
    const st = cellStatus(l, 1, 4);
    expect(st.job?.kind).toBe('repair');
    expect(st.progress).toBeCloseTo(0.25);
  });

  it('배치 비교: 손상·수리 시작·수리 완료 순간을 찾는다', () => {
    const a = withLab();
    const b = cloneLayout(a);
    b.cells[4].damaged = true;
    expect(diffLayouts(a, b, 1)).toEqual([{ kind: 'damaged', floor: 1, col: 4, start: 1 }]);
    const c = cloneLayout(b);
    c.jobs = [repairJob(false)];
    expect(diffLayouts(b, c, 2)).toEqual([]); // 대기 중인 수리는 연출 없음
    const d = cloneLayout(c);
    d.jobs = [repairJob(true)];
    expect(diffLayouts(c, d, 3)).toEqual([{ kind: 'repairStart', floor: 1, col: 4, start: 3 }]);
    const e = cloneLayout(d);
    delete e.cells[4].damaged;
    e.jobs = [];
    e.day += 3;
    expect(diffLayouts(d, e, 4)).toEqual([{ kind: 'repaired', floor: 1, col: 4, start: 4 }]);
    expect(lightUp([{ kind: 'repaired', floor: 1, col: 4, start: 4 }], 1, 4, 4.1)).toBeLessThan(1);
  });
});

describe('문구', () => {
  it('부족 사유와 날짜', () => {
    expect(shortageText({ kind: 'power', need: 5, have: 2 })).toBe('전력 5 필요 (여유 2)');
    expect(shortageText({ kind: 'material', key: 'craft:ufo-nav', need: 2, have: 0 })).toBe('비행체 항법 장치 2 필요 (보유 0)');
    expect(dayLabel(0)).toBe('1개월 차 1일');
    expect(dayLabel(31)).toBe('2개월 차 2일');
  });
});
