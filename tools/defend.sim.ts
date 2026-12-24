// 기지 방어전 측정 (계획 13): 전장별 승패, 장치 내구, 쓰러진 수.
// 실행: SIM=1 npx vitest run tools/defend.sim.ts  (환경 변수: SEEDS=6, BOT=standard|novice, MAPS=room,small,normal,deep, THREAT=3, RATE=1, HP=1, CELLS=1 체력 칸 규칙, OUT=결과 파일)
// ALLY=0 아군 방어조 없이, HORDE=0 대군 없이, BOT=idle 분대가 싸우지 않고 숨어 있음 (아군만으로 이기는지).
// RATE·HP 는 적 생성률과 장치 내구에 곱해 보는 배율, H_RATE·H_HP·H_DMG·H_SHARE 는 대군 수치(content/garrison.ts HORDE)를 바꿔 보는 값 (조정 후보를 찾을 때).
// '막힘 %' = 5초 동안 30 도 못 움직였는데 둘레에 때릴 것(대원·아군·장치)이 없는 적의 비율.
// 봇은 막마다 공격받는 장치 곁을 돌 뿐이라 사람보다 단순하다. 조정 전후의 상대 비교로만 쓴다.
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { defenseChapter } from '../src/content/baseDefense';
import type { SandboxDefendId } from '../src/sandbox/bases';
import { defaultConfig, normalizeGround } from '../src/sandbox/config';
import { buildRunLaunch } from '../src/sandbox/launch';
import { SANDBOX_PRESETS } from '../src/sandbox/presets';
import { buildMissionReport } from '../src/simulation/report';
import { step } from '../src/simulation/simulation';
import { createRunState, type RunState } from '../src/simulation/state';
import { activeAllies, garrisonCounts } from '../src/simulation/garrison';
import { levelBot, type BotStyleId } from './level/bot';

const SEEDS = Number(process.env.SEEDS ?? 6);
const BOT = (process.env.BOT ?? 'standard') as BotStyleId | 'idle';
const ALLY = process.env.ALLY !== '0';
const HORDE = process.env.HORDE !== '0';
const MAPS = (process.env.MAPS ?? 'room,small,normal,deep').split(',') as SandboxDefendId[];
const THREAT = Number(process.env.THREAT ?? 3);
const RATE = Number(process.env.RATE ?? 1);
const HP = Number(process.env.HP ?? 1);
const CELLS = process.env.CELLS === '1';
const H = process.env;

const avg = (xs: number[]): string => (xs.length ? (xs.reduce((a, b) => a + b, 0) / xs.length).toFixed(1) : '-');

it('기지 방어전', { timeout: 600_000 }, () => {
  const preset = SANDBOX_PRESETS.find((p) => p.id === 'defend-base')!.apply(defaultConfig()).ground;
  const lines = ['| 전장 | 성공 | 끝난 이유 | 시간 | 처치 | 최대 적 | 쓰러짐 | 전사 | 부상 % | 지휘실 % | 잃은 시설 | 분대 처치 % | 아군 남음 | 아군 전사 | 건너뜀 | 평균 적 | 막힘 % |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'];
  for (const map of MAPS) {
    const r = { win: 0, why: {} as Record<string, number>, t: [] as number[], k: [] as number[], peak: [] as number[], down: [] as number[], dead: [] as number[], hurt: [] as number[], key: [] as number[], lost: [] as number[], share: [] as number[], left: [] as number[], fell: [] as number[], skip: [] as number[], crowd: [] as number[], stuck: [] as number[] };
    for (let seed = 1; seed <= SEEDS; seed++) {
      const g = normalizeGround({ ...preset, mission: `defend:${map}`, seed, threat: THREAT, garrison: ALLY, horde: HORDE, ...(BOT === 'idle' ? { squad: [] } : {}) });
      const run = buildRunLaunch(g);
      if (CELLS) run.hpCells = true;
      const chapter = structuredClone(defenseChapter(run.defense!));
      for (const seg of chapter.spawn!.schedule!) (seg as { rate: number }).rate *= RATE;
      const horde = chapter.spawn!.horde;
      if (horde) chapter.spawn = { ...chapter.spawn, horde: { ...horde, rateMul: Number(H.H_RATE ?? horde.rateMul), hpMul: Number(H.H_HP ?? horde.hpMul), damageMul: Number(H.H_DMG ?? horde.damageMul), wave: { ...horde.wave, share: Number(H.H_SHARE ?? horde.wave.share) } } };
      if (chapter.objective.kind !== 'defend') throw new Error('방어 목표가 아니다');
      chapter.objective.deviceHp *= HP;
      chapter.objective.keyHp *= HP;
      const last = new Map<number, { x: number; y: number }>();
      const seen = { n: 0, stuck: 0, times: 0 };
      const sample = (state: RunState): void => {
        const alive = state.enemies.filter((e) => e.alive);
        if (alive.length > 0) seen.times += 1;
        const prey = [...state.squad.filter((m) => m.state === 'active'), ...activeAllies(state), ...(state.objective.kind === 'defend' ? state.objective.devices.filter((d) => d.hp > 0) : [])];
        for (const e of alive) {
          const was = last.get(e.id);
          last.set(e.id, { x: e.x, y: e.y });
          seen.n += 1;
          if (was && Math.hypot(was.x - e.x, was.y - e.y) < 30 && !e.ranged && !prey.some((q) => Math.hypot(q.x - e.x, q.y - e.y) < 160)) seen.stuck += 1;
        }
      };
      const s = createRunState(seed, structuredClone(BALANCE), run, chapter);
      while (s.phase !== 'ended' && s.time < 700) {
        if (BOT === 'idle') {
          // 분대가 없는 셈: 맞지도 쏘지도 않게 한다
          for (const m of s.squad) {
            m.invuln = 1;
            m.itemBusy = 1;
          }
        } else levelBot(s, BOT);
        step(s);
        s.events.length = 0;
        if (s.tick % 300 === 0) sample(s);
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
      r.hurt.push((100 * (s.outcome ? buildMissionReport(s).soldiers.filter((x) => x.outcome === 'wounded').length : 0)) / Math.max(1, s.squad.length));
      const key = o.devices.find((d) => d.key)!;
      r.key.push((key.hp / key.maxHp) * 100);
      r.lost.push(o.devices.filter((d) => !d.key && d.hp <= 0).length);
      r.share.push((s.squad.reduce((a, m) => a + m.kills, 0) / Math.max(1, s.kills)) * 100);
      const allies = garrisonCounts(s);
      r.left.push(allies.reduce((a, c) => a + c.active, 0));
      r.fell.push(allies.reduce((a, c) => a + c.dead, 0));
      r.skip.push(s.stats.spawnSkipped);
      r.crowd.push(seen.n / Math.max(1, seen.times));
      r.stuck.push((seen.stuck / Math.max(1, seen.n)) * 100);
    }
    lines.push(`| ${map} | ${r.win}/${SEEDS} | ${Object.entries(r.why).map(([k, n]) => `${k} ${n}`).join(', ')} | ${avg(r.t)} | ${avg(r.k)} | ${avg(r.peak)} | ${avg(r.down)} | ${avg(r.dead)} | ${avg(r.hurt)} | ${avg(r.key)} | ${avg(r.lost)} | ${avg(r.share)} | ${avg(r.left)} | ${avg(r.fell)} | ${avg(r.skip)} | ${avg(r.crowd)} | ${avg(r.stuck)} |`);
  }
  const table = lines.join('\n');
  console.log(`봇 ${BOT} · 위협도 ${THREAT} · 아군 ${ALLY ? '있음' : '없음'} · 대군 ${HORDE ? '켬' : '끔'}\n${table}`);
  if (process.env.OUT) writeFileSync(process.env.OUT, `${table}\n`);
});
