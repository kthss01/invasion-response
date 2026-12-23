// 평소 작전의 상태 지문: 봇으로 한 판을 끝까지 돌리며 1초마다 대원·적·적 탄의 위치와 체력을 섞은 값을 낸다.
// 바꾸기 전후 코드로 각각 묶어 돌린 출력이 같으면 시뮬레이션 결과가 한 틱도 달라지지 않은 것이다.
// 실행: node scripts/interior-sim.mjs same A1@1,Bdestroy@2,D4@3 [--root 다른 작업 폴더]
import type { MissionKind } from '../../src/squad/contract';
import { step } from '../../src/simulation/simulation';
import { createRunState, type RunState } from '../../src/simulation/state';
import { levelBot } from '../level/bot';
import { findStage, stageLaunch } from '../level/stages';

function mix(h: number, v: number): number {
  const b = new DataView(new ArrayBuffer(8));
  b.setFloat64(0, v);
  h = Math.imul(h ^ b.getInt32(0), 0x01000193);
  return Math.imul(h ^ b.getInt32(4), 0x01000193);
}

function fingerprint(s: RunState, h: number): number {
  h = mix(h, s.kills);
  h = mix(h, s.nextId);
  for (const p of s.squad) h = mix(mix(mix(h, p.x), p.y), p.hp);
  for (const e of s.enemies) h = mix(mix(mix(h, e.x), e.y), e.hp);
  for (const q of s.enemyShots) h = mix(mix(h, q.x), q.y);
  return h;
}

const cells = (process.argv[2] ?? 'A1@1').split(',');
for (const cell of cells) {
  const [key, seedText] = cell.split('@');
  const seed = Number(seedText);
  const id = key.slice(1);
  const s = createRunState(seed, undefined, stageLaunch(findStage(key[0]), /^\d+$/.test(id) ? Number(id) : (id as MissionKind), seed));
  let h = 0x811c9dc5;
  const max = (s.balance.run.timeLimit + 60) * 60;
  while (s.phase !== 'ended' && s.tick < max) {
    levelBot(s, 'standard');
    step(s);
    s.events.length = 0;
    if (s.tick % 60 === 0) h = fingerprint(s, h);
  }
  console.log(`${cell} tick=${s.tick} kills=${s.kills} ${s.outcome?.result}/${s.outcome?.reason} ${(h >>> 0).toString(16)}`);
}
