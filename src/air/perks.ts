// 비행 특기가 공중전에 주는 효과 (결정 89). 상태를 읽기만 하고, 특기가 없으면 언제나 배율 1 이다.
import { PERK_FX } from '../content/pilotPerks';
import { AIR_FLARE } from '../content/aircraft';
import type { AirState, Craft } from './state';

export function hasPerk(c: Pick<Craft, 'perks'>, id: string): boolean {
  return c.perks.includes(id);
}

export function flareMax(perks: readonly string[]): number {
  return AIR_FLARE.max + (perks.includes('spare-flares') ? PERK_FX.flareAdd : 0);
}

export function flareRecharge(c: Craft): number {
  return AIR_FLARE.recharge * (hasPerk(c, 'spare-flares') ? PERK_FX.flareRecharge : 1);
}

/** 화력 배율: 회피 반격(자기 기체)과 편대 지휘(편대장의 특기가 동료에게) */
export function perkDamageMul(state: AirState, c: Craft): number {
  const lead = state.craft[0];
  return (c.counterLeft > 0 ? PERK_FX.counterDamage : 1) * (c !== lead && lead.alive && hasPerk(lead, 'wing-lead') ? PERK_FX.wingDamage : 1);
}

export function perkEscortMul(owner: Craft | null): number {
  return owner && hasPerk(owner, 'escort-hunter') ? PERK_FX.escortDamage : 1;
}

export function perkPartMul(owner: Craft | null): number {
  return owner && hasPerk(owner, 'weak-point') ? PERK_FX.partDamage : 1;
}
