// 지휘소 지구본(결정 74): 정사영 투영·역투영(선택 판정)·가장자리 표시·항로·밤낮·끌기 계산.
import { CONTACT_LOOP_DEG, contactPosition, drawPings } from '../src/presentation/command/globeFx';
import { describe, expect, it } from 'vitest';
import {
  angularDistance,
  viewBasis,
  clampView,
  destination,
  dragView,
  edgePoint,
  fitView,
  greatCirclePoint,
  headingToBearing,
  lerpView,
  mapToLonLat,
  nightness,
  project,
  sunLon,
  unproject,
  wrapLon,
  type GlobeFrame,
  type GlobeView,
} from '../src/presentation/command/globe';
import { regionGrid } from '../src/presentation/command/geo';
import { regionIndexAtScreen } from '../src/presentation/command/map';
import { buildVm, createMockCommand } from '../src/presentation/command/mock';
import { lonLatToMap } from '../src/presentation/command/geo';

const F: GlobeFrame = { cx: 400, cy: 250, r: 200 };
const V: GlobeView = { lon: 127, lat: 37, zoom: 1 };

describe('지구본 투영 (정사영)', () => {
  it('보는 방향의 점은 가운데, 깊이 1', () => {
    const p = project(127, 37, V, F);
    expect(p.x).toBeCloseTo(400, 6);
    expect(p.y).toBeCloseTo(250, 6);
    expect(p.z).toBeCloseTo(1, 6);
  });

  it('동쪽은 오른쪽, 북쪽은 위, 정반대편은 뒷면', () => {
    expect(project(137, 37, V, F).x).toBeGreaterThan(400);
    expect(project(127, 47, V, F).y).toBeLessThan(250);
    expect(project(127 - 180, -37, V, F).z).toBeCloseTo(-1, 6);
    // 90도 떨어진 점은 가장자리(깊이 0)
    const side = project(127 + 90, 0, { lon: 127, lat: 0, zoom: 1 }, F);
    expect(side.z).toBeCloseTo(0, 6);
    expect(Math.hypot(side.x - 400, side.y - 250)).toBeCloseTo(200, 6);
  });

  it('앞면의 점은 투영 → 역투영으로 같은 경위도 (선택 판정)', () => {
    for (const [lon, lat] of [
      [127, 37],
      [100, 10],
      [160, 60],
      [80, -20],
      [-170, 50],
    ] as const) {
      const v: GlobeView = { lon: 150, lat: 30, zoom: 1 };
      const p = project(lon, lat, v, F);
      if (p.z <= 0) continue;
      const back = unproject(p.x, p.y, v, F)!;
      expect(back.lat).toBeCloseTo(lat, 5);
      expect(wrapLon(back.lon - lon)).toBeCloseTo(0, 5);
    }
  });

  it('지구본 밖을 누르면 null, 가운데를 누르면 보는 방향', () => {
    expect(unproject(400 + 201, 250, V, F)).toBeNull();
    expect(unproject(0, 0, V, F)).toBeNull();
    const c = unproject(400, 250, V, F)!;
    expect(c.lon).toBeCloseTo(127, 6);
    expect(c.lat).toBeCloseTo(37, 6);
  });

  it('평면 지도 좌표 ↔ 경위도 (RegionView.mapX·mapY)', () => {
    const m = lonLatToMap(-74, 40.7);
    const ll = mapToLonLat(m.mapX, m.mapY);
    expect(ll.lon).toBeCloseTo(-74, 6);
    expect(ll.lat).toBeCloseTo(40.7, 6);
  });
});

describe('뒷면 표지의 가장자리 표시', () => {
  it('뒷면 점 쪽 가장자리 바깥에, 화살표는 그쪽을 향한다', () => {
    const v: GlobeView = { lon: 0, lat: 0, zoom: 1 };
    // 경도 120: 오른쪽 뒤편
    const p = project(120, 0, v, F);
    expect(p.z).toBeLessThan(0);
    const e = edgePoint(p, F, 14);
    expect(e.x).toBeCloseTo(400 + 214, 6);
    expect(e.y).toBeCloseTo(250, 6);
    expect(e.angle).toBeCloseTo(0, 6);
    // 정반대편은 방향이 없으므로 위쪽
    const anti = edgePoint(project(180, 0, v, F), F, 10);
    expect(anti.y).toBeCloseTo(250 - 210, 6);
  });
});

describe('항로와 보기 이동', () => {
  it('대권 보간: 양 끝은 두 점, 가운데는 두 점에서 같은 거리', () => {
    const a = { lon: 127, lat: 37 };
    const b = { lon: -74, lat: 40 };
    expect(angularDistance(greatCirclePoint(a, b, 0), a)).toBeLessThan(1e-4);
    expect(angularDistance(greatCirclePoint(a, b, 1), b)).toBeLessThan(1e-4);
    const mid = greatCirclePoint(a, b, 0.5);
    expect(angularDistance(mid, a)).toBeCloseTo(angularDistance(mid, b), 6);
    // 서울 → 뉴욕 대권은 북극권 쪽으로 올라간다
    expect(mid.lat).toBeGreaterThan(60);
  });

  it('방위각으로 나아간 점, 평면 화면 방향 → 방위각', () => {
    const d = destination({ lon: 0, lat: 0 }, 90, 10);
    expect(d.lon).toBeCloseTo(10, 6);
    expect(d.lat).toBeCloseTo(0, 6);
    expect(headingToBearing(0)).toBeCloseTo(90, 6); // 오른쪽 = 동
    expect(headingToBearing(-Math.PI / 2)).toBeCloseTo(0, 6); // 위쪽 = 북
    expect(headingToBearing(Math.PI / 2)).toBeCloseTo(180, 6); // 아래쪽 = 남
  });

  it('보기 보간은 날짜 변경선을 가로질러 가까운 쪽으로 돈다', () => {
    const v = lerpView({ lon: 170, lat: 0, zoom: 1 }, { lon: -170, lat: 20, zoom: 2 }, 0.5);
    expect(v.lon).toBeCloseTo(180, 6);
    expect(v.lat).toBeCloseTo(10, 6);
    expect(v.zoom).toBeCloseTo(1.5, 6);
  });

  it('보기 범위: 위도·배율 제한, 경도 감기', () => {
    expect(clampView({ lon: 190, lat: 89, zoom: 9 })).toEqual({ lon: -170, lat: 65, zoom: 2.4 });
    expect(clampView({ lon: -540, lat: -80, zoom: 0 })).toEqual({ lon: 180, lat: -50, zoom: 0.85 });
  });

  it('끌기: 오른쪽으로 끌면 서쪽이 보이고(경도 감소), 아래로 끌면 북쪽이 보인다', () => {
    const v = dragView({ lon: 0, lat: 0, zoom: 1 }, 50, 30, 200);
    expect(v.lon).toBeLessThan(0);
    expect(v.lat).toBeGreaterThan(0);
  });
});

describe('밤낮', () => {
  it('정오에는 경도 0 이 낮, 반대편이 밤. 1시간에 15도', () => {
    expect(sunLon(12)).toBe(0);
    expect(sunLon(18)).toBe(-90);
    expect(nightness(0, 0, 12)).toBe(0);
    expect(nightness(180, 0, 12)).toBe(1);
    expect(nightness(0, 0, 0)).toBe(1);
    // 해 질 녘(태양에서 90도)은 반쯤 어둡다
    expect(nightness(-90, 0, 0)).toBeGreaterThan(0);
    expect(nightness(-90, 0, 0)).toBeLessThan(1);
  });
});

describe('지구본 화면 점 → 지역 판정 (지도 클릭)', () => {
  const regions = buildVm(createMockCommand()).regions;
  const cells = regionGrid(regions);
  const f: GlobeFrame = { cx: 400, cy: 200, r: 180 };

  it('어느 지역을 가운데로 돌려도 화면 가운데를 누르면 그 지역이 잡힌다', () => {
    for (const [i, r] of regions.entries()) {
      const v: GlobeView = { ...mapToLonLat(r.mapX, r.mapY), zoom: 1 };
      expect(regionIndexAtScreen(cells, f.cx, f.cy, v, f), r.id).toBe(i);
    }
  });

  it('투영한 지역 기준점을 누르면 (회전·확대 상태와 상관없이) 그 지역이 잡힌다', () => {
    const v: GlobeView = { lon: 20, lat: 20, zoom: 1.6 };
    for (const [i, r] of regions.entries()) {
      const ll = mapToLonLat(r.mapX, r.mapY);
      const p = project(ll.lon, ll.lat, v, f);
      if (p.z <= 0.12) continue; // 뒷면은 누를 수 없다
      expect(regionIndexAtScreen(cells, p.x, p.y, v, f), r.id).toBe(i);
    }
  });

  it('지구본 밖과 바다는 지역이 없다', () => {
    const v: GlobeView = { lon: -150, lat: 0, zoom: 1 }; // 태평양 한가운데
    expect(regionIndexAtScreen(cells, f.cx, f.cy, v, f)).toBe(-1);
    expect(regionIndexAtScreen(cells, f.cx + f.r + 5, f.cy, v, f)).toBe(-1);
  });
});

describe('여러 지점 한 화면에 (여러 지역 사건)', () => {
  const f: GlobeFrame = { cx: 400, cy: 200, r: 180 };
  it('한 지점이면 그 지점을 가운데, 최대 배율', () => {
    const v = fitView([{ lon: 30, lat: 10 }], 1.6);
    expect(v.lon).toBeCloseTo(30);
    expect(v.lat).toBeCloseTo(10);
    expect(v.zoom).toBeCloseTo(1.6);
  });
  it('세 지점이 모두 앞면, 지구본 반지름의 85% 안에 든다', () => {
    const pts = [
      { lon: -40, lat: -15 },
      { lon: 25, lat: 50 },
      { lon: 15, lat: 25 },
    ];
    const v = fitView(pts, 1.6);
    const fr = { ...f, r: f.r * v.zoom };
    for (const p of pts) {
      const q = project(p.lon, p.lat, v, fr);
      expect(q.z).toBeGreaterThan(0.12);
      expect(Math.hypot(q.x - fr.cx, q.y - fr.cy)).toBeLessThanOrEqual(f.r * 0.85 + 1e-6);
    }
    expect(v.zoom).toBeLessThan(1.6);
  });
  it('날짜 변경선 양쪽 지점의 가운데는 변경선 근처', () => {
    const v = fitView([{ lon: 170, lat: 0 }, { lon: -170, lat: 0 }], 1.6);
    expect(Math.abs(wrapLon(v.lon - 180))).toBeLessThan(1e-6 + 1);
  });
  it('정반대 두 지점도 오류 없이 첫 지점을 가운데로', () => {
    const v = fitView([{ lon: 0, lat: 0 }, { lon: 180, lat: 0 }], 1.6);
    expect(v.lon).toBeCloseTo(0);
    expect(v.zoom).toBeGreaterThanOrEqual(0.85);
  });
});

describe('지구본 연출 (결정 88)', () => {
  it('비행체 표시 자리는 지역 기준점 둘레 고리 위에 있고 시간에 따라 움직인다', () => {
    const at = { lon: 10, lat: 45 };
    const a = contactPosition(at, 1, 0);
    const b = contactPosition(at, 1, 5);
    expect(angularDistance(at, a)).toBeCloseTo(CONTACT_LOOP_DEG, 3);
    expect(angularDistance(at, b)).toBeCloseTo(CONTACT_LOOP_DEG, 3);
    expect(angularDistance(a, b)).toBeGreaterThan(0.1);
  });
  it('시작 전(나이 음수) 신호 고리는 그리지 않는다 (음수 반지름 오류 없음)', () => {
    const calls: number[] = [];
    const g = new Proxy(
      {},
      {
        get: (_t, k) => (k === 'arc' ? (_x: number, _y: number, r: number) => calls.push(r) : () => undefined),
        set: () => true,
      },
    ) as unknown as CanvasRenderingContext2D;
    const v = { lon: 0, lat: 0, zoom: 1 };
    drawPings(g, [{ lon: 0, lat: 0, age: -0.3, rgb: '1, 2, 3' }, { lon: 0, lat: 0, age: 0.5, rgb: '1, 2, 3' }], viewBasis(v), { cx: 100, cy: 100, r: 80 }, false);
    expect(calls.length).toBe(3);
    expect(calls.every((r) => r > 0)).toBe(true);
  });
});
