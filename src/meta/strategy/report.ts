// 월간 협약 보고 (04 3.5). 처리 순서는 결정성을 위해 고정한다:
// ⓪ 탐지하지 못한 비행체 활동(지역 +1) → ① 위성 지역 월말 공포 감소 → ② 이탈 → ③ 지원금 → ④ 인력 → ⑤ 유지비 → ⑥ 평가 등급.
// ⑦ 다음 달 사건 일정은 시드와 월 번호로 정해지므로(strategySchedule) 따로 저장하지 않는다.
import { facilityDef } from '../../content/facilities';
import { DEFECTION, MONTHLY_REPORT, PANIC, SATELLITE, STRATEGY_AREAS, findStrategyRegion } from '../../content/strategy';
import { nextRng } from '../random';
import type { CampaignState } from '../types';
import { clampPanic, leaveRegion } from './panic';
import { areaBonusActive, isCovered, regionsInArea, syncThreat } from './state';
import type { MonthlyReport, MonthlyReportRow, ReportGrade, StrategyEvent } from './types';

const GRADES: readonly ReportGrade[] = ['A', 'B', 'C', 'D', 'F'];

/** 부정 사건 수 → 등급 (이탈 2곳 이상이면 한 등급 더 내린다) */
export function reportGrade(negatives: number, leftThisReport: number): ReportGrade {
  const t = MONTHLY_REPORT.gradeThresholds;
  let i = negatives <= t[0] ? 0 : negatives <= t[1] ? 1 : negatives <= t[2] ? 2 : negatives <= t[3] ? 3 : 4;
  if (leftThisReport >= MONTHLY_REPORT.gradeDropLeft) i = Math.min(GRADES.length - 1, i + 1);
  return GRADES[i];
}

/** 한 달에 협약을 떠나는 지역의 상한 (보통 2곳, 어려움 3곳) */
export function monthlyLeaveCap(c: CampaignState): number {
  return c.strategy.difficulty === 'hard' ? DEFECTION.maxPerMonthHard : DEFECTION.maxPerMonth;
}

/** 기지 유지비: Σ 완공 시설(칸마다) + 요격기 1기당 20 */
export function monthlyUpkeep(c: CampaignState): number {
  let sum = 0;
  for (const cell of c.base.cells) if (cell.facility) sum += facilityDef(cell.facility).upkeep;
  return sum + MONTHLY_REPORT.interceptorUpkeep * c.interceptors.length;
}

/** 권역 위성 수에 따른 월간 인력 (1·2·3번째 위성 +2 / +3 / +5) */
export function areaPersonnel(covered: number): number {
  let n = 0;
  for (let i = 0; i < Math.min(covered, SATELLITE.personnelBySatellite.length); i++) n += SATELLITE.personnelBySatellite[i];
  return n;
}

/**
 * 월간 보고를 처리한다(복사본에만). month 는 보고하는 달(1부터). 자금·인력·지역 상태를 바꾸고
 * 보고서를 strategy.lastReport 에 남기며, 사건(보고·이탈·패배)을 events 에 더한다.
 */
export function runMonthlyReport(c: CampaignState, month: number, events: StrategyEvent[]): MonthlyReport {
  const s = c.strategy;
  const rng = nextRng(c);
  const before = new Map(s.regions.map((r) => [r.id, r.panic]));

  // ⓪ 탐지하지 못한 비행체 활동
  for (const [id, n] of Object.entries(s.undetected)) {
    const r = s.regions.find((x) => x.id === id);
    if (r && !r.left && n > 0) r.panic = clampPanic(r.panic + PANIC.ufoUndetected);
  }
  s.undetected = {};

  // ① 위성 지역 월말 공포 감소
  for (const r of s.regions) {
    if (!isCovered(r) || r.panic <= 0) continue;
    const p = r.panic >= 5 ? PANIC.monthEndDecrease[5] : r.panic === 4 ? PANIC.monthEndDecrease[4] : PANIC.monthEndDecrease.other;
    if (rng.next() < p) r.panic -= 1;
  }

  // ② 이탈: 공포 5 지역 (방치 100%, 아니면 50%), 한 달 최대 2곳(어려움 3곳). 판정 순서는 시드로 섞는다
  const leftRegions: string[] = [];
  for (const r of rng.shuffle(s.regions.filter((x) => !x.left && x.panic >= PANIC.max))) {
    const chance = r.neglected ? DEFECTION.neglectedChance : DEFECTION.normalChance;
    const roll = rng.next();
    if (leftRegions.length >= monthlyLeaveCap(c)) continue;
    if (roll < chance && leaveRegion(c, r.id, 'panic', events)) leftRegions.push(r.id);
  }

  // ③ 지원금
  let regionFunding = 0;
  const rows: MonthlyReportRow[] = s.regions.map((r) => {
    const funding = isCovered(r) ? (findStrategyRegion(r.id)?.funding ?? 0) : 0;
    regionFunding += funding;
    return { regionId: r.id, panicBefore: before.get(r.id) ?? r.panic, panicAfter: r.panic, funding, satellite: r.satellite === 'active', left: leftRegions.includes(r.id) };
  });
  let mul = 1;
  if (areaBonusActive(s, MONTHLY_REPORT.fundingBonusArea)) mul *= MONTHLY_REPORT.fundingBonusMul;
  if (s.gradeBonus) mul *= MONTHLY_REPORT.gradeAMul;
  const gross = Math.round((MONTHLY_REPORT.baseFunding + regionFunding) * mul);
  const bonusFunding = gross - MONTHLY_REPORT.baseFunding - regionFunding;

  // ④ 인력: 권역마다 위성 수에 따른 과학자·기술자
  let scientistsGained = 0;
  let engineersGained = 0;
  for (const a of STRATEGY_AREAS) {
    const n = areaPersonnel(regionsInArea(s, a.id).filter(isCovered).length);
    if (a.personnel === 'scientists') scientistsGained += n;
    else engineersGained += n;
  }
  c.staffing.scientists += scientistsGained;
  s.engineersGained += engineersGained;

  // ⑤ 유지비, 정산 (자금 = 에너지 시료, 0 아래로 내려가지 않는다)
  const upkeep = monthlyUpkeep(c);
  const net = gross - upkeep;
  const deficit = c.materials.sample + net < 0;
  c.materials.sample = Math.max(0, c.materials.sample + net);
  if (deficit) s.negatives += 1;

  // ⑥ 평가 등급
  const grade = reportGrade(s.negatives, leftRegions.length);
  const warnings = s.regions
    .filter((r) => !r.left && r.panic >= 4)
    .map((r) => `${findStrategyRegion(r.id)?.name ?? r.id} 공포 ${r.panic}${r.panic >= PANIC.max ? ' — 이탈 위험' : ''}${r.neglected ? ' (방치)' : ''}`);
  const report: MonthlyReport = {
    month,
    grade,
    negatives: s.negatives,
    baseFunding: MONTHLY_REPORT.baseFunding,
    regionFunding,
    bonusFunding,
    upkeep,
    net,
    deficit,
    scientistsGained,
    engineersGained,
    rows,
    leftRegions,
    warnings,
    events: { ...s.monthEvents },
  };
  s.negatives = 0;
  s.monthEvents = {};
  s.gradeBonus = grade === 'A';
  s.lastReport = report;
  events.push({ kind: 'monthlyReport', report: structuredClone(report) });
  syncThreat(c);
  return report;
}

/** 다음 보고 지원금 미리보기 (지휘소 표시용, 상태를 바꾸지 않는다) */
export function fundingPreview(c: CampaignState): number {
  const s = c.strategy;
  let sum = MONTHLY_REPORT.baseFunding;
  for (const r of s.regions) if (isCovered(r)) sum += findStrategyRegion(r.id)?.funding ?? 0;
  let mul = areaBonusActive(s, MONTHLY_REPORT.fundingBonusArea) ? MONTHLY_REPORT.fundingBonusMul : 1;
  if (s.gradeBonus) mul *= MONTHLY_REPORT.gradeAMul;
  return Math.round(sum * mul);
}

