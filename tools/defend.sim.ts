// 기지 방어전 측정 (계획 13): 전장별 승패, 장치 내구, 쓰러진 수.
// 실행: SIM=1 npx vitest run tools/defend.sim.ts  (환경 변수: SEEDS=6, BOT=standard|novice, MAPS=room,small,normal,deep, THREAT=3, RATE=1, HP=1, OUT=결과 파일)
// RATE·HP 는 적 생성률과 장치 내구에 곱해 보는 배율 (조정 후보를 찾을 때).
// 봇은 막마다 공격받는 장치 곁을 돌 뿐이라 사람보다 단순하다. 조정 전후의 상대 비교로만 쓴다.
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { BASE_DEFENSE } from '../src/content/baseDefense';
import type { SandboxDefendId } from '../src/sandbox/bases';
import { defaultConfig, normalizeGround } from '../src/sandbox/config';
import { buildRunLaunch } from '../src/sandbox/launch';
import { SANDBOX_PRESETS } from '../src/sandbox/presets';
import { step } from '../src/simulation/simulation';
import { createRunState } from '../src/simulation/state';
import { levelBot, type BotStyleId } from './level/bot';

const SEEDS = Number(process.env.SEEDS ?? 6);
const BOT = (process.env.BOT ?? 'standard') as BotStyleId;
const MAPS = (process.env.MAPS ?? 'room,small,normal,deep').split(',') as SandboxDefendId[];
const THREAT = Number(process.env.THREAT ?? 3);
const RATE = Number(process.env.RATE ?? 1);
const HP = Number(process.env.HP ?? 1);

const avg = (xs: number[]): string => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '-');

it('기지 방어전', { timeout: 600_000 }, () => {
  const preset = SANDBOX_PRESETS.find((p) => p.id === 'defend-base')!.apply(defaultConfig()).ground;
  const lines = ['| 전장 | 성공 | 끝난 이유 | 시간 | 처치 | 최대 적 | 쓰러짐 | 전사 | 지휘실 % | 잃은 시설 |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'];
  for (const map of MAPS) {
    const r = { win: 0, why: {} as Record<string, number>, t: [] as number[], k: [] as number[], peak: [] as number[], down: [] as number[], dead: [] as number[], key: [] as number[], lost: [] as number[] };
    for (let seed = 1; seed <= SEEDS; seed++) {
      const g = normalizeGround({ ...preset, mission: `defend:${map}`, seed, threat: THREAT });
      const chapter = structuredClone(BASE_DEFENSE[map === 'room' ? 'room' : 'base']);
      for (const seg of chapter.spawn!.schedule!) (seg as { rate: number }).rate *= RATE;
      if (chapter.objective.kind !== 'defend') throw new Error('방어 목표가 아니다');
      chapter.objective.deviceHp *= HP;
      chapter.objective.keyHp *= HP;
      const s = createRunState(seed, structuredClone(BALANCE), buildRunLaunch(g), chapter);
      while (s.phase !== 'ended' && s.time < 700) {
        levelBot(s, BOT);
        step(s);
        s.events.length = 0;
      }
      const o = s.objective;
      if (o.kind !== 'defend') throw new Error('방어 목표가 아니다');
      const why = s.outcome?.reason ?? '안 끝남';
      r.why[why] = (r.why[why] ?? 0) + 1;
      if (s.outcome?.result === 'victory') r.win++;
      r.t.push(s.time);
      r.k.push(s.kills);
      r.peak.push(s.stats.peakEnemies);
      r.down.push(s.squad.reduce((a, m) => a + m.downedCount, 0));
      r.dead.push(s.squad.filter((m) => m.state === 'dead').length);
      const key = o.devices.find((d) => d.key)!;
      r.key.push((key.hp / key.maxHp) * 100);
      r.lost.push(o.devices.filter((d) => !d.key && d.hp <= 0).length);
    }
    lines.push(`| ${map} | ${r.win}/${SEEDS} | ${Object.entries(r.why).map(([k, n]) => `${k} ${n}`).join(', ')} | ${avg(r.t)} | ${avg(r.k)} | ${avg(r.peak)} | ${avg(r.down)} | ${avg(r.dead)} | ${avg(r.key)} | ${avg(r.lost)} |`);
  }
  const table = lines.join('\n');
  console.log(`봇 ${BOT} · 위협도 ${THREAT}\n${table}`);
  if (process.env.OUT) writeFileSync(process.env.OUT, `${table}\n`);
});
