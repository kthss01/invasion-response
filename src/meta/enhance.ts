// 강화 작업 규칙 (강화 병사 09): 유전자 시술·기갑 개조·감응 시험이 함께 쓰는 틀. 결정적이고 무작위를 쓰지 않는다.
// - 작업을 시작하면 재료를 내고 대원은 'enhancing' 이 되어 출격할 수 없다. 하루에 하루씩 줄고, 끝나면 결과를 대원 기록에 적는다.
// - 시설이 없어지면 그동안 멈춘다. 취소하면 재료 절반을 돌려받는다.
// 기갑병·감응병 규칙은 이 틀 위에 beginEnhance 로 작업을 올리고 finish 에 결과를 더한다.
import { findGene } from '../content/genes';
import type { EnhanceKind, ResourceBag, SoldierRecord } from '../squad/contract';
import { addKey, payBag } from './campaign';
import { finishPsiTest } from './psiTalent';
import { hasFacility } from './research';
import type { CampaignState, EnhanceJob, MetaError, MetaResult } from './types';

/** 강화 종류 → 필요한 시설 */
export const ENHANCE_FACILITY: Readonly<Record<EnhanceKind, string>> = { gene: 'gene-lab', mech: 'mech-lab', psi: 'psi-lab' };

/** 취소할 때 돌려받는 재료 비율 (내림) [잠정] */
export const ENHANCE_CANCEL_REFUND = 0.5;

export function enhanceJobOf(c: CampaignState, soldierId: string): EnhanceJob | undefined {
  return c.enhanceJobs.find((j) => j.soldierId === soldierId);
}

/** 이 대원이 이 강화를 시작할 수 없는 공통 사유. 없으면 null (재료 부족은 beginEnhance 가 본다) */
export function enhanceBlock(c: CampaignState, s: SoldierRecord, kind: EnhanceKind): MetaError | null {
  if (!hasFacility(c, ENHANCE_FACILITY[kind])) return 'no_facility';
  if (s.status === 'enhancing') return 'soldier_enhancing';
  if (s.status !== 'ready' || c.activeMission?.squadIds.includes(s.id)) return 'soldier_unavailable';
  if (s.enhance?.mech && kind !== 'mech') return 'mech_exclusive';
  return null;
}

/** 강화 작업을 시작한다: 공통 사유를 보고, 재료를 내고, 대원을 'enhancing' 으로 바꾼다 */
export function beginEnhance(
  campaign: CampaignState,
  soldierId: string,
  job: Pick<EnhanceJob, 'kind' | 'days' | 'gene' | 'mech'>,
  cost: ResourceBag,
): MetaResult<{ job: EnhanceJob }> {
  const src = campaign.roster.find((x) => x.id === soldierId);
  if (!src) return { ok: false, error: 'unknown_soldier' };
  const block = enhanceBlock(campaign, src, job.kind);
  if (block) return { ok: false, error: block };
  const c = structuredClone(campaign);
  const paid = payBag(c, cost);
  if (!paid) return { ok: false, error: 'not_enough_materials' };
  const days = Math.max(1, Math.floor(job.days));
  const started: EnhanceJob = { ...structuredClone(job), soldierId, days, daysLeft: days, paid };
  c.enhanceJobs.push(started);
  c.roster.find((x) => x.id === soldierId)!.status = 'enhancing';
  return { ok: true, campaign: c, job: structuredClone(started) };
}

/** 작업 취소: 대원은 바로 돌아오고 재료 절반을 돌려받는다 */
export function cancelEnhance(campaign: CampaignState, soldierId: string): MetaResult<{ refunded: Record<string, number> }> {
  const job = enhanceJobOf(campaign, soldierId);
  if (!job) return { ok: false, error: 'enhance_job_missing' };
  const c = structuredClone(campaign);
  c.enhanceJobs = c.enhanceJobs.filter((j) => j.soldierId !== soldierId);
  const s = c.roster.find((x) => x.id === soldierId);
  if (s?.status === 'enhancing') s.status = 'ready';
  const refunded: Record<string, number> = {};
  for (const [k, n] of Object.entries(job.paid)) {
    const back = Math.floor(n * ENHANCE_CANCEL_REFUND);
    if (back <= 0) continue;
    addKey(c, k, back);
    refunded[k] = back;
  }
  return { ok: true, campaign: c, refunded };
}

/** 출격할 수 있는가: 대기 중이고, 기갑병이면 슈트가 있어야 한다 */
export function canDeploy(s: SoldierRecord): boolean {
  return s.status === 'ready' && s.enhance?.mech?.suit !== 0;
}

/** 끝난 작업의 결과를 대원 기록에 적는다 */
function finish(s: SoldierRecord, job: EnhanceJob): void {
  if (job.gene && findGene(job.gene.id)) s.enhance = { ...s.enhance, genes: { ...s.enhance?.genes, [job.gene.slot]: job.gene.id } };
  if (job.mech) {
    const picks = (s.enhance?.mech?.picks ?? []).slice(0, job.mech.suit - 1);
    if (job.mech.pick) picks.push(job.mech.pick);
    s.enhance = { mech: { suit: job.mech.suit, picks, weaponTier: s.enhance?.mech?.weaponTier ?? 'conventional' } }; // 유전자 강화와 감응은 사라진다
  }
}

/** 하루 진행 (복사본에만 호출). 끝난 작업을 돌려준다 */
export function advanceEnhanceDay(c: CampaignState): EnhanceJob[] {
  if (c.enhanceJobs.length === 0) return [];
  const finished: EnhanceJob[] = [];
  for (const job of c.enhanceJobs) {
    if (!hasFacility(c, ENHANCE_FACILITY[job.kind])) continue;
    job.daysLeft -= 1;
    if (job.daysLeft > 0) continue;
    const s = c.roster.find((x) => x.id === job.soldierId);
    if (s) {
      if (s.status === 'enhancing') s.status = 'ready';
      finish(s, job);
      if (job.kind === 'psi') finishPsiTest(c, s);
    }
    finished.push(job);
  }
  c.enhanceJobs = c.enhanceJobs.filter((j) => j.daysLeft > 0);
  return finished;
}
