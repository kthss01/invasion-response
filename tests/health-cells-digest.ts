// 꺼진 런이 체력 칸 규칙(설계 17)의 영향을 받지 않는지 재는 요약값 (health-cells.test.ts 가 쓴다).
// 규칙을 넣기 전후 소스에서 이 파일을 그대로 돌려 값이 같은지도 한 번 확인했다 (작업 일지 2026-12-24-health-cells.md).
import { BALANCE, type Balance } from '../src/content/balance';
import { setMoveInput, step } from '../src/simulation/simulation';
import type { RunLaunch } from '../src/squad/contract';
import { createRunState, type RunState } from '../src/simulation/state';
import { CHAPTERS } from '../src/content/chapters';
import { storyLaunch } from '../src/simulation/launch';
import { soldier } from './helpers';

/** 접촉·적 탄·예고 구역·치료·투지·쓰러짐·업기가 모두 나오는 4인 작전 */
export function digestState(seed: number, extra: Partial<RunLaunch> = {}, seconds = 150, mutate?: (b: Balance) => void): RunState {
  const squad = [
    soldier({ id: 'a', classId: 'assault', rank: 4, maxHp: 120, abilities: ['assault_quick_recover', 'assault_grit', 'assault_hold_on'], aim: 70 }),
    soldier({ id: 'b', classId: 'heavy', rank: 3, maxHp: 130, defense: 10, abilities: ['heavy_rocket_launcher'], aim: 60 }),
    soldier({ id: 'c', classId: 'sniper', rank: 3, maxHp: 90, aim: 80 }),
    soldier({ id: 'd', classId: 'support', rank: 5, maxHp: 100, items: ['medkit'], abilities: ['support_medic_kit', 'support_combat_stim', 'support_lifeline'], aim: 65 }),
  ];
  const chapter = CHAPTERS[2];
  const balance = structuredClone(BALANCE);
  mutate?.(balance);
  const s = createRunState(seed, balance, { ...storyLaunch(chapter, seed, squad), threat: 5, ...extra }, chapter);
  for (let i = 0; i < seconds * 60 && !s.outcome; i++) {
    const a = i / 200;
    setMoveInput(s, Math.cos(a) * 0.6, Math.sin(a) * 0.6);
    step(s);
    s.events.length = 0;
  }
  return s;
}

/** 시간·처치·대원별 체력과 피해·자리를 이어 붙인 값 */
export function digestRun(seed: number, extra: Partial<RunLaunch> = {}, mutate?: (b: Balance) => void): string {
  const s = digestState(seed, extra, 150, mutate);
  const men = s.squad.map((m) => [m.state, m.hp.toFixed(6), m.damageTaken, m.downedCount, m.x.toFixed(4), m.y.toFixed(4)].join(','));
  return [s.tick, s.kills, s.stats.damageTaken, s.enemies.length, ...men].join('|');
}
