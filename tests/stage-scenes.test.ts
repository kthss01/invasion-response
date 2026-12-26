// 움직이는 스킬 그림(src/presentation/stage/scenes)의 시험. 그림을 보지 않고 확인할 수 있는 것만 본다:
// 자료의 id 가 모두 있는가, 숫자가 깨지지 않는가, 같은 시각이면 같은 그림인가, 화면 안에 그리는가, 길이가 알맞은가.
// 보기 좋은지는 scripts/stage-sheet.mjs 로 뽑아 눈으로 본다.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCENES_BY_GROUP, SCENE_IDS, findScene } from '../src/presentation/stage/scenes';
import { SCENE_GROUPS, STAGE_H, STAGE_W, paintScene, type SceneArt, type Stage } from '../src/presentation/stage/stage';
import { wantedSceneIds } from '../src/presentation/stage/wanted';

type Call = readonly [string, ...unknown[]];

/** 부른 것을 그대로 적어 두는 가짜 무대 */
function fakeStage(): { stage: Stage; calls: Call[] } {
  const calls: Call[] = [];
  const state: Record<string, unknown> = { fillStyle: '#000', globalAlpha: 1 };
  const stage = new Proxy(state, {
    get: (o, name: string) => (name in o ? o[name] : (...args: unknown[]) => void calls.push([name, state.fillStyle, state.globalAlpha, ...args])),
    set: (o, name: string, v) => {
      o[name] = v;
      return true;
    },
  }) as unknown as Stage;
  return { stage, calls };
}

function record(art: SceneArt, t: number): Call[] {
  const { stage, calls } = fakeStage();
  paintScene(stage, art, t);
  return calls;
}

/** 부른 것 안의 모든 숫자 (선택 사항 객체 속까지) */
function numbers(v: unknown, out: number[] = []): number[] {
  if (typeof v === 'number') out.push(v);
  else if (v && typeof v === 'object') for (const x of Object.values(v)) numbers(x, out);
  return out;
}

/** 한 바퀴를 12fps 로 훑는 시각들과 멈춘 그림 */
const times = (art: SceneArt): number[] => [...Array.from({ length: Math.ceil(art.loop * 12) }, (_, i) => i / 12), art.still];

/** 화면 밖으로 넉넉히 나가도 되는 것(걸어 들어오는 적, 흩어지는 조각)을 뺀, 장면의 주인공들 */
const ACTORS = new Set(['soldier', 'mech']);

for (const group of SCENE_GROUPS) {
  describe(group, () => {
    const scenes = SCENES_BY_GROUP[group];

    it('자료에 있는 id 의 장면이 모두 있다', () => {
      const have = new Set(scenes.map((a) => a.id));
      expect(wantedSceneIds(group).filter((id) => !have.has(id))).toEqual([]);
    });

    it('자료에 없는 id 나 겹치는 id 가 없다', () => {
      const want = new Set(wantedSceneIds(group));
      expect(scenes.map((a) => a.id).filter((id) => !want.has(id))).toEqual([]);
      expect(new Set(scenes.map((a) => a.id)).size).toBe(scenes.length);
    });

    it.each(scenes.map((a) => [a.id, a] as const))('%s: 길이 1.2~4초, 멈춘 그림은 그 안', (_id, art) => {
      expect(art.loop).toBeGreaterThanOrEqual(1.2);
      expect(art.loop).toBeLessThanOrEqual(4);
      expect(art.still).toBeGreaterThanOrEqual(0);
      expect(art.still).toBeLessThan(art.loop);
    });

    it.each(scenes.map((a) => [a.id, a] as const))('%s: 숫자가 깨지지 않고, 같은 시각이면 같은 그림이다', (_id, art) => {
      for (const t of times(art)) {
        const a = record(art, t);
        expect(numbers(a).every(Number.isFinite), `t=${t}`).toBe(true);
        expect(record(art, t), `t=${t}`).toEqual(a);
      }
    });

    it.each(scenes.map((a) => [a.id, a] as const))('%s: 화면 안에 그린다', (_id, art) => {
      for (const t of times(art)) {
        for (const [name, , , ...args] of record(art, t)) {
          // 대원과 기갑병은 늘 화면 안에 선다 (자리는 둘째·셋째 인자)
          if (ACTORS.has(name)) {
            const [, x, ground] = args as [unknown, number, number];
            expect(x, `${name} x t=${t}`).toBeGreaterThanOrEqual(6);
            expect(x, `${name} x t=${t}`).toBeLessThanOrEqual(STAGE_W - 6);
            expect(ground, `${name} 발 t=${t}`).toBeGreaterThanOrEqual(40);
            expect(ground, `${name} 발 t=${t}`).toBeLessThanOrEqual(STAGE_H - 2);
          }
          // 그 밖의 것도 화면에서 한 화면 넘게 벗어난 데에 그리지 않는다 (좌표가 터진 것을 잡는다)
          for (const n of numbers(args)) expect(Math.abs(n), `${name} t=${t}`).toBeLessThan(STAGE_W * 2);
        }
      }
    });

    it.each(scenes.map((a) => [a.id, a] as const))('%s: 멈춘 그림에 주인공과 무언가 일어나는 모습이 있다', (_id, art) => {
      const names = record(art, art.still).map((c) => c[0]);
      expect(names.some((n) => ACTORS.has(n))).toBe(true);
      // 바닥과 주인공 말고도 그린 것이 있다 (효과, 적, 표식)
      const bare = record({ id: '', loop: 2, still: 0, draw: () => undefined }, 0).length;
      expect(names.filter((n) => !ACTORS.has(n)).length).toBeGreaterThan(bare + 3);
    });
  });
}

describe('장면 모음', () => {
  it('id 로 찾는다', () => {
    for (const id of SCENE_IDS) expect(findScene(id)?.id).toBe(id);
    expect(findScene('없는_장면')).toBeUndefined();
    expect(new Set(SCENE_IDS).size).toBe(SCENE_IDS.length);
  });

  it('그려야 할 장면은 171장이다 (병과 능력 91, 기갑 15, 감응 6, 분대 6, 명령 9, 훈련 6, 갈래 전문화 14, 소형 장비 24)', () => {
    expect(SCENE_GROUPS.map((g) => wantedSceneIds(g).length)).toEqual([13, 13, 13, 13, 13, 13, 13, 15, 6, 6, 9, 6, 14, 24]);
    expect(wantedSceneIds('mastery')).toContain('mastery_assault_0');
    expect(wantedSceneIds('mastery')).toContain('mastery_engineer_1');
  });

  it('장면은 시각만으로 그린다 (난수, 시계, DOM 을 쓰지 않는다)', () => {
    for (const file of [...SCENE_GROUPS.map((g) => `scenes/${g}.ts`), 'stage.ts']) {
      // 주석은 빼고 본다
      const src = readFileSync(new URL(`../src/presentation/stage/${file}`, import.meta.url), 'utf8').replace(/^\s*(\/\/|\*|\/\*).*$/gm, '');
      expect(src, file).not.toMatch(/Math\.random|Date\.now|performance\.|document\.|window\.|createLinearGradient|createRadialGradient|shadowBlur|\.filter\s*=/);
    }
  });
});
