// 진행 상황 시험용 캠페인: 여러 일이 함께 돌아가는 기지(busy)와 다 놀고 있는 기지(idle)
import { SHAFT_COL } from '../src/content/facilities';
import { SATELLITE } from '../src/content/strategy';
import {
  beginGene, buildFacility, enqueueResearch, excavateCell, newCampaign, orderInterceptor, orderSatellites, requestRecruit, startFoundry, startResearch, type CampaignState,
} from '../src/meta';
import { ok, rich, withFacilities } from './meta-helpers';

/** 규칙이 받아 주는 첫 칸에 공사를 주문한다 */
function firstCell(c: CampaignState, order: (c: CampaignState, floor: number, col: number) => ReturnType<typeof excavateCell>): CampaignState {
  const why = new Set<string>();
  for (const x of c.base.cells) {
    if (x.col === SHAFT_COL) continue;
    const r = order(c, x.floor, x.col);
    if (r.ok) return r.campaign;
    why.add(r.shortages.map((s) => s.kind).join('+'));
  }
  throw new Error(`공사할 칸이 없다: ${[...why].join(', ')}`);
}

export function busyCampaign(funds = 260): CampaignState {
  let c = withFacilities(rich(newCampaign(2026), 5000), 'lab', 'foundry', 'gene-lab');
  c.day = 38;
  c.hour = 9;
  c.base.day = 38;
  c.storyProgress = 2;
  c.research.done.push('analysis:fragments', 'autopsy:linker');
  c.stores.fragment = 200;
  c.stores.gel = 60;
  c.stores['specimen:chaser'] = 2;
  c = ok(startResearch(c, 'analysis:alloy')).campaign;
  c = ok(enqueueResearch(c, 'autopsy:chaser')).campaign;
  c = ok(startFoundry(c, 'foundry:salvage')).campaign;
  c = ok(startFoundry(c, 'foundry:scope-plus')).campaign;
  // 다음 층의 승강 통로를 놓고, 빈 칸 하나를 뚫어 두고 짓는다
  const shaft = c.base.cells.find((x) => x.col === SHAFT_COL && !x.excavated)!;
  Object.assign(shaft, { excavated: true, facility: 'lift' });
  const dug = firstCell(c, (x, f, col) => excavateCell(x, f, col)).base.jobs[0];
  c.base.cells.find((x) => x.floor === dug.floor && x.col === dug.col)!.excavated = true;
  c = firstCell(c, (x, f, col) => buildFacility(x, f, col, 'power'));
  c = firstCell(c, (x, f, col) => excavateCell(x, f, col));
  c = firstCell(c, (x, f, col) => excavateCell(x, f, col));
  c = ok(orderSatellites(c, 1)).campaign;
  c = ok(orderInterceptor(c, 'interceptor')).campaign;
  c = ok(requestRecruit(c)).campaign;
  c = ok(beginGene(c, c.roster[4].id, 'mind_wall')).campaign;
  c = structuredClone(c);
  Object.assign(c.roster[1], { status: 'wounded', woundMissions: 2 });
  Object.assign(c.roster[2], { status: 'wounded', woundMissions: 1 });
  Object.assign(c.interceptors[0], { status: 'repairing', repairDays: 3, hull: c.interceptors[0].hullMax * 0.4 });
  Object.assign(c.pilots[0], { status: 'resting', restDays: 2 });
  c.strategy.satelliteOrders[0].daysLeft = SATELLITE.buildDays - 2;
  c.materials = { sample: funds, alloy: 40, core: 6 };
  return c;
}

export function idleCampaign(): CampaignState {
  const c = withFacilities(rich(newCampaign(2026), 300), 'foundry');
  c.day = 12;
  c.base.day = 12;
  c.storyProgress = 2;
  c.research.done.push('analysis:fragments');
  c.stores.fragment = 60;
  c.strategy.satelliteStock = 1;
  return c;
}
