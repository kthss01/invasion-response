// 피로 교대 측정 (19 문서 8절, 16 문서 6.5절): 출격 간격과 인원을 정해 놓고 정원 6명과 10명의 피로를 견준다.
// 실행: node scripts/run-sim.mjs tools/fatigue.sim.ts (1초 안팎). 회복을 바꿔 보려면 RECOVER=10
// 캠페인 도구(economy.sim.ts)는 약 2.2일에 한 번 나간다. 사람은 더 자주 나갈 수 있어 간격을 따로 바꿔 본다.
import { it } from 'vitest';
import { FATIGUE, FATIGUE_STAGES, fatigueStage } from '../src/content/fatigue';
import { newCampaign, pickSortie } from '../src/meta';
import { addSortieFatigue, advanceFatigueDay } from '../src/meta/fatigue';
import type { ClassId, RankIndex } from '../src/squad/contract';

if (process.env.RECOVER) Object.assign(FATIGUE, { recoverPerDay: Number(process.env.RECOVER) });
const CLASSES: ClassId[] = ['assault', 'heavy', 'sniper', 'support'];
const SORTIES = 40;

/** 정원 team 명, 출격 size 명, gap 일마다 한 번. 출격한 사람의 다섯에 하나는 쓰러진다 [가정] */
function measure(team: number, size: number, gap: number): string {
  const c = newCampaign(1, { rosterSize: team });
  c.roster.forEach((s, i) => Object.assign(s, { classId: CLASSES[i % CLASSES.length], rank: Math.max(1, 5 - Math.floor(i / 2)) as RankIndex }));
  const count: Record<string, number> = { fresh: 0, tired: 0, exhausted: 0 };
  let day = 0;
  let sum = 0;
  let officers = 0;
  let kinds = 0;
  let n = 0;
  for (let k = 0; k < SORTIES; k++) {
    for (; day < Math.floor(k * gap); day++) advanceFatigueDay(c);
    const crew = pickSortie(c.roster, size);
    officers += Number(crew.some((s) => s.rank >= 4));
    kinds += new Set(crew.map((s) => s.classId)).size;
    for (const s of crew) {
      count[fatigueStage(s.fatigue).id] += 1;
      sum += s.fatigue ?? 0;
      addSortieFatigue(s, n++ % 5 === 0 ? 1 : 0);
    }
  }
  const all = SORTIES * size;
  return `${FATIGUE_STAGES.map((d) => `${Math.round((count[d.id] / all) * 100)}`).join(' / ')} | ${Math.round(sum / all)} | ${Math.round((officers / SORTIES) * 100)}% | ${(kinds / SORTIES).toFixed(1)}`;
}

it('피로 교대 측정', () => {
  const rows = [`회복 하루 ${FATIGUE.recoverPerDay}, 출격 ${SORTIES}번, 다섯에 하나 쓰러짐`, '정원 | 출격 | 간격(일) | 정상/지침/탈진 % | 평균 피로 | 장교 있음 | 병과 수'];
  for (const gap of [1, 1.5, 2]) for (const size of [4, 5, 6]) for (const team of [6, 8, 10]) rows.push(`${team} | ${size} | ${gap} | ${measure(team, size, gap)}`);
  process.stdout.write(`${rows.join('\n')}\n`);
});
