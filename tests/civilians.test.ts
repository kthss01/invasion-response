// 구조 대상 시민의 따라오기·몸 낮추기·다치기·죽음·탑승 (19 문서 7절, 결정 116).
import { describe, expect, it } from 'vitest';
import { CIVILIAN_HP, CIVILIANS } from '../src/content/civilians';
import type { ChapterDef } from '../src/content/chapters';
import { RESCUE_OPERATION } from '../src/content/rescueMission';
import { setMoveInput, step } from '../src/simulation/simulation';
import { createEnemy } from '../src/simulation/enemies';
import { armHazard } from '../src/simulation/chapterThreats';
import type { RescueObjectiveState } from '../src/simulation/objectives';
import type { RunState } from '../src/simulation/state';
import { noFire, placeSquad, quietBalance, run, soldier, squadRun } from './helpers';

function rescueRun(found = 4): { s: RunState; o: RescueObjectiveState } {
  const c: ChapterDef = structuredClone(RESCUE_OPERATION);
  for (const seg of c.spawn?.schedule ?? []) seg.rate = 0;
  const s = squadRun(quietBalance(noFire), [soldier(), soldier({ id: 'test-2' })], 3, c);
  const o = s.objective as RescueObjectiveState;
  placeSquad(s, 0, 0);
  for (let i = 0; i < found; i++) {
    Object.assign(o.civilians[i], { state: 'following', slot: i + 1, x: -60 - i * 20, y: 0 });
  }
  return { s, o };
}
const walk = (s: RunState, x: number, y: number, sec: number): void => {
  setMoveInput(s, x, y);
  run(s, sec);
};
const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

describe('시민이 따라온다', () => {
  it('분대가 걸으면 지나온 길을 한 줄로 따라오고 겹치지 않는다', () => {
    const { s, o } = rescueRun();
    walk(s, 1, 0, 3);
    walk(s, 0, 1, 1.5);
    const back = o.civilians.map((c) => dist(c, s.player));
    for (let i = 1; i < 4; i++) expect(back[i]).toBeGreaterThan(back[i - 1]);
    expect(back[3]).toBeLessThan(CIVILIANS.lineFirst + 3 * CIVILIANS.lineGap + 30);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) expect(dist(o.civilians[i], o.civilians[j])).toBeGreaterThan(CIVILIANS.apart - 4);
    expect(o.civilians.every((c) => c.pose === 'run')).toBe(true);
  });

  it('뒤처지면 분대보다 빨리 뛰어 따라잡는다', () => {
    const { s, o } = rescueRun(1);
    o.civilians[0].x = -400;
    walk(s, 1, 0, 0.2);
    expect(o.civilians[0].pose).toBe('run');
    const gap = dist(o.civilians[0], s.player);
    walk(s, 1, 0, 2);
    expect(dist(o.civilians[0], s.player)).toBeLessThan(gap - 40);
  });

  it('분대가 멈추면 대원들 사이로 모이고, 적이 가까우면 몸을 낮춘다', () => {
    const { s, o } = rescueRun();
    walk(s, 0, 0, 2);
    for (const c of o.civilians) expect(dist(c, s.player)).toBeLessThan(CIVILIANS.gatherRadius + 10);
    expect(o.civilians[0].pose).toBe('idle');
    const e = createEnemy(s, 'chaser', s.player.x + 105, s.player.y);
    e.speed = 0;
    run(s, 0.4);
    expect(o.civilians.some((c) => c.pose === 'cower')).toBe(true);
  });
});

describe('시민이 다치고 죽는다', () => {
  const lost = (s: RunState): number => s.events.filter((e) => e.type === 'civilianLost').length;

  it('탄 두 발에 쓰러져 죽고, 남은 수를 무전으로 알린다', () => {
    const { s, o } = rescueRun(1);
    const c = o.civilians[0];
    const shoot = (): void => {
      s.enemyShots.push({ x: c.x - 12, y: c.y, vx: 300, vy: 0, radius: 5, damage: 10, travelLeft: 60, alive: true } as RunState['enemyShots'][number]);
      run(s, 0.1);
    };
    placeSquad(s, 2000, 0);
    o.trail.length = 0;
    shoot();
    expect(c.hp).toBe(CIVILIAN_HP - 1);
    expect(c.pose).toBe('hit');
    shoot(); // 방금 맞았으면 다시 다치지 않는다
    expect(c.hp).toBe(CIVILIAN_HP - 1);
    c.invuln = 0;
    shoot();
    expect(c.state).toBe('dead');
    expect(c.pose).toBe('fall');
    expect(lost(s)).toBe(1);
    expect(s.radio.log.at(-1)!.text).toContain('남은 시민 3명');
  });

  it('적의 접촉과 폭발에도 다친다', () => {
    const { s, o } = rescueRun(2);
    const [a, b] = o.civilians;
    b.x = -300;
    placeSquad(s, 400, 0); // 너무 멀면 적이 분대 곁으로 다시 놓인다
    createEnemy(s, 'chaser', a.x, a.y);
    armHazard(s, { x: b.x, y: b.y, radius: 60, inner: 0, delayLeft: 0.02, damage: 10, kind: 'grenade' });
    run(s, 0.1);
    expect(a.hp).toBe(CIVILIAN_HP - 1);
    expect(b.hp).toBe(CIVILIAN_HP - 1);
  });

  it('기다리는 시민은 적이 닿아도 다치지 않는다', () => {
    const { s, o } = rescueRun(0);
    const c = o.civilians[0];
    createEnemy(s, 'chaser', c.x, c.y);
    run(s, 0.5);
    expect(c.hp).toBe(CIVILIAN_HP);
    expect(c.pose).toBe('cower');
  });

  it('같은 입력이면 결과가 같다', () => {
    const go = (): string => {
      const { s, o } = rescueRun();
      for (let i = 0; i < 12; i++) createEnemy(s, 'runner', -200 + i * 9, 150);
      walk(s, 1, 0.4, 4);
      step(s);
      return JSON.stringify(o.civilians);
    };
    expect(go()).toBe(go());
  });
});
