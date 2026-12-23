// 출격 전 위험 표시 (결정 71): 등급과 고른 기체·파일럿으로 위협이 정해진다.
import { describe, expect, it } from 'vitest';
import { makeInterceptor } from '../src/content/aircraft';
import { airThreat, airThreatText } from '../src/presentation/air/threatText';
import type { PilotRecord } from '../src/squad/contract';

const basic = (id = 'a') => makeInterceptor(id, '기본', 'interceptor', 'air-cannon', []);
const adv = (id = 'b') => makeInterceptor(id, '상위', 'interceptor-adv', 'air-pulse', [], 'air-missile');
const skilled = { skills: { aim: 1, maneuver: 1, composure: 1 } } as PilotRecord;

describe('출격 전 위험 표시', () => {
  it('첫 요격(소형 정찰선)은 기본 기체로도 위협 낮음, 조언 없음', () => {
    const t = airThreat('scoutSmall', [basic()], null);
    expect(t.level).toBe(1);
    expect(t.advice).toBe('');
    expect(airThreatText(t)).toBe('위협 낮음');
  });

  it('전투함·지휘함은 기본 장비 1기면 매우 높음과 권장 장비를 보여 준다', () => {
    for (const k of ['warship', 'command'] as const) {
      const t = airThreat(k, [basic()], null);
      expect(t.level).toBe(4);
      expect(t.advice).toContain('기본 장비로는 어렵다');
    }
  });

  it('편대·상위 기체·숙련 파일럿을 갖추면 위협이 내려간다', () => {
    const alone = airThreat('warship', [basic()], null).level;
    const full = airThreat('warship', [adv('l'), basic('w1'), basic('w2')], skilled).level;
    expect(full).toBeLessThan(alone);
    expect(full).toBeLessThanOrEqual(2);
  });

  it('기체를 고르지 않았으면 등급 기본값', () => {
    expect(airThreat('transport', []).level).toBe(3);
    expect(airThreat('hunter', []).level).toBe(2);
  });
});
