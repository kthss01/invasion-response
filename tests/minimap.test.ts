// 미니맵과 목표 화살표의 표시 자료 (결정 66): 작전별 표식, 테두리 투영, 적 밀도, 야간 규칙, 화살표 자리.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS, type ChapterDef } from '../src/content/chapters';
import { DEBRIS_OPERATION } from '../src/content/debrisMission';
import { GENERAL_OPERATIONS } from '../src/content/operations';
import { createEnemy } from '../src/simulation/enemies';
import { callDropship } from '../src/simulation/dropship';
import { step } from '../src/simulation/simulation';
import type { RunState } from '../src/simulation/state';
import { fieldMarkers, metersText, nearestTarget, objectiveMarkers, type MapMarker, type MarkerKind } from '../src/presentation/guide/markers';
import { GUIDE_BOX, markerVisible, placeGuides, type GuideView, type PlacedGuide, type Rect } from '../src/presentation/guide/placeGuides';
import { DENSITY_CELL, enemyDensity, mapView, minimapSize, minimapTerrain, nextMode, normalizeMode, pinToMap } from '../src/presentation/minimap/minimapModel';
import { damageSoldier } from '../src/simulation/squad';
import { quietBalance, soldier, squadRun } from './helpers';

const quiet = (chapter: ChapterDef, squad = 1): RunState =>
  squadRun(quietBalance(), Array.from({ length: squad }, (_, i) => soldier({ id: `s${i}` })), 7, chapter);
const byKind = (list: readonly MapMarker[], kind: MarkerKind): MapMarker[] => list.filter((m) => m.kind === kind);
const at = (m: { x: number; y: number }): [number, number] => [m.x, m.y];

describe('작전별 표식', () => {
  it('회수: 남은 잔해가 모두 나오고, 주운 것은 빠지며, 다 모으면 후송 지점이 갈 곳이 된다', () => {
    const s = quiet(CHAPTERS[1]);
    const o = s.objective;
    if (o.kind !== 'recover') throw new Error('회수 작전이 아니다');
    let m = objectiveMarkers(s);
    expect(byKind(m, 'debris').map(at)).toEqual(o.debris.map(at));
    expect(byKind(m, 'evac')[0]).toMatchObject({ dim: true, guide: 'none' });
    expect(nearestTarget(m, 0, 0)?.kind).toBe('debris');
    o.debris[0].collected = true;
    expect(byKind(objectiveMarkers(s), 'debris')).toHaveLength(o.debris.length - 1);
    for (const d of o.debris) d.collected = true;
    o.collected = o.debris.length;
    m = objectiveMarkers(s);
    expect(nearestTarget(m, 0, 0)).toMatchObject({ kind: 'evac', x: o.extraction.x, y: o.extraction.y });
  });

  it('잔해 지대: 필요한 만큼 모으면 후송이 갈 곳이고, 남은 조각은 작은 화살표로 남는다', () => {
    const s = quiet(DEBRIS_OPERATION);
    const o = s.objective;
    if (o.kind !== 'recover') throw new Error('회수 작전이 아니다');
    for (let i = 0; i < o.need; i++) o.debris[i].collected = true;
    o.collected = o.need;
    for (const opened of [false, true]) {
      if (opened) callDropship(s, 'objective');
      const m = objectiveMarkers(s);
      expect(m.filter((x) => x.guide === 'target').map((x) => x.kind)).toEqual(['evac']);
      expect(byKind(m, 'debris').map((x) => [x.guide, x.label])).toEqual(Array.from({ length: 4 }, () => ['side', '추가 조각']));
    }
  });

  it('철수로 후송 지점이 열리면 갈 곳은 하나뿐이고, 남은 잔해는 미니맵에만 남는다', () => {
    const s = quiet(CHAPTERS[1]);
    callDropship(s, 'abort');
    const m = objectiveMarkers(s);
    expect(m.filter((x) => x.guide === 'target').map((x) => [x.kind, x.label])).toEqual([['evac', '철수']]);
    expect(byKind(m, 'debris').every((x) => x.guide === 'none')).toBe(true);
    expect(byKind(m, 'evac')).toHaveLength(1);
  });

  it('구조: 기다리는 시민만 나오고, 인원을 채운 뒤 보스가 남으면 보스가 갈 곳이다 (챕터 4)', () => {
    const s = quiet(CHAPTERS[3]);
    const o = s.objective;
    if (o.kind !== 'rescue') throw new Error('구조 작전이 아니다');
    expect(byKind(objectiveMarkers(s), 'civilian')).toHaveLength(o.civilians.length);
    for (let i = 0; i < o.def.required; i++) o.civilians[i].state = 'following';
    o.following = o.def.required;
    s.boss = createEnemy(s, 'brute', 500, 0);
    const m = objectiveMarkers(s);
    expect(byKind(m, 'civilian')).toHaveLength(o.civilians.length - o.def.required);
    expect(nearestTarget(m, 0, 0)?.kind).toBe('boss');
  });

  it('거점 파괴: 구조물을 세우기 전에도 자리가 나오고, 부서지면 빠진다', () => {
    const s = quiet(GENERAL_OPERATIONS.destroy!);
    expect(byKind(objectiveMarkers(s), 'structure')).toHaveLength(3);
    step(s);
    const o = s.objective;
    if (o.kind !== 'destroy') throw new Error('파괴 작전이 아니다');
    o.structures[0].alive = false;
    expect(byKind(objectiveMarkers(s), 'structure').map(at)).toEqual(o.structures.slice(1).map(at));
  });

  it('확산 저지: 전원 장치를 필요한 만큼 끄면 본체가 갈 곳이 되고, 실패하면 모두 사라진다', () => {
    const s = quiet(GENERAL_OPERATIONS.defuse!);
    const o = s.objective;
    if (o.kind !== 'defuse') throw new Error('확산 저지가 아니다');
    let m = objectiveMarkers(s);
    expect(byKind(m, 'node')).toHaveLength(o.nodes.length);
    expect(byKind(m, 'core')[0]).toMatchObject({ dim: true, guide: 'none' });
    for (let i = 0; i < o.def.required; i++) o.nodes[i].done = true;
    o.cut = o.def.required;
    m = objectiveMarkers(s);
    expect(byKind(m, 'node')).toHaveLength(0);
    expect(nearestTarget(m, 0, 0)?.kind).toBe('core');
    o.failed = true;
    expect(objectiveMarkers(s)).toHaveLength(0);
  });

  it('호송: 차량이 갈 곳이고, 바로 앞의 막힌 길만 작은 화살표를 받는다', () => {
    const s = quiet(GENERAL_OPERATIONS.escort!);
    const o = s.objective;
    if (o.kind !== 'escort') throw new Error('호송이 아니다');
    const m = objectiveMarkers(s);
    expect(nearestTarget(m, 9999, 9999)?.kind).toBe('vehicle');
    expect(byKind(m, 'block').map((b) => b.guide)).toEqual(['side', 'none', 'none']);
    expect(byKind(m, 'goal')).toHaveLength(1);
    o.vehicle.halt = 'block';
    expect(byKind(objectiveMarkers(s), 'vehicle')[0].urgent).toBe(true);
  });

  it('포획 대상과 쓰러진 대원이 나온다', () => {
    const s = quiet(CHAPTERS[2], 2);
    const o = s.objective;
    if (o.kind !== 'capture') throw new Error('포획 작전이 아니다');
    expect(byKind(objectiveMarkers(s), 'capture')).toHaveLength(0); // 등장 전
    o.target = createEnemy(s, 'brute', 700, 0);
    damageSoldier(s, s.squad[1], 1e9);
    const m = objectiveMarkers(s);
    expect(byKind(m, 'capture').map(at)).toEqual([[700, 0]]);
    expect(byKind(m, 'downed')[0]).toMatchObject({ guide: 'side', x: s.squad[1].x, y: s.squad[1].y });
  });

  it('표식을 만들어도 상태가 바뀌지 않는다', () => {
    const s = quiet(CHAPTERS[1]);
    const before = JSON.stringify([s.objective, s.squad, s.loot, s.tick, s.rng]);
    objectiveMarkers(s);
    fieldMarkers(s);
    enemyDensity(s, mapView('small', { w: 200, h: 150 }, 0, 0));
    expect(JSON.stringify([s.objective, s.squad, s.loot, s.tick, s.rng])).toBe(before);
  });
});

describe('야간 작전 (챕터 4)', () => {
  it('일반 적의 밀도를 주지 않고, 지휘 개체와 전리품은 시야 안의 것만 준다', () => {
    const drop = (x: number, id: number) => ({ id, x, y: 0, key: 'sample', amount: 1, alive: true, tick: 0 });
    const build = (chapter: ChapterDef): RunState => {
      const s = quiet(chapter);
      for (const x of [100, 900]) {
        createEnemy(s, 'chaser', x, 50);
        createEnemy(s, 'brute', x, 0).commander = true;
      }
      s.loot.drops.push(drop(100, 1), drop(900, 2));
      return s;
    };
    const v = mapView('small', { w: 200, h: 150 }, 0, 0);
    const night = build(CHAPTERS[3]);
    expect(enemyDensity(night, v)).toBeNull();
    expect(fieldMarkers(night).map((m) => [m.kind, m.x])).toEqual([['loot', 100], ['commander', 100]]);
    expect(byKind(objectiveMarkers(night), 'civilian').length).toBeGreaterThan(0); // 목표는 그대로 보인다
    const day = build(CHAPTERS[1]);
    expect(enemyDensity(day, v)).not.toBeNull();
    expect(fieldMarkers(day)).toHaveLength(4);
  });
});

describe('미니맵 투영과 밀도', () => {
  it('범위 안은 제자리, 밖은 같은 방향의 테두리에 붙인다', () => {
    const v = mapView('small', { w: 200, h: 150 }, 1000, -500);
    expect(pinToMap(v, 1000, -500, 10)).toMatchObject({ x: 100, y: 75, pinned: false });
    for (const [dx, dy] of [[9000, 0], [0, -9000], [5000, 4000], [-3000, 6000]]) {
      const p = pinToMap(v, 1000 + dx, -500 + dy, 10);
      expect(p.pinned).toBe(true);
      expect(p.x).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(p.x).toBeLessThanOrEqual(190 + 1e-6);
      expect(p.y).toBeGreaterThanOrEqual(10 - 1e-6);
      expect(p.y).toBeLessThanOrEqual(140 + 1e-6);
      expect(Math.atan2(p.y - 75, p.x - 100)).toBeCloseTo(Math.atan2(dy, dx), 5);
    }
  });

  it('일반 적만 칸별로 센다. 구조물·지휘 개체·보스는 세지 않고, 버퍼를 다시 써도 앞의 수가 남지 않는다', () => {
    const s = quiet(CHAPTERS[1]);
    for (let i = 0; i < 5; i++) createEnemy(s, 'chaser', 310 + i, 310);
    createEnemy(s, 'brute', 310, 310).commander = true;
    createEnemy(s, 'brute', 310, 310).fixed = true;
    createEnemy(s, 'chaser', 99999, 0); // 범위 밖
    const v = mapView('small', { w: 200, h: 150 }, 0, 0);
    const d = enemyDensity(s, v)!;
    const sum = (): number => d.counts.slice(0, d.cols * d.rows).reduce((a, b) => a + b, 0);
    const i = Math.floor((310 - d.x0) / DENSITY_CELL);
    const j = Math.floor((310 - d.y0) / DENSITY_CELL);
    expect(d.counts[j * d.cols + i]).toBe(5);
    expect(sum()).toBe(5);
    expect(enemyDensity(s, v, d.counts)!.counts).toBe(d.counts);
    expect(sum()).toBe(5);
  });

  it('크기: 확인 해상도에서 화면 안에 들어오고, 열린 전장의 지형 층은 비어 있다', () => {
    for (const [w, h] of [[1280, 720], [1366, 768], [1920, 1080]]) {
      const small = minimapSize('small', w, h);
      const large = minimapSize('large', w, h);
      expect(large.w).toBeGreaterThan(small.w);
      expect(170 + large.h + 90).toBeLessThan(h - 90); // 위 상자 + 지도 + 범례가 아래 버튼 위에서 끝난다
      expect(large.w).toBeLessThanOrEqual((w - 600) / 2 - 12); // 가운데 목표 줄(600px)과 겹치지 않는다
    }
    expect(minimapSize('small', 1024, 768).w).toBeLessThanOrEqual((1024 - 600) / 2 - 12); // 작은 창
    expect(minimapTerrain(quiet(CHAPTERS[1]))).toBeNull();
  });

  it('V 키는 작게 → 크게 → 숨김을 돌고, 모르는 저장값은 작게로 읽는다', () => {
    expect([nextMode('small'), nextMode('large'), nextMode('hidden')]).toEqual(['large', 'hidden', 'small']);
    expect([normalizeMode(null), normalizeMode('hidden'), normalizeMode('x')]).toEqual(['small', 'hidden', 'small']);
  });
});

describe('화살표 자리', () => {
  const view: GuideView = { cx: 640, cy: 360, halfW: 640, halfH: 360, scale: 1 };
  // 1280×720 에서 잰 HUD: 분대 카드, 시간, 목표 줄, 아이템 바
  const hud: Rect[] = [
    { left: 268, top: 2, right: 1012, bottom: 94 },
    { left: 663, top: 94, right: 817, bottom: 163 },
    { left: 336, top: 160, right: 944, bottom: 216 },
    { left: 398, top: 650, right: 882, bottom: 716 },
  ];
  const mk = (kind: MarkerKind, x: number, y: number, guide: MapMarker['guide'] = 'target'): MapMarker => ({ kind, x, y, label: kind, guide });
  const box = (g: PlacedGuide): Rect => {
    const b = GUIDE_BOX[g.size];
    return { left: g.x - b.w / 2, right: g.x + b.w / 2, top: g.y - b.h / 2, bottom: g.y + b.h / 2 };
  };
  const hit = (a: Rect, b: Rect): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

  it('어느 방향의 목표든 화살표가 화면 안에 있고 HUD 와 겹치지 않는다', () => {
    for (let k = 0; k < 72; k++) {
      const a = (k * Math.PI) / 36;
      const [g] = placeGuides([mk('debris', Math.cos(a) * 1500, Math.sin(a) * 1500)], 0, 0, view, hud);
      expect(g.size).toBe('main');
      const b = box(g);
      expect(b.left >= 0 && b.top >= 0 && b.right <= 1280 && b.bottom <= 720).toBe(true);
      expect(hud.some((r) => hit(b, r))).toBe(false);
      expect(Math.cos(Math.atan2(g.y - 360, g.x - 640) - a)).toBeCloseTo(1, 5); // 방향은 그대로
    }
  });

  it('보이는 목표에는 화살표가 없고, HUD 뒤나 야간 어둠 속이면 있다', () => {
    const open = mk('debris', 200, 100);
    const behindCards = mk('debris', 0, -310);
    expect(markerVisible(open, 0, 0, view, hud)).toBe(true);
    expect(placeGuides([open], 0, 0, view, hud)).toHaveLength(0);
    const [g] = placeGuides([behindCards], 0, 0, view, hud);
    expect(g.y).toBeGreaterThan(216);
    const civilian = mk('civilian', 430, 60);
    expect(placeGuides([civilian], 0, 0, view, hud)).toHaveLength(0);
    const [n] = placeGuides([civilian], 0, 0, { ...view, visibility: 360 }, hud);
    expect(n.x).toBeLessThan(640 + 430); // 목표를 지나쳐 가리키지 않는다
  });

  it('가장 가까운 목표만 크게, 비슷한 방향의 같은 종류는 묶고, 서로 겹치지 않게 놓는다', () => {
    const list = [mk('debris', 1500, 0), mk('debris', 900, 20), mk('debris', -1200, 300), mk('downed', 1000, 60, 'side'), mk('boss', 1100, -40, 'side'), mk('evac', 0, 2000, 'none')];
    const g = placeGuides(list, 0, 0, view, hud);
    expect(g.filter((x) => x.size === 'main').map((x) => [x.marker.x, x.count])).toEqual([[900, 2]]);
    expect(g.map((x) => x.marker.kind).sort()).toEqual(['boss', 'debris', 'debris', 'downed']);
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) expect(hit(box(g[i]), box(g[j]))).toBe(false);
  });

  it('거리는 10 단위를 1m 로, 5m 씩 끊어 적는다', () => {
    expect([metersText(10), metersText(1234), metersText(800)]).toEqual(['5m', '125m', '80m']);
    expect(BALANCE.world.viewWidth).toBe(1280); // 화살표 자리 계산이 기대는 논리 화면 크기
  });
});
