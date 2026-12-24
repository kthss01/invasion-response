// 뱀서 전환 계산 시간 측정 (docs/design/15-survivor-shift.md 3.1): 처치와 조각이 쏟아지는 상태에서 step() 한 번에 걸리는 시간.
// 상한까지 적을 계속 채우고(죽는 만큼 바로 다시 나온다), 전술을 모두 최고 단계로 두고, 분대는 무적으로 원을 그리며 움직인다.
// 실행: node scripts/shift-perf.mjs   그리기 시간은 들어 있지 않다.
import { BALANCE } from '../../src/content/balance';
import { TACTIC_IDS, TACTIC_MAX_RANK } from '../../src/content/survivorShift';
import { chooseTactic } from '../../src/simulation/shift';
import { setMoveInput, step } from '../../src/simulation/simulation';
import { queueCommand } from '../../src/simulation/commands';
import { itemBlockReason, itemSlots } from '../../src/simulation/items';
import { createRunState } from '../../src/simulation/state';
import { findStage, stageLaunch } from './stages';

const WARM_SEC = 20;
const RUN_SEC = 40;

function measure(label: string, shift: boolean, cap: number, chapter: 1 | 'raid', gear?: string[]): void {
  const launch = { ...stageLaunch(findStage('G'), chapter, 1, gear ? { gear } : {}), ...(shift ? { survivorShift: {} } : {}) };
  const s = createRunState(1, structuredClone(BALANCE), launch);
  s.balance = structuredClone(s.balance);
  s.balance.spawn.schedule = [{ from: 0, to: 1e9, rate: 120, weights: { chaser: 6, runner: 3, brute: 0.5, spitter: 0.3 } }];
  s.balance.spawn.maxActive = cap;
  s.sandbox = { invincible: true, spawnPaused: false };
  if (s.shift) {
    for (const id of TACTIC_IDS) s.shift.tactics[id] = TACTIC_MAX_RANK;
    s.weaponLevels.orbit = s.weaponLevels.pulse = TACTIC_MAX_RANK;
  }
  const ms: number[] = [];
  let alive = 0;
  let shards = 0;
  let kills0 = 0;
  let events = 0;
  for (let i = 0; i < (WARM_SEC + RUN_SEC) * 60 && s.phase !== 'ended'; i++) {
    if (s.phase === 'levelup') chooseTactic(s, 0);
    setMoveInput(s, Math.cos(s.time * 0.5), Math.sin(s.time * 0.5));
    if (i === WARM_SEC * 60) kills0 = s.kills;
    // 장비 (결정 94): 여섯 명이 쿨타임이 차는 대로 쓴다
    if (gear) for (const m of s.squad) if (itemSlots(m).length > 0 && itemBlockReason(s, m, 0, true) === null) queueCommand(s, { type: 'useItem', soldier: m.id, slot: 0, target: null });
    const t = performance.now();
    step(s);
    const d = performance.now() - t;
    if (i >= WARM_SEC * 60) {
      ms.push(d);
      alive += s.enemies.length;
      shards += s.shift?.shards.length ?? 0;
      events += s.events.length;
    }
    s.events.length = 0;
  }
  const n = ms.length;
  ms.sort((a, b) => a - b);
  const q = (p: number): string => ms[Math.min(n - 1, Math.floor(n * p))].toFixed(2);
  console.log(`| ${label} | ${(alive / n).toFixed(0)} | ${(((s.kills - kills0) * 3600) / n).toFixed(0)} | ${(shards / n).toFixed(0)} | ${(events / n).toFixed(1)} | ${q(0.5)} | ${q(0.95)} | ${q(0.99)} | ${ms[n - 1].toFixed(1)} |`);
}

console.log('| 조건 | 평균 적 | 처치/분 | 바닥 조각 | 이벤트/틱 | 중앙값 ms | 상위 5% | 상위 1% | 최대 |\n|---|---|---|---|---|---|---|---|---|');
measure('지금 방식, 상한 350', false, 350, 1);
measure('뱀서 전환, 상한 600', true, 600, 1);
measure('뱀서 전환, 상한 600, 장비를 계속 씀', true, 600, 1, ['grenade', 'flashbang', 'grenade', 'stealth_smoke', 'alien_grenade', 'grenade']);
measure('뱀서 전환, 실내 상한 200', true, 200, 'raid');
measure('뱀서 전환, 실내에 600을 넣으면', true, 600, 'raid');
