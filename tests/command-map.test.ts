// 지구 작전지도 (결정 49): 핀 배치(겹침·잘림 없음), 스토리 작전 지역 배정(시드 고정), 작전 종류 분류·브리핑 문구.
import { describe, expect, it } from 'vitest';
import { STRATEGY_REGIONS } from '../src/content/strategy';
import { STORY_MISSIONS } from '../src/content/missions';
import { buildVm, createMockCommand } from '../src/presentation/command/mock';
import { CATEGORY_META, CATEGORY_ORDER, assignStoryRegions, filterMissions, ignoreText, missionCategory, sortMissions, type MissionPinView } from '../src/presentation/command/model';
import { layoutPins, nearestEdgePoint, type PinBox } from '../src/presentation/command/pinLayout';

const W = 900;
const H = 430;

function overlaps(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean {
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0;
}

describe('핀 배치', () => {
  it('같은 지역에 몰린 핀도 서로 겹치지 않는다', () => {
    const pins: PinBox[] = Array.from({ length: 5 }, (_, i) => ({ id: `p${i}`, ax: 450, ay: 200, w: 90, h: 30 }));
    const out = layoutPins(pins, [], W, H);
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) expect(overlaps(out[i], out[j])).toBe(false);
  });

  it('북쪽 끝·가장자리 핀은 지도 안으로 들어온다', () => {
    const out = layoutPins(
      [
        { id: 'n', ax: 450, ay: 2, w: 90, h: 30 },
        { id: 'e', ax: W - 1, ay: 100, w: 90, h: 30 },
        { id: 'w', ax: 0, ay: H - 1, w: 90, h: 30 },
      ],
      [],
      W,
      H,
    );
    for (const p of out) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.y).toBeGreaterThanOrEqual(0);
      expect(p.x + p.w).toBeLessThanOrEqual(W);
      expect(p.y + p.h).toBeLessThanOrEqual(H);
    }
  });

  it('지역 이름표(장애물)를 피하고, 멀어진 핀은 연결선을 표시한다', () => {
    const label = { x: 400, y: 150, w: 100, h: 40 };
    const out = layoutPins([{ id: 'a', ax: 450, ay: 170, w: 60, h: 30 }], [label], W, H);
    expect(overlaps(out[0], label)).toBe(false);
    const crowd = layoutPins(Array.from({ length: 8 }, (_, i) => ({ id: `c${i}`, ax: 450, ay: 200, w: 90, h: 30 })), [], W, H);
    expect(crowd.some((p) => p.leader)).toBe(true);
  });

  it('같은 입력은 같은 배치 (결정적)', () => {
    const pins: PinBox[] = [
      { id: 'a', ax: 100, ay: 50, w: 70, h: 30 },
      { id: 'b', ax: 110, ay: 60, w: 70, h: 30 },
    ];
    expect(layoutPins(pins, [], W, H)).toEqual(layoutPins(pins, [], W, H));
  });

  it('지구본이 돌 때: 지난 자리가 비어 있으면 그대로 쓰고, 막히면 다시 고른다 (결정 74)', () => {
    const first = layoutPins([{ id: 'a', ax: 450, ay: 200, w: 60, h: 30 }], [], W, H);
    expect(first[0].slot).toBe(0);
    // 기준점이 조금 움직여 다른 후보가 먼저 비게 되어도, 지난 자리(2번)가 비어 있으면 유지
    const kept = layoutPins([{ id: 'a', ax: 455, ay: 204, w: 60, h: 30, prefer: 2 }], [], W, H);
    expect(kept[0].slot).toBe(2);
    // 지난 자리를 이름표가 막으면 빈 자리로 옮긴다
    const blocked = layoutPins([{ id: 'a', ax: 455, ay: 204, w: 60, h: 30, prefer: 2 }], [{ x: 0, y: 0, w: 455, h: 210 }], W, H);
    expect(blocked[0].slot).not.toBe(2);
    expect(overlaps(blocked[0], { x: 0, y: 0, w: 455, h: 210 })).toBe(false);
  });

  it('연결선 끝은 상자 가장자리', () => {
    expect(nearestEdgePoint({ x: 10, y: 10, w: 20, h: 10 }, 0, 0)).toEqual({ x: 10, y: 10 });
    expect(nearestEdgePoint({ x: 10, y: 10, w: 20, h: 10 }, 50, 15)).toEqual({ x: 30, y: 15 });
  });
});

describe('스토리 작전 지역 배정', () => {
  const n = STORY_MISSIONS.length;

  it('본부가 아닌 지역, 1장은 본부와 같은 권역, 장마다 다른 지역', () => {
    for (const hq of ['asia-east', 'na-east', 'eu-west', 'af-south', 'sa-north']) {
      for (const seed of [1, 42, 9999, 123456789]) {
        const plan = assignStoryRegions(seed, hq, STRATEGY_REGIONS, n);
        expect(plan).toHaveLength(n);
        expect(plan).not.toContain(hq);
        expect(new Set(plan).size).toBe(n);
        const area = (id: string): string | undefined => STRATEGY_REGIONS.find((r) => r.id === id)?.area;
        expect(area(plan[0])).toBe(area(hq));
      }
    }
  });

  it('같은 시드·본부 → 같은 배정 (저장 후 다시 불러와도 같다), 시드가 다르면 대체로 다르다', () => {
    expect(assignStoryRegions(77, 'asia-east', STRATEGY_REGIONS, n)).toEqual(assignStoryRegions(77, 'asia-east', STRATEGY_REGIONS, n));
    const plans = new Set([1, 2, 3, 4, 5, 6].map((s) => assignStoryRegions(s, 'asia-east', STRATEGY_REGIONS, n).join(',')));
    expect(plans.size).toBeGreaterThan(3);
  });
});

describe('작전 종류·브리핑', () => {
  const pin = (p: Partial<MissionPinView>): MissionPinView => ({
    id: 'x',
    origin: 'abduction',
    kind: 'recover',
    title: 't',
    regionId: 'eu-west',
    hoursLeft: 30,
    rewardsText: [],
    panicIfIgnored: {},
    ...p,
  });

  it('출처 → 분류 (스토리·일반·추락지·잔해·불시착·구조·자원), 범례 8종, 분류마다 모양이 다르다', () => {
    expect(missionCategory(pin({ origin: 'story', kind: 'rescue' }))).toBe('story');
    expect(missionCategory(pin({ origin: 'crash' }))).toBe('crash');
    expect(missionCategory(pin({ origin: 'landed' }))).toBe('crash');
    expect(missionCategory(pin({ origin: 'debris' }))).toBe('debris');
    expect(missionCategory(pin({ origin: 'grounded', kind: 'raid' }))).toBe('grounded');
    expect(missionCategory(pin({ origin: 'rescue' }))).toBe('rescue');
    expect(missionCategory(pin({ origin: 'supply' }))).toBe('supply');
    expect(missionCategory(pin({ origin: 'terror' }))).toBe('general');
    expect(missionCategory(pin({ origin: 'general' }))).toBe('general');
    // 잔해 지대와 불시착이 추락지와 따로 생겨 8종
    expect(CATEGORY_ORDER).toHaveLength(8);
    expect(new Set(CATEGORY_ORDER.map((k) => CATEGORY_META[k].shape)).size).toBe(8);
  });

  it('정렬: 스토리 먼저, 그다음 남은 시간이 짧은 순 / 거르개', () => {
    const ms = [pin({ id: 'a', hoursLeft: 40 }), pin({ id: 's', origin: 'story', hoursLeft: null }), pin({ id: 'b', hoursLeft: 5 })];
    expect(sortMissions(ms).map((m) => m.id)).toEqual(['s', 'b', 'a']);
    expect(filterMissions(ms, 'story').map((m) => m.id)).toEqual(['s']);
    expect(filterMissions(ms, 'other').map((m) => m.id)).toEqual(['a', 'b']);
  });

  it('방치 문구: 스토리는 시한 없음, 납치는 공포 예고', () => {
    const vm = buildVm(createMockCommand());
    expect(ignoreText(vm, pin({ origin: 'story', hoursLeft: null }))).toContain('시한 없음');
    expect(ignoreText(vm, pin({ panicIfIgnored: { 'eu-west': 2 } }))).toContain('공포');
  });
});
