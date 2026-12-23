// 일반 작전 전용 정의 (11 문서 3.1): 데이터 검증, 출격 연결, 미션 생성
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { validateChapter } from '../src/content/chapters';
import { GENERAL_OPERATIONS } from '../src/content/operations';
import { newCampaign } from '../src/meta/campaign';
import { createCouncilMission } from '../src/meta/strategy/offers';
import { damageEnemy } from '../src/simulation/combat';
import { defaultSquad, missionChapter, MISSION_KIND_OF } from '../src/simulation/launch';
import { coreExposed, type DefuseObjectiveState } from '../src/simulation/defuse';
import { objectiveAchieved } from '../src/simulation/objectives';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import { placeSquad, wipe } from './helpers';
import { SUPPORTED_MISSION_KINDS, type MissionKind, type MissionOffer } from '../src/squad/contract';

function offer(kind: MissionKind): MissionOffer {
  return { id: 't', kind, title: '시험', region: '시험장', difficulty: 1, story: false, rewards: {}, threatOnIgnore: 0, seed: 3 };
}
const launch = (kind: MissionKind) => createRunState(3, BALANCE, { mission: offer(kind), squad: defaultSquad(4), threat: 1 });

describe('일반 작전 정의', () => {
  it('데이터가 유효하고, 종류와 목표가 맞는다', () => {
    for (const [kind, op] of Object.entries(GENERAL_OPERATIONS)) {
      expect(validateChapter(op, BALANCE), kind).toEqual([]);
      expect(MISSION_KIND_OF[op.objective.kind]).toBe(kind);
    }
  });

  it('지원하는 종류는 모두 같은 종류의 목표로 출격한다', () => {
    for (const kind of SUPPORTED_MISSION_KINDS) expect(MISSION_KIND_OF[missionChapter(offer(kind)).objective.kind], kind).toBe(kind);
  });

  it('스토리 파괴 작전은 그대로 챕터 5 를 쓴다', () => {
    expect(missionChapter({ ...offer('destroy'), story: true, chapterId: 'ch5-backtrace' }).number).toBe(5);
  });

  it('협약 특수 임무에 파괴와 회수가 모두 나온다', () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) kinds.add(createCouncilMission(newCampaign(seed))!.kind);
    expect(kinds).toContain('destroy');
    expect(kinds).toContain('recover');
  });
});

describe('거점 파괴 (일반 작전)', () => {
  it('보스와 연결체 없이 구조물 셋을 부수면 수송기가 온다', () => {
    const s = launch('destroy');
    step(s);
    if (s.objective.kind !== 'destroy') throw new Error('파괴 목표가 아님');
    expect(s.objective.structures).toHaveLength(3);
    expect(s.chapter.boss.enabled).toBe(false);
    expect(s.chapter.linkers).toBeUndefined();
    for (const e of s.objective.structures) damageEnemy(s, e, 1e9, 0);
    expect(objectiveAchieved(s)).toBe(true);
    for (let i = 0; i < 5; i++) step(s);
    expect(s.dropship).not.toBeNull();
    expect(s.boss).toBeNull();
  });
});

describe('확산 저지', () => {
  const defuse = (): { s: RunState; o: DefuseObjectiveState } => {
    const s = launch('defuse');
    s.sandbox = { ...(s.sandbox ?? {}), spawnPaused: true } as RunState['sandbox'];
    if (s.objective.kind !== 'defuse') throw new Error('확산 저지 목표가 아님');
    return { s, o: s.objective };
  };
  const ticks = (s: RunState, n: number) => {
    for (let i = 0; i < n; i++) step(s);
  };

  it('구역 안에 머문 시간만 쌓이고, 벗어나도 남는다', () => {
    const { s, o } = defuse();
    const n = o.nodes[0];
    placeSquad(s, n.x, n.y);
    ticks(s, 60);
    expect(n.ticks).toBe(60);
    placeSquad(s, n.x + 600, n.y);
    ticks(s, 30);
    expect(n.ticks).toBe(60);
    expect(n.done).toBe(false);
  });

  it('장치를 끌 때마다 시간이 늘고, 셋을 꺼야 본체를 멈출 수 있다', () => {
    const { s, o } = defuse();
    placeSquad(s, o.core.x, o.core.y);
    ticks(s, 30);
    expect(o.core.ticks).toBe(0); // 전원이 남아 있으면 본체는 그대로
    for (let i = 0; i < o.def.required; i++) {
      const before = o.leftTicks;
      o.nodes[i].ticks = o.nodes[i].need - 1;
      placeSquad(s, o.nodes[i].x, o.nodes[i].y);
      step(s);
      expect(o.nodes[i].done).toBe(true);
      expect(o.leftTicks).toBe(before + o.def.addTime * 60 - 1);
    }
    expect(coreExposed(o)).toBe(true);
    placeSquad(s, o.core.x, o.core.y);
    ticks(s, o.def.coreHoldTime * 60);
    expect(objectiveAchieved(s)).toBe(true);
    expect(s.dropship?.cause).toBe('objective');
    const left = o.leftTicks;
    ticks(s, 60);
    expect(o.leftTicks).toBe(left); // 멈춘 뒤에는 줄지 않는다
  });

  it('시간이 0 이 되면 실패하고 철수 수송기가 온다', () => {
    const { s, o } = defuse();
    o.leftTicks = 2;
    placeSquad(s, 0, 0);
    ticks(s, 2);
    expect(o.failed).toBe(true);
    expect(s.dropship?.cause).toBe('abort');
    // 실패한 뒤에는 장치를 꺼도 되돌릴 수 없다
    o.nodes[0].ticks = o.nodes[0].need - 1;
    placeSquad(s, o.nodes[0].x, o.nodes[0].y);
    step(s);
    expect(o.cut).toBe(0);
    expect(objectiveAchieved(s)).toBe(false);
  });

  it('전멸한 분대는 진행시키지 못한다', () => {
    const { s, o } = defuse();
    placeSquad(s, o.nodes[0].x, o.nodes[0].y);
    wipe(s);
    ticks(s, 5);
    expect(o.nodes[0].ticks).toBe(0);
  });

  it('같은 시드와 입력이면 같은 결과', () => {
    const run = () => {
      const s = launch('defuse');
      for (let i = 0; i < 900; i++) {
        setMoveInput(s, Math.cos(i / 90), Math.sin(i / 90));
        step(s);
      }
      return JSON.stringify([s.objective, s.enemies.map((e) => [e.x, e.y, e.hp])]);
    };
    expect(run()).toBe(run());
  });
});
