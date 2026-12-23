// 일반 구조 작전 (결정 50): 숨은 곳에서 꺼내기, 수송기에 실제로 탄 사람만 구조, 일부만 태우고 떠나기.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { findChapter, validateChapter, type ChapterDef } from '../src/content/chapters';
import { RESCUE_CIVILIANS, RESCUE_OPERATION } from '../src/content/rescueMission';
import { extractLabel, objectiveLine } from '../src/presentation/objectiveText';
import { queueCommand } from '../src/simulation/commands';
import { missionChapter } from '../src/simulation/launch';
import type { RescueObjectiveState } from '../src/simulation/objectives';
import { buildMissionReport } from '../src/simulation/report';
import { step } from '../src/simulation/simulation';
import type { RunState } from '../src/simulation/state';
import type { MissionOffer } from '../src/squad/contract';
import { noFire, placeSquad, quietBalance, run, soldier, squadRun, wipe } from './helpers';

function rescueRun(seed = 1): RunState {
  const c: ChapterDef = structuredClone(RESCUE_OPERATION);
  for (const seg of c.spawn?.schedule ?? []) seg.rate = 0;
  return squadRun(quietBalance(noFire), [soldier(), soldier({ id: 'test-2' })], seed, c);
}

const objective = (s: RunState): RescueObjectiveState => s.objective as RescueObjectiveState;

/** i 번째 생존자를 꺼낸다 */
function free(s: RunState, i: number): void {
  const c = objective(s).civilians[i];
  placeSquad(s, c.x, c.y);
  run(s, 4.2);
  expect(c.state).toBe('following');
}

/** 따라오는 생존자와 함께 착륙 지점으로 옮기고 끝까지 진행한다 */
function evacuate(s: RunState, bring: number[]): void {
  const ship = s.dropship!;
  placeSquad(s, ship.x, ship.y);
  for (const i of bring) {
    objective(s).civilians[i].x = ship.x;
    objective(s).civilians[i].y = ship.y;
  }
  for (let i = 0; i < 60 * 90 && !s.outcome; i++) step(s);
  expect(s.outcome).not.toBeNull();
}

describe('일반 구조 작전', () => {
  it('정의가 유효하고, 스토리가 아닌 구조 미션만 이 정의를 쓴다', () => {
    expect(validateChapter(RESCUE_OPERATION, BALANCE)).toEqual([]);
    const o = RESCUE_OPERATION.objective;
    expect(o.kind === 'rescue' && o.civilians).toBe(RESCUE_CIVILIANS);
    const offer = { id: 'm', kind: 'rescue', story: false, chapterId: null } as unknown as MissionOffer;
    expect(missionChapter(offer).id).toBe('general-rescue');
    expect(missionChapter({ ...offer, story: true, chapterId: 'ch4-night-of-fear' }).id).toBe('ch4-night-of-fear');
  });

  it('생존자는 곁에 머물러야 나오고, 자리는 시드로 정해진다', () => {
    const s = rescueRun(7);
    const c = objective(s).civilians[0];
    placeSquad(s, c.x, c.y);
    run(s, 2);
    expect(c.state).toBe('waiting');
    expect(c.freeTicks).toBeGreaterThan(0);
    run(s, 2.2);
    expect(c.state).toBe('following');
    expect(objective(rescueRun(7)).civilians.map((v) => [v.x, v.y])).toEqual(objective(rescueRun(7)).civilians.map((v) => [v.x, v.y]));
    expect(objective(rescueRun(8)).civilians[0].x).not.toBe(objective(rescueRun(7)).civilians[0].x);
  });

  it('모두 꺼내면 수송기가 스스로 오고, 네 명이 타면 전원 구조다', () => {
    const s = rescueRun();
    for (let i = 0; i < 4; i++) {
      expect(s.dropship).toBeNull();
      free(s, i);
    }
    run(s, 0.1);
    expect(s.dropship?.cause).toBe('objective');
    evacuate(s, [0, 1, 2, 3]);
    expect(s.outcome!.result).toBe('victory');
    const r = buildMissionReport(s);
    expect(r.outcome).toBe('success');
    expect(r.rescue!.total).toBe(4);
    expect([...r.rescue!.boarded].sort()).toEqual([0, 1, 2, 3]);
  });

  it('필요 인원이 모이면 일부만 태우고 떠날 수 있고, 성공으로 기록된다', () => {
    const s = rescueRun();
    free(s, 0);
    expect(extractLabel(s).label).toBe('탈출 요청');
    free(s, 1);
    expect(s.dropship).toBeNull();
    expect(extractLabel(s).label).toContain('2명');
    expect(objectiveLine(s).text).toContain('지금 떠날 수 있다');
    queueCommand(s, { type: 'requestExtraction' });
    run(s, 0.1);
    expect(s.dropship?.cause).toBe('objective');
    expect(s.abortRequested).toBe(false);
    evacuate(s, [0, 1]);
    const r = buildMissionReport(s);
    expect(r.outcome).toBe('success');
    expect([...r.rescue!.boarded].sort()).toEqual([0, 1]);
  });

  it('데리고 있어도 수송기에 타지 못하면 구조로 세지 않는다', () => {
    const s = rescueRun();
    free(s, 0);
    free(s, 1);
    queueCommand(s, { type: 'requestExtraction' });
    run(s, 0.1);
    const ship = s.dropship!;
    placeSquad(s, ship.x, ship.y);
    const c = objective(s).civilians;
    // 1번은 멀리 남아 이륙 때까지 오지 못한다
    c[0].x = ship.x;
    c[0].y = ship.y;
    for (let i = 0; i < 60 * 90 && !s.outcome; i++) {
      c[1].x = ship.x + 5000;
      c[1].y = ship.y;
      step(s);
    }
    const r = buildMissionReport(s);
    expect(r.rescue!.boarded).toEqual([0]);
    expect(r.outcome).toBe('aborted');
  });

  it('한 명도 구하지 않고 중단하면 구조 0명, 작전은 철수', () => {
    const s = rescueRun();
    queueCommand(s, { type: 'requestExtraction' });
    run(s, 0.1);
    expect(s.dropship?.cause).toBe('abort');
    evacuate(s, []);
    const r = buildMissionReport(s);
    expect(r.outcome).toBe('aborted');
    expect(r.rescue!.boarded).toEqual([]);
  });

  it('생존자를 너무 많이 잃으면 자동으로 철수한다', () => {
    const s = rescueRun();
    for (const c of objective(s).civilians.slice(1)) c.state = 'dead';
    run(s, 0.1);
    expect(objective(s).failed).toBe(true);
    expect(s.abortRequested).toBe(true);
    evacuate(s, []);
    expect(buildMissionReport(s).rescue!.lost).toBe(3);
  });

  it('전멸하면 이미 태운 사람도 구조로 세지 않는다', () => {
    const s = rescueRun();
    free(s, 0);
    objective(s).boarded.push(0);
    wipe(s);
    run(s, 0.1);
    const r = buildMissionReport(s);
    expect(r.outcome).toBe('failed');
    expect(r.rescue!.boarded).toEqual([]);
  });

  it('스토리 챕터 4 의 보고에는 구조 후보 칸이 없다', () => {
    const s = squadRun(quietBalance(), [soldier()], 1, findChapter('ch4-night-of-fear')!);
    wipe(s);
    run(s, 0.1);
    expect(buildMissionReport(s).rescue).toBeUndefined();
  });
});
