// 일반 작전 전용 정의 (11 문서 3.1): 데이터 검증, 출격 연결, 미션 생성
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { validateChapter } from '../src/content/chapters';
import { GENERAL_OPERATIONS } from '../src/content/operations';
import { newCampaign } from '../src/meta/campaign';
import { createCouncilMission } from '../src/meta/strategy/offers';
import { damageEnemy } from '../src/simulation/combat';
import { defaultSquad, missionChapter, MISSION_KIND_OF } from '../src/simulation/launch';
import { objectiveAchieved } from '../src/simulation/objectives';
import { step } from '../src/simulation/simulation';
import { createRunState } from '../src/simulation/state';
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
