// 행동이 바뀌는 능력의 "바뀌는 수치" (전 → 후). 수치 보정형 능력(BALANCE.abilities)은 model.ts statChanges 가 읽는다.
// 숫자는 모두 규칙 데이터(BALANCE.abilityFx·hpCells, 능력의 trigger)에서 읽는다. 없던 행동이면 전 값은 "없음"이다.
import { BALANCE } from '../../content/balance';
import { everyNth } from '../../content/cellText';
import { findAbility, RELOAD_MODS } from '../../content/classes';
import { squadGunStats } from '../../simulation/gunStats';
import type { GunId, WeaponTier } from '../../squad/contract';
import type { StatChange } from './model';

export interface FxContext {
  gun: GunId;
  tier: WeaponTier;
  /** 체력 칸 규칙인가 */
  cells: boolean;
}

const FX = BALANCE.abilityFx;
const CELLS = BALANCE.hpCells;
const ROCKET = BALANCE.classKits.rocket;

const num = (v: number): string => String(Math.round(v * 100) / 100);
const sec = (v: number): string => `${num(v)}초`;
const row = (label: string, from: string, to: string): StatChange => ({ label, from, to });
const gain = (label: string, to: string | number): StatChange => row(label, '없음', String(to));
const times = (label: string, to: number, from = 1): StatChange => row(label, `×${num(from)}`, `×${num(to)}`);
const upTo = (label: string, to: number): StatChange => row(label, '×1', `최대 ×${num(to)}`);

const trigger = (id: string): { every: number; lasts: number; uses: number } => {
  const t = findAbility(id)?.trigger;
  return {
    every: t?.kind === 'cooldown' ? t.cooldownSec : 0,
    lasts: t && t.kind !== 'passive' ? (t.durationSec ?? 0) : 0,
    uses: t?.kind === 'perMission' ? t.uses : 0,
  };
};
const tierMul = (x: FxContext): number => BALANCE.weaponTiers[x.tier].damageMul;
/** 거치와 제압이 있는 기관총의 수치. 지금 총이 기관총이 아니면 중기관총 */
const machineGun = (x: FxContext) => {
  const w = squadGunStats(BALANCE, x.gun);
  return w.brace && w.hitSlow ? w : squadGunStats(BALANCE, 'hmg');
};

const ROWS: Readonly<Record<string, (x: FxContext) => StatChange[]>> = {
  // ─── 돌격병 ───
  assault_close_quarters: () => [times('돌입 중 연사', 1 + FX.closeQuarters.fireRateBonus), times('돌입 중 이동', 1 + FX.closeQuarters.speedBonus), gain('뛰쳐나가는 거리', FX.closeQuarters.dist)],
  assault_breach_fire: () => [gain('맞은 적을 밀어내는 거리', FX.breachPush.push)],
  assault_quick_recover: (x) => [
    x.cells ? gain('적이 가까울 때 공격 막기', everyNth(FX.quickRecover.closeCut)) : times('적이 가까울 때 받는 피해', 1 - FX.quickRecover.closeCut),
    times(`맞은 뒤 ${sec(FX.quickRecover.sec)} 동안 이동`, 1 + FX.quickRecover.speedBonus),
  ],
  assault_dash: () => [
    row('돌입 주기', sec(trigger('assault_close_quarters').every), sec(FX.dash.closeQuartersCooldown)),
    row('뛰쳐나가는 거리', String(FX.closeQuarters.dist), String(FX.dash.dist)),
    times('돌입 중 이동', 1 + FX.closeQuarters.speedBonus + FX.dash.speedBonus, 1 + FX.closeQuarters.speedBonus),
  ],
  assault_grit: (x) => [x.cells ? gain('체력 1칸을 되찾는 처치', `${CELLS.grit.kills}번`) : gain('가까운 적을 처치할 때 회복', `HP ${FX.grit.heal}`)],
  assault_hit_and_run: () => [times(`처치 뒤 ${sec(FX.hitAndRun.sec)} 동안 이동`, 1 + FX.hitAndRun.speedBonus), times(`처치 뒤 ${sec(FX.hitAndRun.sec)} 동안 연사`, 1 + FX.hitAndRun.fireRateBonus)],
  // 칸 규칙에서는 누구나 맞으면 둘레를 조금 밀어낸다
  assault_counter: (x) => [
    row('맞을 때 밀어내는 반경', x.cells ? String(CELLS.push.radius) : '없음', String(FX.counter.radius)),
    row('맞을 때 밀어내는 거리', x.cells ? String(CELLS.push.dist) : '없음', String(FX.counter.push)),
    gain('밀려난 적이 받는 피해', Math.round(FX.counter.damage * tierMul(x))),
  ],
  assault_frenzy: () => [row('돌입 시간', sec(trigger('assault_close_quarters').lasts), `최대 ${sec(trigger('assault_close_quarters').lasts + FX.frenzy.maxExtraSec)}`)],
  assault_hold_on: () => [gain('쓰러질 공격을 버티는 횟수', `${trigger('assault_hold_on').uses}번`), gain('버틴 뒤 더 길어지는 무적', sec(trigger('assault_hold_on').lasts))],
  assault_spearhead: () => [upTo('처치를 이어 갈 때 피해', 1 + FX.spearhead.perStack * FX.spearhead.maxStacks), upTo('처치를 이어 갈 때 이동', 1 + FX.spearhead.fullSpeedBonus)],
  // ─── 중화기병 ───
  heavy_rocket_launcher: (x) => [gain('로켓 피해', Math.round(ROCKET.damage * tierMul(x))), gain('로켓 폭발 반경', ROCKET.radius)],
  heavy_spin_up: () => [upTo(`${sec(FX.spinUp.rampSec)} 이어 쏠 때 연사`, 1 + FX.spinUp.maxBonus)],
  heavy_pinning_fire: (x) => {
    const base = machineGun(x).hitSlow!;
    return [times('맞은 적의 이동', FX.pinning.slowMul, base.mul), row('맞은 적이 느려지는 시간', sec(base.sec), sec(FX.pinning.sec))];
  },
  heavy_corrode: () => [times(`로켓에 맞은 적이 ${sec(FX.corrode.sec)} 동안 받는 피해`, FX.corrode.damageMul)],
  heavy_shockwave: () => [gain('로켓이 적을 밀어내는 거리', FX.shockwave.push)],
  heavy_suppress: () => [times('훑는 동안 연사', FX.suppress.fireRateMul), gain('훑는 폭', `좌우 ${Math.round((FX.suppress.arc * 180) / Math.PI)}도`), gain('맞은 원거리 적이 조준하지 못하는 시간', sec(FX.suppress.sec))],
  heavy_barrage: () => [gain('잇달아 쏘는 로켓', `${FX.barrage.rockets}발`)],
  heavy_braced: (x) => {
    const w = machineGun(x);
    return [times('걸으면서 쏠 때 피해', w.brace!.damageMul), ...((w.moveRateMul ?? 1) === 1 ? [] : [times('걸으면서 쏠 때 연사', 1, w.moveRateMul)])];
  },
  heavy_firestorm: () => [row('로켓 주기', sec(ROCKET.interval), sec(ROCKET.interval * FX.firestorm.cooldownMul)), gain('폭발 자리의 불길', `초당 ${FX.firestorm.dps}, ${sec(FX.firestorm.sec)}`)],
  // ─── 저격병 ───
  sniper_marksman: () => [times('강화 사격 피해', FX.marksman.damageMul)],
  sniper_stagger: () => [gain('맞은 적이 멈추는 시간', sec(FX.stagger.sec)), gain('함께 멈추는 둘레', FX.stagger.radius), gain('둘레의 적이 멈추는 시간', sec(FX.stagger.aroundSec))],
  sniper_steady_hand: (x) => {
    const move = squadGunStats(BALANCE, x.gun).moveSpreadMul ?? 1;
    return move > 1 ? [times('걸으면서 쏠 때 퍼짐', 1, move)] : [];
  },
  sniper_execute: () => [row('강화 사격이 지나간 적', `피해 ×${num(FX.marksman.damageMul)}`, '모두 처치')],
  sniper_mark: () => [times('지정한 적이 분대에게 받는 피해', FX.mark.damageMul)],
  sniper_finisher: () => [times(`체력 ${Math.round(FX.finisher.hpBelow * 100)}% 이하인 적에게 피해`, FX.finisher.damageMul)],
  sniper_close_guard: () => [gain('붙은 적에게 응사하는 반경', FX.enemyCloseRadius)],
  sniper_chain_shot: () => [gain('처치하면 이어 쏘는 발', `${FX.chain.max}발`)],
  // ─── 의무병 ───
  support_medic_kit: (x) => [gain('치료 반경', BALANCE.classKits.heal.radius), x.cells ? gain('한 번의 치료', '한 명 1칸') : gain('회복량', `HP ${BALANCE.classKits.heal.amount}`)],
  support_field_command: () => {
    const f = BALANCE.squad.fieldCommand;
    return [times(`반경 ${f.radius} 안 대원 연사`, 1 + f.fireRateBonus), gain(`반경 ${f.radius} 안 대원 조준`, `+${f.aim}`)];
  },
  support_combat_stim: (x) => [
    times(`반경 ${FX.combatStim.radius} 안 대원 연사`, 1 + FX.combatStim.fireRateBonus),
    times(`반경 ${FX.combatStim.radius} 안 대원 장전 시간`, FX.combatStim.reloadMul),
    ...(x.cells ? [gain('보호막을 거는 대원', '1명')] : []),
  ],
  support_long_smoke: (x) => [gain('연막 반경', FX.smoke.radius), x.cells ? gain('연막 안에서 탄 막기', everyNth(FX.smoke.reduction)) : times('연막 안에서 받는 원거리 피해', 1 - FX.smoke.reduction)],
  support_target_share: (x) => [
    times(`의무병이 맞힌 적이 ${sec(FX.targetShare.sec)} 동안 받는 피해`, FX.targetShare.damageMul),
    ...(x.cells ? [times('의무병의 보호막이 깨질 때 밀어내는 거리', CELLS.ward.breakPushMul)] : []),
  ],
  support_ammo_share: (x) => [
    times(`반경 ${BALANCE.squad.ammoShareRadius} 안 대원 장전 시간`, RELOAD_MODS.ammoShareReloadMul),
    ...(x.cells ? [row('깨진 보호막을 다시 걸기까지', sec(CELLS.ward.restSec), sec(CELLS.ward.restSec * CELLS.ward.ammoShareRestMul))] : []),
  ],
  support_rally: (x) => [gain('일으킨 대원의 체력', x.cells ? `${CELLS.medic.rallyCells}칸` : `${Math.round(FX.rally.hpFrac * 100)}%`)],
  support_morale: (x) => [
    times(`${sec(FX.morale.sec)} 동안 분대 피해`, FX.morale.damageMul),
    x.cells ? gain(`${sec(FX.morale.sec)} 동안 공격 막기`, everyNth(1 - FX.morale.damageTakenMul)) : times(`${sec(FX.morale.sec)} 동안 받는 피해`, FX.morale.damageTakenMul),
  ],
  support_shelter: (x) => [x.cells ? gain('모두가 되찾는 체력', '1칸') : gain('피해를 받지 않는 시간', sec(trigger('support_shelter').lasts))],
  support_combat_care: (x) => [
    times(`${sec(FX.combatCare.sec)} 동안 분대 이동`, 1 + FX.combatCare.speedBonus),
    times(`${sec(FX.combatCare.sec)} 동안 분대 연사`, 1 + FX.combatCare.fireRateBonus),
    ...(x.cells ? [row('방호 자극제가 보호막을 거는 대원', '1명', `${CELLS.ward.combatCareTargets}명`)] : []),
  ],
  support_lifeline: (x) => [times('분대 출혈 시간', FX.lifeline.bleedMul), x.cells ? gain('쓰러진 대원이 일어나는 치료', `${CELLS.medic.lifelineHeals}번`) : gain('쓰러진 대원의 회복', `HP ${FX.lifeline.downedHeal}`)],
};

/** 능력이 바꾸는 행동의 수치. 수치 보정뿐인 능력이면 빈 배열 */
export function fxChanges(id: string, x: FxContext): StatChange[] {
  return ROWS[id]?.(x) ?? [];
}
