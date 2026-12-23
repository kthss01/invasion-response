// 공생 겔 통 (강화 병사 09 3절): 나타남 → 머물러 확보 → 시간 만료, 전리품 회수 규칙, 놓이는 작전, 기존 전투 결과 보존.
import { describe, expect, it } from 'vitest';
import { GEL_CANS, GEL_MAX } from '../src/content/gel';
import { gelCansFor, newCampaign } from '../src/meta';
import { objectiveMarkers } from '../src/presentation/guide/markers';
import { createGelRun, gelWaiting } from '../src/simulation/gel';
import { defaultSquad } from '../src/simulation/launch';
import { recoveredLoot } from '../src/simulation/loot';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import { BALANCE } from '../src/content/balance';
import type { MissionOffer, RunLaunch } from '../src/squad/contract';
import { quietBalance, run, soldier, squadRun } from './helpers';

const offer = (over: Partial<MissionOffer> = {}): MissionOffer => ({
  id: 'm', kind: 'eliminate', title: '시험', region: '시험', difficulty: 1, story: false, origin: 'abduction', rewards: {}, threatOnIgnore: 0, seed: 7, ...over,
});

/** 조용한 전장에서 통만 나오는 런 */
function gelRun(): RunState {
  const s = squadRun(quietBalance(), [soldier()]);
  s.launch.gelCans = 2;
  s.gel = createGelRun(s.seed);
  return s;
}
const stand = (s: RunState, x: number, y: number): void => {
  for (const d of s.squad) {
    d.x = x;
    d.y = y;
  }
  s.player.x = x;
  s.player.y = y;
};

describe('공생 겔 통', () => {
  it('정해진 시각에 나타나고 화살표 이름표에 남은 시간이 나온다', () => {
    const s = gelRun();
    run(s, GEL_CANS[0].at - 1);
    expect(s.gel!.cans).toHaveLength(0);
    run(s, 1.1);
    const [c] = s.gel!.cans;
    const d = Math.hypot(c.x - s.player.x, c.y - s.player.y);
    expect(d).toBeGreaterThanOrEqual(GEL_CANS[0].distMin - 1);
    expect(d).toBeLessThanOrEqual(GEL_CANS[0].distMax + 1);
    expect(objectiveMarkers(s).find((m) => m.kind === 'gel')).toMatchObject({ guide: 'side', label: `겔 ${GEL_CANS[0].life}초`, x: c.x, y: c.y });
  });

  it('곁에 머물면 확보되고, 벗어나도 머문 시간은 남는다', () => {
    const s = gelRun();
    run(s, GEL_CANS[0].at + 0.1);
    const [c] = s.gel!.cans;
    stand(s, c.x, c.y);
    run(s, 1);
    const half = c.ticks;
    expect(half).toBeGreaterThan(0);
    stand(s, c.x + 400, c.y);
    run(s, 1);
    expect(c.ticks).toBe(half);
    expect(c.done).toBe(false);
    stand(s, c.x, c.y);
    run(s, GEL_CANS[0].hold);
    expect(c.done).toBe(true);
    expect(s.loot.secured.gel).toBe(GEL_CANS[0].amount);
    expect(objectiveMarkers(s).some((m) => m.kind === 'gel')).toBe(false);
  });

  it('시간이 다 되면 부서지고 얻지 못한다', () => {
    const s = gelRun();
    run(s, GEL_CANS[0].at + GEL_CANS[0].life + 0.2);
    expect(s.gel!.cans[0].broken).toBe(true);
    expect(gelWaiting(s.gel!.cans[0])).toBe(false);
    expect(s.loot.secured.gel).toBeUndefined();
  });

  it('회수 규칙은 전리품과 같다: 성공·철수는 확보분, 전멸은 없음. 확보하지 못한 통은 성공해도 없다', () => {
    const s = gelRun();
    run(s, GEL_CANS[0].at + 0.1);
    expect(recoveredLoot(s, 'success').items.gel).toBeUndefined();
    s.loot.secured.gel = 6;
    expect(recoveredLoot(s, 'success').items.gel).toBe(6);
    expect(recoveredLoot(s, 'aborted').items.gel).toBe(6);
    expect(recoveredLoot(s, 'failed').items.gel).toBeUndefined();
  });

  it('통이 있어도 전투 결과는 그대로다 (같은 시드, 통을 줍지 않는 움직임)', () => {
    const play = (gelCans?: number): string => {
      const launch: RunLaunch = { mission: offer({ seed: 91 }), squad: defaultSquad(4), threat: 4, ...(gelCans ? { gelCans } : {}) };
      const s = createRunState(91, BALANCE, launch);
      for (let i = 0; i < 60 * 45 && s.phase === 'playing'; i++) {
        setMoveInput(s, Math.cos(i / 200), Math.sin(i / 200));
        step(s);
        s.events.length = 0;
      }
      if (gelCans) expect(s.gel!.next).toBeGreaterThan(0);
      const secured = { ...s.loot.secured };
      delete secured.gel;
      return JSON.stringify([s.tick, s.kills, secured, s.squad.map((x) => [x.x, x.y, x.hp, x.kills]), s.enemies.map((e) => [e.id, e.x, e.y, e.hp])]);
    };
    expect(play(2)).toBe(play());
  }, 20000);
});

describe('겔 통이 놓이는 작전', () => {
  const at = (progress: number) => ({ ...newCampaign(3), storyProgress: progress });
  const share = (progress: number, over: Partial<MissionOffer>): number => {
    let n = 0;
    for (let seed = 1; seed <= 400; seed++) if (gelCansFor(at(progress), offer({ seed: seed * 7919, ...over })) > 0) n += 1;
    return n / 400;
  };
  it('챕터 3부터 일부 작전에만 놓인다', () => {
    expect(share(1, {})).toBe(0);
    expect(share(2, {})).toBeGreaterThan(0.45);
    expect(share(2, {})).toBeLessThan(0.75);
  });
  it('자원 미션·스토리·실내·시간에 매인 작전에는 놓이지 않는다', () => {
    for (const over of [{ origin: 'supply' }, { origin: 'salvage' }, { story: true }, { kind: 'raid' }, { kind: 'defend' }, { kind: 'defuse' }, { kind: 'escort' }] as Partial<MissionOffer>[]) {
      expect(share(5, over)).toBe(0);
    }
  });
  it('두 통의 합이 브리핑의 최대치다', () => {
    expect(GEL_MAX).toBe(18);
  });
});
