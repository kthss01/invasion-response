// 공중전 밸런스 측정: 비행체 등급 × 무장 조합마다 봇으로 여러 시드를 돌려 격추율·시간·피해를 표로 낸다.
// 실행: npm run sim:air  (SIM=1 vitest, tools/*.sim.ts)
// 목표 [잠정] (04 문서 4.12): 적정 무장의 봇 격추율 70~85%, 격추까지 교전 시간의 50~80%, 레벨업 3~6회.
import { test } from 'vitest';
import { UFO_ORDER, UFOS } from '../src/content/airWaves';
import { runBot } from '../src/air/botRun';
import type { UfoClass } from '../src/squad/contract';

const SEEDS = Number(process.env.AIR_SEEDS ?? 12);
/** 사람 흉내 반응 간격(초). 0 이면 매 틱 반응하는 봇 */
const REACT = Number(process.env.AIR_REACT ?? 0);

/** 비행체마다 "적정 장비" 가정 [잠정] — 진척에 따라 무장이 오른다 */
const LOADOUTS: Record<UfoClass, { hullType: string; weaponPart: string; moduleParts: string[] }[]> = {
  scoutSmall: [{ hullType: 'interceptor', weaponPart: 'air-missile', moduleParts: [] }, { hullType: 'interceptor', weaponPart: 'air-cannon', moduleParts: [] }],
  scoutLarge: [{ hullType: 'interceptor', weaponPart: 'air-missile', moduleParts: ['mod-dodge'] }, { hullType: 'interceptor', weaponPart: 'air-cannon', moduleParts: ['mod-plating'] }],
  abductor: [{ hullType: 'interceptor', weaponPart: 'air-laser', moduleParts: ['mod-dodge'] }],
  transport: [{ hullType: 'interceptor', weaponPart: 'air-laser', moduleParts: ['mod-aim'] }],
  warship: [{ hullType: 'interceptor-adv', weaponPart: 'air-pulse', moduleParts: ['mod-dodge', 'mod-plating'] }],
  command: [{ hullType: 'interceptor-adv', weaponPart: 'air-lance', moduleParts: ['mod-dodge', 'mod-track'] }, { hullType: 'interceptor-adv', weaponPart: 'air-pulse', moduleParts: ['mod-aim', 'mod-track'] }],
  hunter: [{ hullType: 'interceptor', weaponPart: 'air-missile', moduleParts: ['mod-dodge'] }],
};

test('공중전 봇 밸런스 표', () => {
  const rows: string[] = [];
  rows.push('| 모선 | 기체 | 무장 | 모듈 | 격추율 | 이탈 | 손실 | 평균 시간 | 격추까지 평균 (제한) | 평균 내구 잔량 | 레벨업 | 처치 | 최대 적 탄 |');
  rows.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|');
  for (const ufo of UFO_ORDER) {
    for (const lo of LOADOUTS[ufo]) {
      let shot = 0;
      let esc = 0;
      let lost = 0;
      let time = 0;
      let winTime = 0;
      let hullFrac = 0;
      let lv = 0;
      let kills = 0;
      let peakShots = 0;
      for (let seed = 1; seed <= SEEDS; seed++) {
        const r = runBot({ ufoClass: ufo, seed, reaction: REACT, ...lo });
        if (r.report.outcome === 'shotDown') {
          shot++;
          winTime += r.report.timeSec;
        }
        else if (r.report.outcome === 'escaped') esc++;
        else if (r.report.outcome === 'lost') lost++;
        time += r.report.timeSec;
        hullFrac += r.report.hullAfter / r.state.craft[0].hullMax;
        lv += r.levelUps;
        kills += r.report.escortKills;
        peakShots = Math.max(peakShots, r.state.stats.peakEnemyShots);
      }
      const pct = (n: number) => `${Math.round((n / SEEDS) * 100)}%`;
      rows.push(
        `| ${UFOS[ufo].name} | ${lo.hullType} | ${lo.weaponPart} | ${lo.moduleParts.join(',') || '-'} | ${pct(shot)} | ${pct(esc)} | ${pct(lost)} | ${(time / SEEDS).toFixed(0)}초 | ${shot ? (winTime / shot).toFixed(0) + '초' : '-'} (${UFOS[ufo].timeSec}초) | ${(hullFrac / SEEDS).toFixed(2)} | ${(lv / SEEDS).toFixed(1)} | ${(kills / SEEDS).toFixed(0)} | ${peakShots} |`,
      );
    }
  }
  process.stdout.write(`\n시드 ${SEEDS}개 기준, 반응 간격 ${REACT}초\n` + rows.join("\n") + "\n");
}, 600_000);
