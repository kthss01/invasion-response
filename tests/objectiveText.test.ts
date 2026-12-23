// 목표 HUD 한 줄·알림·디브리핑 사유 문구 (DOM 없이 상태에서 계산)
import { chooseUpgrade } from '../src/simulation/progression';
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS } from '../src/content/chapters';
import { damageEnemy } from '../src/simulation/combat';
import type { CaptureObjectiveState, RecoverObjectiveState } from '../src/simulation/objectives';
import { step } from '../src/simulation/simulation';
import { createRunState } from '../src/simulation/state';
import { eventNotice, formatClock, objectiveLine, outcomeReason, timeLeftText } from '../src/presentation/objectiveText';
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
    expect(objectiveLine(s)).toEqual({ text: '목표: 잔해 회수 0 / 5', progress: 0 });
    o.collected = 5;
    expect(objectiveLine(s).text).toBe('목표: 후송기 도착 대기 — 2:30');
    o.extractionOpen = true;
    expect(objectiveLine(s).text).toBe('목표: 후송 지점으로 이동');
    expect(timeLeftText(s)).toBe('남은 시간 5:00');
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
    expect(outcomeReason(s, { result: 'victory', reason: 'extracted' })).toContain('후송');
    expect(outcomeReason(s, { result: 'victory', reason: 'captured' })).toContain('확보');
    expect(outcomeReason(s, { result: 'defeat', reason: 'timeout' })).toContain('6:00');
    expect(formatClock(61.9)).toBe('1:01');
  });
});
