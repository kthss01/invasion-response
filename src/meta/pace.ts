// 기간을 줄인 뒤 하던 캠페인 맞추기 (결정 118): 옛 기간으로 시작한 일은 불러올 때 남은 날을 새 기간의 비율로 줄인다.
// 지금 정의보다 긴 일만 고치므로 몇 번을 불러와도 한 번만 줄고, 저장 형식은 그대로다. 연구는 쌓인 연구량이라 저절로 빨라진다.
import { EXCAVATION, findFacility } from '../content/facilities';
import { findFoundryProject } from '../content/foundry';
import { findGene } from '../content/genes';
import { MECH_CONVERT } from '../content/mech';
import { PSI_TEST } from '../content/psi';
import { SATELLITE } from '../content/strategy';
import { INTERCEPTOR_ORDERS } from '../content/ufos';
import type { CampaignState } from './types';

function shorten(job: { days: number; daysLeft: number }, days: number | undefined): void {
  if (days === undefined || job.days <= days) return;
  job.daysLeft = Math.min(days, Math.max(1, Math.ceil((job.daysLeft * days) / job.days)));
  job.days = days;
}

/** 진행 중인 공사·개량·강화·위성·요격기 제작을 새 기간에 맞춘다 (복사본에만 호출) */
export function shortenJobs(c: CampaignState): void {
  for (const j of c.base.jobs) if (j.kind !== 'repair') shorten(j, j.kind === 'excavate' ? EXCAVATION.days : findFacility(j.facility ?? '')?.days);
  for (const j of c.foundry.active) shorten(j, findFoundryProject(j.id)?.baseDays);
  for (const j of c.enhanceJobs) shorten(j, j.kind === 'gene' ? findGene(j.gene?.id ?? '')?.days : j.kind === 'mech' ? MECH_CONVERT.days : PSI_TEST.days);
  for (const o of c.strategy.satelliteOrders) shorten(o, SATELLITE.buildDays);
  for (const o of c.interceptorOrders ?? []) shorten(o, INTERCEPTOR_ORDERS[o.hullType]?.days);
}
