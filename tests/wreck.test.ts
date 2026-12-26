// 비행체가 떨어진 맵 (19 문서 12절): 선체 자리, 몸과 탄 막기, 조각과 수송기 배치.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { validateChapter } from '../src/content/chapters';
import { UFO_NAMES } from '../src/content/ufos';
import { defaultSquad, missionChapter } from '../src/simulation/launch';
import { createRunState, type RunState } from '../src/simulation/state';
import { blockByWreck } from '../src/simulation/wreckBlock';
import type { MissionOffer, UfoClass } from '../src/squad/contract';
import { createScene } from '../src/terrain/scenes';
import { HULL_SIZE, wreckSite } from '../src/terrain/wreck';

const UFO_CLASSES = Object.keys(UFO_NAMES) as UfoClass[];
const offer = (origin: MissionOffer['origin'], ufoClass?: UfoClass): MissionOffer => ({
  id: 'm', kind: 'recover', title: '', region: '', difficulty: 1, story: false, rewards: {}, threatOnIgnore: 0, seed: 1, origin, ...(ufoClass ? { ufoClass } : {}),
});
const run = (seed: number, origin: MissionOffer['origin'], u: UfoClass): RunState => createRunState(seed, BALANCE, { mission: offer(origin, u), squad: defaultSquad(4), threat: 1 });

/** 선체 타원 기준 거리 (1 = 가장자리) */
function rim(s: RunState, p: { x: number; y: number }, pad = 0): number {
  const w = s.wreck!;
  const c = Math.cos(w.heading);
  const n = Math.sin(w.heading);
  return Math.hypot(((p.x - w.x) * c + (p.y - w.y) * n) / (w.a + pad), ((p.y - w.y) * c - (p.x - w.x) * n) / (w.b + pad));
}

describe('추락 현장', () => {
  it('등급마다 선체 크기가 다르고, 시작 화면 안에 선체가 들어온다', () => {
    const sizes = new Set(UFO_CLASSES.map((u) => `${HULL_SIZE[u].a}x${HULL_SIZE[u].b}`));
    expect(sizes.size).toBe(UFO_CLASSES.length);
    for (const u of UFO_CLASSES) for (let seed = 1; seed <= 12; seed++) {
      const w = wreckSite(offer('crash', u), seed)!;
      expect(Math.hypot(w.x, w.y) - w.a, u).toBeLessThan(400);
      expect(Math.hypot(w.x, w.y) - w.a, u).toBeGreaterThan(150);
    }
  });

  it('그림과 전투가 같은 자리를 쓴다: 장면의 선체가 state.wreck 에 있다', () => {
    for (const u of UFO_CLASSES) {
      const s = run(5, 'crash', u);
      const hulls = createScene('crash', 5, u).features(-900, -900, 900, 900).filter((f) => f.kind === 'hull');
      expect(hulls).toHaveLength(1);
      expect(Math.hypot(hulls[0].x * 2 - s.wreck!.x, hulls[0].y * 2 - s.wreck!.y)).toBeLessThan(4);
    }
  });

  it('조각과 수송기는 선체 밖에 있고, 선체 양옆에 두 개가 붙어 있다', () => {
    expect(validateChapter(missionChapter(offer('crash', 'command')), BALANCE)).toEqual([]);
    for (const u of UFO_CLASSES) for (let seed = 1; seed <= 15; seed++) {
      const s = run(seed, 'crash', u);
      if (s.objective.kind !== 'recover') throw new Error('회수 목표가 아니다');
      for (const d of s.objective.debris) expect(rim(s, d, 30)).toBeGreaterThanOrEqual(0.99);
      expect(rim(s, s.objective.extraction, s.objective.extraction.radius)).toBeGreaterThanOrEqual(0.99);
      expect(s.objective.debris.filter((d) => rim(s, d, 200) <= 1).length).toBeGreaterThanOrEqual(2);
    }
  });

  it('스토리 추락지도 조각이 선체에 묻히지 않는다', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const s = createRunState(seed, BALANCE, { mission: { ...offer(undefined), story: true, chapterId: 'ch2-crash-site' }, squad: defaultSquad(4), threat: 1 });
      if (s.objective.kind !== 'recover' || !s.wreck) throw new Error('추락지가 아니다');
      for (const d of s.objective.debris) expect(rim(s, d)).toBeGreaterThan(1);
    }
  });

  it('선체는 몸을 막고, 똑바로 부딪힌 몸도 끼지 않고 돌아 나간다', () => {
    for (const u of UFO_CLASSES) {
      const s = run(3, 'crash', u);
      const w = s.wreck!;
      for (const id of [1, 2]) {
        // 선체를 사이에 두고 정확히 반대편에서 분대 쪽으로 걷는다
        const c = Math.cos(w.heading);
        const n = Math.sin(w.heading);
        const e = { x: w.x + c * (w.a + 300), y: w.y + n * (w.a + 300) };
        let t = 0;
        for (; t < 1200 && Math.hypot(e.x, e.y) > 40; t++) {
          const d = Math.hypot(e.x, e.y);
          e.x -= (e.x / d) * 2;
          e.y -= (e.y / d) * 2;
          blockByWreck(s, e, 14, 0, 0, 2, id);
          expect(rim(s, e, 14)).toBeGreaterThanOrEqual(0.999);
        }
        expect(t, `${u} ${id}`).toBeLessThan(1200);
      }
    }
  });

  it('선체가 적 탄을 막는다: 엄폐물이 선체 한가운데와 양 끝 가까이를 덮고, 타원 밖으로는 거의 나가지 않는다', () => {
    for (const u of UFO_CLASSES) {
      const s = run(4, 'crash', u);
      const w = s.wreck!;
      const at = (k: number, v: number): boolean => s.cover!.at(w.x + Math.cos(w.heading) * w.a * k - Math.sin(w.heading) * w.b * v, w.y + Math.sin(w.heading) * w.a * k + Math.cos(w.heading) * w.b * v);
      for (const [k, v] of [[0, 0], [0.8, 0], [-0.8, 0], [0, 0.7], [0, -0.7], [0.5, 0.5]] as const) expect(at(k, v), `${u} ${k},${v}`).toBe(true);
    }
  });
});

describe('잔해 지대', () => {
  it('선체가 없고, 조각은 날아온 띠를 따라 앞뒤로 놓인다', () => {
    for (const u of UFO_CLASSES) for (let seed = 1; seed <= 10; seed++) {
      const s = run(seed, 'debris', u);
      expect(s.wreck).toMatchObject({ kind: 'debris', a: 0 });
      if (s.objective.kind !== 'recover') throw new Error('회수 목표가 아니다');
      const h = s.wreck!.heading;
      for (const d of s.objective.debris) expect(Math.abs(d.y * Math.cos(h) - d.x * Math.sin(h))).toBeLessThanOrEqual(261);
    }
  });
});

describe('비행체가 떨어지지 않은 작전', () => {
  it('선체 자리가 없다', () => {
    expect(wreckSite({ ...offer('supply'), region: '구시가지 시장' }, 3)).toBeNull();
    expect(run(3, 'supply', 'scoutSmall').wreck?.a ?? 0).toBe(0);
  });
});
