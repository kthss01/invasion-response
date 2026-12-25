// 목표 HUD 한 줄·알림·디브리핑 사유 문구 (DOM 없이 상태에서 계산)
import { chooseUpgrade } from '../src/simulation/progression';
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { DEBRIS_OPERATION } from '../src/content/debrisMission';
import { spawnChapterBoss } from '../src/simulation/chapterThreats';
import { damageEnemy } from '../src/simulation/combat';
import { defaultSquad, storyOffer } from '../src/simulation/launch';
import { callDropship } from '../src/simulation/dropship';
import { objectiveAchieved, type CaptureObjectiveState, type RecoverObjectiveState } from '../src/simulation/objectives';
import { step } from '../src/simulation/simulation';
import { createRunState } from '../src/simulation/state';
import { bossName, eventNotice, formatClock, objectiveLine, outcomeReason, timeLeftText } from '../src/presentation/objectiveText';
import { quietBalance } from './helpers';

describe('목표 HUD 문구', () => {
  it('생존: 보스 출현 전·중', () => {
    const s = createRunState(1, quietBalance());
    expect(objectiveLine(s)).toEqual({ text: expect.stringContaining('5:00 출현 예상'), progress: null });
    s.tick = 300 * 60 - 1;
    s.player.hp = 1e9;
    step(s);
    s.boss!.hp = s.boss!.maxHp / 4;
    expect(objectiveLine(s).progress).toBeCloseTo(0.75, 6);
  });

  it('회수: 개수 → 후송 이동', () => {
    const s = createRunState(1, quietBalance(), CHAPTERS[1]);
    const o = s.objective as RecoverObjectiveState;
    expect(objectiveLine(s)).toEqual({ text: '목표: 조각 회수 0 / 5', progress: 0 });
    o.collected = 5;
    expect(objectiveLine(s).text).toBe('목표: 수송기 도착 대기 — 2:30');
    o.extractionOpen = true;
    expect(objectiveLine(s).text).toBe('목표: 후송 지점으로 이동');
    expect(timeLeftText(s)).toBe('남은 시간 5:00');
  });

  it('잔해 지대: 필요한 수까지 세고, 채운 뒤에는 남은 조각과 덤을 함께 알린다', () => {
    const s = createRunState(1, quietBalance(), DEBRIS_OPERATION);
    const o = s.objective as RecoverObjectiveState;
    o.collected = 3;
    expect(objectiveLine(s)).toEqual({ text: '목표: 조각 회수 3 / 5', progress: 0.6 });
    o.collected = 5;
    expect(objectiveLine(s).text).toBe('목표: 수송기 도착 대기 — 1:50 · 남은 조각 4 (하나마다 합금 +4)');
    o.extractionOpen = true;
    expect(objectiveLine(s).text).toBe('목표: 후송 지점으로 이동 · 남은 조각 4 (하나마다 합금 +4)');
    expect(outcomeReason(s, { result: 'victory', reason: 'extracted' })).toBe('조각 9개 중 5개를 회수해 돌아왔다.');
    o.collected = 9;
    expect(objectiveLine(s).text).toBe('목표: 후송 지점으로 이동');
    expect(outcomeReason(s, { result: 'victory', reason: 'extracted' })).toBe('조각을 모두 회수해 돌아왔다.');
  });

  it('철수나 시간 초과로 온 수송기: 떠나면 실패일 때만 실패라고 말하고, 그사이 목표를 이루면 목표 줄로 돌아간다', () => {
    for (const cause of ['abort', 'timeout'] as const) {
      const s = createRunState(1, quietBalance(), DEBRIS_OPERATION);
      const o = s.objective as RecoverObjectiveState;
      callDropship(s, cause);
      const head = cause === 'abort' ? '철수: ' : '시간 초과: ';
      expect(objectiveLine(s).text.startsWith(head)).toBe(true);
      if (cause === 'abort') expect(objectiveLine(s).text).toContain('(작전 실패)');
      // 다섯 개를 모았어도 1:50 전에 떠나면 실패다
      o.collected = o.need;
      expect(objectiveLine(s).text.startsWith(head)).toBe(true);
      if (cause === 'abort') expect(objectiveLine(s).text).toContain('(1:50 전에 떠나면 작전 실패)');
      // 열렸으면 이 수송기를 타고 떠나도 성공이다
      o.extractionOpen = true;
      expect(objectiveAchieved(s)).toBe(true);
      expect(objectiveLine(s).text).toMatch(/^목표: 착륙 지점으로 · 수송기 도착 /);
    }
  });

  it('추가 조각은 알림이 따로 나오고, 필요한 조각은 목표 줄만 센다', () => {
    const at = { type: 'debrisCollected', x: 0, y: 0 } as const;
    expect(eventNotice({ ...at, remaining: 2 })).toBeNull();
    expect(eventNotice({ ...at, remaining: 0 })).toBeNull();
    expect(eventNotice({ ...at, remaining: 0, extra: { key: 'alloy', amount: 4 } })).toBe('추가 조각 확보 — 합금 +4.');
    expect(eventNotice({ ...at, remaining: 0, extra: { key: 'alloy', amount: 4 }, bonus: { key: 'rare', amount: 1 } })).toBe('조각을 모두 거뒀다 — 합금 +4, 공명 결정 +1.');
  });

  it('포획: 대기 → 무력화(보호막·진행률) → 확보 초', () => {
    const s = createRunState(1, quietBalance(), CHAPTERS[2]);
    for (const m of s.squad) m.hp = m.maxHp = 1e9;
    s.weaponLevels.projectile = 0;
    const o = s.objective as CaptureObjectiveState;
    expect(objectiveLine(s).text).toContain('출현 대기 — 1:00');
    while (!o.target) {
      if (s.phase === 'levelup') chooseUpgrade(s, 0);
      step(s);
    }
    const t = o.target;
    const shield = o.def.shield!.max;
    expect(objectiveLine(s).text).toContain(`보호막 ${shield}`);
    damageEnemy(s, t, shield + (t.maxHp - t.captureHp) / 2);
    expect(objectiveLine(s).progress).toBeCloseTo(0.5, 6);
    damageEnemy(s, t, 1e9);
    step(s);
    o.holdTicks = 180;
    expect(objectiveLine(s)).toEqual({ text: expect.stringContaining('확보 3.0 / 6초'), progress: 0.5 });
  });

  it('알림·사유 문구', () => {
    expect(eventNotice({ type: 'radio', text: 'A' })).toBe('A');
    expect(eventNotice({ type: 'shieldBroken', x: 0, y: 0 })).toContain('보호막');
    expect(eventNotice({ type: 'pulse', x: 0, y: 0, radius: 1 })).toBeNull();
    const s = createRunState(1, BALANCE);
    expect(outcomeReason(s, { result: 'victory', reason: 'extracted' })).toContain('돌아왔다');
    expect(outcomeReason(s, { result: 'victory', reason: 'captured' })).toContain('확보');
    expect(outcomeReason(s, { result: 'defeat', reason: 'timeout' })).toContain('6:00');
    expect(formatClock(61.9)).toBe('1:01');
  });
});

describe('작전 보스 이름 (배너·체력 막대·타이머·목표 줄 공용)', () => {
  const chapter = (n: number) => CHAPTERS.find((c) => c.number === n)!;

  it.each([
    [1, '선봉 돌파체'],
    [4, '번식 모체'],
    [5, '중보행 포대'],
    [6, '둥지 통제체'],
    [7, '주재체'],
  ])('챕터 %i: 출현 전과 출현 뒤 모두 %s', (n, name) => {
    const s = createRunState(1, quietBalance(), chapter(n));
    expect(s.boss).toBeNull();
    expect(bossName(s)).toBe(name);
    for (const m of s.squad) m.hp = m.maxHp = 1e9;
    s.tick = Math.round(s.balance.run.bossTime / s.balance.run.fixedDt) - 1;
    step(s);
    expect(s.boss?.alive).toBe(true);
    expect(bossName(s)).toBe(name);
  });

  it('챕터 7: 주재체가 쓰러지고 근원체가 나오면 근원체로 바뀐다', () => {
    const s = createRunState(1, quietBalance(), chapter(7));
    const overseer = spawnChapterBoss(s, 'overseer', 600, 0);
    expect(bossName(s)).toBe('주재체');
    damageEnemy(s, overseer, 1e9, 0);
    expect(overseer.alive).toBe(false);
    s.tick = s.chapterRun.stageTick; // 2부 등장 시각으로 건너뛴다
    step(s);
    expect(s.boss?.role).toBe('origin');
    expect(bossName(s)).toBe('근원체');
  });

  it('일반 제거 미션은 선봉 돌파체', () => {
    const mission = { ...storyOffer(chapter(1), 1), id: 'general-1', story: false, chapterId: undefined };
    const s = createRunState(1, quietBalance(), { mission, squad: defaultSquad(), threat: 0 });
    expect(bossName(s)).toBe('선봉 돌파체');
  });
});
