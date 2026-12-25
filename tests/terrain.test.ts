// 전장 바닥(src/presentation/terrain): 결정적 배치, 구획 경계 연속성, 배경 밝기 상한, 장소 선택.
import { describe, expect, it } from 'vitest';
import { REGIONS, STORY_MISSIONS } from '../src/content/missions';
import { NoiseField, vnoise } from '../src/terrain/noise';
import { LIGHT_CAP, PixelBuf } from '../src/terrain/pixelBuf';
import { CHAPTER_PLACES, PLACE_IDS, placeForMission, SITE_PLACES } from '../src/terrain/places';
import { createScene } from '../src/terrain/scenes';
import { StreetScene } from '../src/terrain/streets';
import { STREET_STYLES } from '../src/terrain/styles';

const paint = (scene: ReturnType<typeof createScene>, x: number, y: number, size = 64): Uint8ClampedArray => {
  const b = new PixelBuf(size);
  b.moveTo(x, y);
  scene.paint(b);
  return b.data;
};
const listing = (place: (typeof PLACE_IDS)[number], seed: number): string =>
  createScene(place, seed)
    .features(-400, -400, 400, 400)
    .map((f) => `${f.kind}@${f.x.toFixed(2)},${f.y.toFixed(2)}`)
    .join('|');

describe('전장 바닥 배치', () => {
  it.each(PLACE_IDS)('%s: 같은 시드면 배치와 픽셀이 같고, 다른 시드면 다르다', (place) => {
    expect(listing(place, 42)).toBe(listing(place, 42));
    expect(listing(place, 42)).not.toBe(listing(place, 43));
    expect(paint(createScene(place, 42), -32, -32)).toEqual(paint(createScene(place, 42), -32, -32));
  });

  it.each(PLACE_IDS)('%s: 그리는 순서·구획 나눔과 무관하게 같은 픽셀이 나온다 (경계가 이어진다)', (place) => {
    const whole = paint(createScene(place, 9), -64, -64, 128);
    const other = createScene(place, 9);
    paint(other, 900, -700); // 먼 곳을 먼저 그려도
    for (const [ox, oy] of [[64, 64], [0, 64], [64, 0], [0, 0]]) {
      const part = paint(other, -64 + ox, -64 + oy, 64);
      for (let y = 0; y < 64; y++) {
        const o = ((y + oy) * 128 + ox) * 4;
        expect(part.subarray(y * 256, y * 256 + 256)).toEqual(whole.subarray(o, o + 256));
      }
    }
  });

  it('지형물이 배치 탐색 여유(MAX_FEATURE_R)를 넘지 않아 잘리지 않는다', () => {
    for (const place of PLACE_IDS) {
      const s = createScene(place, 5);
      const all = s.features(-1500, -1500, 1500, 1500);
      // 칸 밖으로 멀리 나간 지형물이 있으면 구획마다 보였다 안 보였다 한다: 좁은 창으로 다시 찾아 모두 나오는지 본다
      for (const f of all.filter((_, i) => i % 7 === 0)) {
        const edge = s.features(f.x + f.r - 2, f.y - 1, f.x + f.r - 1, f.y + 1);
        expect(edge.some((g) => g.kind === f.kind && g.x === f.x && g.y === f.y), `${place}/${f.kind} r=${f.r}`).toBe(true);
      }
    }
  });

  it('추락 현장에는 선체가 하나 있고, 잔해 낙하 지대에는 선체 없이 조각만 더 많이 박혀 있다', () => {
    const count = (place: 'crash' | 'debris', kind: string): number => {
      let n = 0;
      for (let seed = 1; seed <= 6; seed++) n += createScene(place, seed).features(-1200, -1200, 1200, 1200).filter((f) => f.kind === kind).length;
      return n;
    };
    expect(count('crash', 'hull')).toBe(6); // 시드마다 하나
    expect(count('debris', 'hull')).toBe(0);
    expect(count('debris', 'shard')).toBeGreaterThan(count('crash', 'shard'));
  });

  it('도로망: 이웃 구획의 쓰임새가 줄지어 반복되지 않고 구획이 뒤집히지 않는다', () => {
    for (const style of Object.values(STREET_STYLES)) {
      const s = new StreetScene(77, style);
      let same = 0;
      let n = 0;
      for (let j = -10; j < 10; j++) {
        for (let i = -10; i < 10; i++) {
          const r = s.block(i, j);
          expect(r.x1 - r.x0).toBeGreaterThan(150);
          expect(r.y1 - r.y0).toBeGreaterThan(120);
          n++;
          if (s.lot(i, j) === s.lot(i - 1, j) && s.lot(i, j) === s.lot(i - 2, j)) same++;
        }
      }
      expect(same / n).toBeLessThan(0.08);
    }
  });

  it('배경은 어둡다: 평균 밝기와 가장 밝은 픽셀에 상한이 있다', () => {
    for (const place of PLACE_IDS) {
      const s = createScene(place, 42);
      let sum = 0;
      let bright = 0;
      let n = 0;
      for (const [x, y] of [[-128, -128], [0, 0], [300, 160], [-420, 200]]) {
        const d = paint(s, x, y, 128);
        for (let o = 0; o < d.length; o += 4) {
          const l = 0.299 * d[o] + 0.587 * d[o + 1] + 0.114 * d[o + 2];
          sum += l;
          n++;
          if (l > LIGHT_CAP) bright++;
        }
      }
      expect(sum / n, `${place} 평균`).toBeLessThan(56);
      expect(bright / n, `${place} 밝은 픽셀 비율`).toBeLessThan(0.01);
    }
  });

  it('바탕은 차갑고 빛이 닿은 곳만 따뜻하다 (도시 외곽)', () => {
    const s = createScene('suburb', 42);
    const lamp = s.features(-600, -600, 600, 600).find((f) => f.kind === 'lamplight')!;
    const mean = (d: Uint8ClampedArray): number => { let r = 0; for (let o = 0; o < d.length; o += 4) r += d[o] - d[o + 2]; return (r * 4) / d.length; };
    expect(mean(paint(s, Math.round(lamp.x) - 16, Math.round(lamp.y) - 16, 32))).toBeGreaterThan(0); // 빨강 > 파랑
    expect(mean(paint(s, -128, -128, 256))).toBeLessThan(0);
  });

  it('담·건물 외곽·폐차 자리를 월드 단위로 꺼낼 수 있고, 같은 시드면 같다', () => {
    const at = (seed: number) => createScene('suburb', seed).obstacles(-2000, -2000, 2000, 2000);
    const list = at(42);
    expect(new Set(list.map((o) => o.kind))).toEqual(new Set(['building', 'wall', 'vehicle', 'barrier', 'sandbag']));
    expect(at(42)).toEqual(list);
    expect(at(43)).not.toEqual(list);
    // 차는 길이 40~50px = 80~100 월드 단위, 벽 토막은 짧은 부스러기를 뺀다
    for (const o of list) {
      if (o.kind === 'vehicle') expect(o.w === 80 || o.w === 100).toBe(true);
      if (o.kind === 'wall') expect(o.w).toBeGreaterThanOrEqual(16);
    }
    // 요청한 사각형 근처의 것만 나온다
    expect(createScene('suburb', 42).obstacles(0, 0, 400, 400).length).toBeLessThan(list.length / 4);
  });

  it('NoiseField 는 vnoise 와 같은 값을 준다', () => {
    const f = new NoiseField(16);
    const d = f.fill(-23, 57, 9, 4);
    for (const [i, j] of [[0, 0], [7, 3], [15, 15]]) expect(d[j * 16 + i]).toBeCloseTo(vnoise((-23 + i) / 9, (57 + j) / 9, 4), 5);
  });
});

describe('장소 선택', () => {
  const base = { story: false, region: '' };
  it('스토리 챕터 7개가 모두 자기 장소를 갖는다', () => {
    for (const m of STORY_MISSIONS) expect(CHAPTER_PLACES[m.chapterId], m.chapterId).toBeDefined();
    expect(placeForMission({ story: true, chapterId: 'ch1-first-signal', region: '도시 외곽' }, 1)).toBe('suburb');
  });
  it('일반 미션 현장이 모두 장소로 이어지고, "지역 · 현장" 표기도 찾는다', () => {
    for (const r of REGIONS) {
      expect(SITE_PLACES[r.id], r.id).toBeDefined();
      expect(placeForMission({ ...base, region: `북미 동부 · ${r.name}` }, 1)).toBe(SITE_PLACES[r.id]);
    }
  });
  it('추락지는 추락 현장, 공중 폭파한 비행체는 잔해 낙하 지대, 알 수 없는 현장은 시드로 정해진다', () => {
    expect(placeForMission({ ...base, origin: 'crash', region: '추락 지점' }, 3)).toBe('crash');
    expect(placeForMission({ ...base, origin: 'debris', region: '잔해 낙하 지대' }, 3)).toBe('debris');
    expect(placeForMission({ ...base, region: '시험장' }, 11)).toBe(placeForMission({ ...base, region: '시험장' }, 11));
    expect(new Set(Array.from({ length: 40 }, (_, s) => placeForMission({ ...base, region: '시험장' }, s))).size).toBeGreaterThan(3);
  });
});
