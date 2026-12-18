// 기지 단면도 화면의 순수 함수: 칸 표시 상태, 지휘실 단면도 변환, 캔버스 칸 좌표·클릭 판정, 부족 사유 문구.
import { describe, expect, it } from 'vitest';
import { SHAFT_COL } from '../src/content/facilities';
import { advanceDays, build, excavate, newBaseLayout, type BaseLayout, type BaseResult, type BuildContext } from '../src/meta/facilities';
import { CANVAS_H, CANVAS_W, cellRect, hitCell } from '../src/presentation/basebuild/draw';
import { cellStatus, dayLabel, shortageText, toBaseLayoutView } from '../src/presentation/basebuild/model';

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
});

describe('문구', () => {
  it('부족 사유와 날짜', () => {
    expect(shortageText({ kind: 'power', need: 5, have: 2 })).toBe('전력 5 필요 (여유 2)');
    expect(shortageText({ kind: 'material', key: 'craft:ufo-nav', need: 2, have: 0 })).toBe('비행체 항법 장치 2 필요 (보유 0)');
    expect(dayLabel(0)).toBe('1개월 차 1일');
    expect(dayLabel(31)).toBe('2개월 차 2일');
  });
});
