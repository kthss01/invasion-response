// 응답회 측정 (계획 12 의 3.5): 무리 비율별 작전 결과와 한 조와 싸우는 시간.
// 실행: SIM=1 npx vitest run tools/rival.sim.ts  (환경 변수: SEEDS=8, STAGE=C, BOT=standard|novice, CROWD=off,0,0.4,0.7, OUT=결과 파일,
//   TEAM=agents|mixed|shield|gunner|marksman|medic, BEACONS=0|2|3)
// 봇은 사람보다 단순하고 응답회를 쫓지 않는다. 비율끼리의 상대 비교로만 쓴다.
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { step } from '../src/simulation/simulation';
import { createRunState } from '../src/simulation/state';
import { attachSandbox } from '../src/sandbox/tools';
import type { RivalTeam } from '../src/content/rival';
import { sumRivalKills } from '../src/sandbox/stats';
import { levelBot, type BotStyleId } from './level/bot';
import { findStage, stageLaunch } from './level/stages';

const SEEDS = Number(process.env.SEEDS ?? 8);
const STAGE = process.env.STAGE ?? 'C';
const BOT = (process.env.BOT ?? 'standard') as BotStyleId;
const CROWD = (process.env.CROWD ?? 'off,0,0.4,0.7').split(',');
const TEAM = (process.env.TEAM ?? 'agents') as RivalTeam;
const BEACONS = Number(process.env.BEACONS ?? 0);
const RECOVER_CHAPTER = 2; // 회수 작전
const MAX_SEC = 900;

const avg = (xs: number[]): number => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

it('응답회 무리 비율 비교', { timeout: 600_000 }, () => {
  const rows: Record<string, string | number>[] = [];
  for (const c of CROWD) {
    const r = { win: 0, time: [] as number[], kills: [] as number[], dmg: [] as number[], downs: [] as number[], cells: [] as number[], rk: 0, esc: 0, fight: [] as number[], assault: [] as number[] };
    for (let seed = 1; seed <= SEEDS; seed++) {
      const s = createRunState(seed, structuredClone(BALANCE), stageLaunch(findStage(STAGE), RECOVER_CHAPTER, seed));
      attachSandbox(s, { invincible: false, spawnPaused: false, ...(c === 'off' ? {} : { rivalCrowd: Number(c), rivalTeam: TEAM, rivalBeacons: BEACONS }) });
      while (s.phase !== 'ended' && s.time < MAX_SEC) {
        levelBot(s, BOT);
        step(s);
        s.events.length = 0;
      }
      if (s.outcome?.result === 'victory') r.win++;
      r.time.push(s.time);
      r.kills.push(s.kills);
      r.dmg.push(s.stats.damageTaken);
      r.downs.push(s.squad.reduce((a, m) => a + m.downedCount, 0));
      r.cells.push(s.rival?.stats.cells ?? 0);
      r.rk += sumRivalKills(s.killLog.killsByEnemy);
      r.esc += s.rival?.stats.escaped ?? 0;
      r.fight.push(...(s.rival?.stats.fightSec ?? []));
      r.assault.push(s.squad.filter((m) => m.classId === 'assault').reduce((a, m) => a + m.kills, 0) / Math.max(1, s.kills));
    }
    rows.push({
      무리: c,
      성공: `${r.win}/${SEEDS}`,
      '시간(초)': avg(r.time).toFixed(0),
      처치: avg(r.kills).toFixed(0),
      받은피해: avg(r.dmg).toFixed(0),
      쓰러짐: avg(r.downs).toFixed(1),
      조: avg(r.cells).toFixed(1),
      '응답회 처치': r.rk,
      이탈: r.esc,
      '조당 교전(초)': avg(r.fight).toFixed(1),
      '돌격병 처치 비중(%)': (avg(r.assault) * 100).toFixed(0),
    });
  }
  const keys = Object.keys(rows[0]);
  const table = [keys, keys.map(() => '---'), ...rows.map((r) => keys.map((k) => r[k]))].map((l) => `| ${l.join(' | ')} |`).join('\n');
  const out = `단계 ${STAGE}, 봇 ${BOT}, 시드 ${SEEDS}개, 편성 ${TEAM}, 신호기 ${BEACONS}\n${table}\n`;
  console.log(out);
  if (process.env.OUT) writeFileSync(process.env.OUT, out);
});
