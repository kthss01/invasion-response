// 행동이 바뀌는 능력의 "바뀌는 수치" (전 → 후). 수치 보정형 능력(BALANCE.abilities)은 model.ts statChanges 가 읽는다.
// 숫자는 모두 규칙 데이터(BALANCE.abilityFx·hpCells, 능력의 trigger)에서 읽는다. 없던 행동이면 전 값은 "없음"이다.
import { BALANCE } from '../../content/balance';
import { everyNth } from '../../content/cellText';
import { findAbility } from '../../content/classes';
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

const A = BALANCE.acts;
const deg = (rad: number): string => `좌우 ${Math.round((rad * 180) / Math.PI)}도`;
const hurt = (x: FxContext, base: number): number => Math.round(base * tierMul(x));
/** 유탄·폭약처럼 터지는 것 */
const blast = (x: FxContext, what: string, c: { radius: number; damage: number }): StatChange[] => [gain(`${what} 피해`, hurt(x, c.damage)), gain(`${what} 반경`, c.radius)];

const ROWS: Readonly<Record<string, (x: FxContext) => StatChange[]>> = {
  // ─── 돌격병 ───
  assault_close_quarters: () => [gain('잇달아 쏘는 산탄', `${A.closeBlast.shots}발`), gain('앞의 적을 밀어내는 거리', A.closeBlast.push)],
  assault_slug: (x) => [gain('꿰뚫는 한 발의 피해', hurt(x, A.slug.damage)), gain('닿는 거리', A.slug.range)],
  // 칸 규칙에서는 누구나 맞으면 둘레를 조금 밀어낸다
  assault_counter: (x) => [
    row('맞을 때 밀어내는 반경', x.cells ? String(CELLS.push.radius) : '없음', String(FX.counter.radius)),
    row('맞을 때 밀어내는 거리', x.cells ? String(CELLS.push.dist) : '없음', String(FX.counter.push)),
    gain('밀려난 적이 받는 피해', hurt(x, FX.counter.damage)),
  ],
  assault_rapid_blast: () => [row('근접 제압', `${A.closeBlast.shots}발`, `${A.closeBlast.rapid}발`)],
  assault_sweep_blast: () => [row('근접 제압이 덮는 곳', '앞쪽', '온 둘레')],
  assault_dragon_breath: (x) => [gain('불길', `초당 ${hurt(x, A.dragonBreath.dps)}, ${sec(A.dragonBreath.sec)}`), gain('닿는 거리', A.dragonBreath.reach)],
  assault_grit: (x) => [x.cells ? gain('체력 1칸을 되찾는 처치', `${CELLS.grit.kills}번`) : gain('가까운 적을 처치할 때 회복', `HP ${FX.grit.heal}`)],
  assault_frenzy: () => [times(`${sec(trigger('assault_frenzy').lasts)} 동안 연사`, 1 + A.frenzy.fireRateBonus), row('그동안 쓰는 탄', '쏜 만큼', '없음')],
  assault_hold_on: () => [gain('쓰러질 공격을 버티는 횟수', `${trigger('assault_hold_on').uses}번`), gain('버틴 뒤 더 길어지는 무적', sec(trigger('assault_hold_on').lasts))],
  assault_spearhead: () => [gain('근접 제압 한 발마다 함께 쏘는 대원', '분대 전원')],
  assault_guardian: () => [gain('동료 둘레에서 떨쳐 내는 거리', A.guardian.push), gain('떨쳐 내는 반경', A.guardian.radius)],
  // ─── 보병 ───
  infantry_focus_fire: () => [times(`${sec(trigger('infantry_focus_fire').lasts)} 동안 연사`, A.focus.rateMul), gain('쓸어 쏘는 폭', deg(A.focus.arc))],
  infantry_cover_fire: () => [times('동료가 장전하는 동안 연사', 1 + A.coverFire.fireRateBonus)],
  infantry_grenade: (x) => [gain('유탄', `${sec(trigger('infantry_grenade').every)}마다`), ...blast(x, '유탄', A.grenade)],
  infantry_long_burst: () => [row('집중 사격 시간', sec(trigger('infantry_focus_fire').lasts), sec(A.focus.longSec))],
  infantry_finishing_grenade: (x) => [gain('집중 사격이 끝날 때 유탄', '1발'), ...blast(x, '유탄', A.grenade)],
  infantry_twin_target: () => [row('한 번에 겨누는 적', '1', '2'), gain('두 번째 탄의 피해', `×${num(A.twinTarget.damageMul)}`)],
  infantry_flash_shell: () => [gain('눈을 멀게 하는 반경', A.flashShell.radius)],
  infantry_cluster_shell: (x) => [gain('갈라지는 작은 탄', `${A.cluster.count}개`), gain('작은 탄 피해', hurt(x, A.cluster.damage))],
  infantry_hold_line: (x) => [gain('넘어온 적이 멈추는 시간', sec(A.holdLine.stunSec)), gain('넘어온 적이 받는 피해', hurt(x, A.holdLine.damage))],
  infantry_grenade_volley: () => [gain('한꺼번에 쏘는 유탄', `${A.volley.count}발`)],
  infantry_unbroken: () => [gain('쓰러뜨릴 때마다 늘어나는 집중 사격', sec(A.focus.killSec)), gain('늘어나는 한도', sec(A.focus.killMax))],
  infantry_thermobaric: () => [row('유탄 반경', String(A.grenade.radius), String(Math.round(A.grenade.radius * A.thermobaric.radiusMul))), gain('터진 자리의 불길', sec(FX.firestorm.sec))],
  // ─── 로켓병 ───
  heavy_rocket_launcher: (x) => [gain('로켓 피해', hurt(x, ROCKET.damage)), gain('로켓 폭발 반경', ROCKET.radius)],
  // heavy_extra_rocket: 수치 보정(rockets)이라 model.ts statChanges 가 적는다
  rocketeer_guided: (x) => [gain('쫓아가는 미사일', `${sec(trigger('rocketeer_guided').every)}마다`), gain('미사일 피해', hurt(x, A.guided.damage))],
  heavy_corrode: () => [times(`로켓에 맞은 적이 ${sec(FX.corrode.sec)} 동안 받는 피해`, FX.corrode.damageMul)],
  rocketeer_swarm: (x) => [gain('흩어지는 작은 로켓', `${A.swarm.shots}발`), gain('한 발의 피해', hurt(x, A.swarm.damage))],
  rocketeer_backblast: (x) => [gain('등 뒤의 적을 날리는 거리', A.backblast.push), gain('등 뒤의 적이 받는 피해', hurt(x, A.backblast.damage))],
  heavy_shockwave: () => [gain('로켓이 적을 밀어내는 거리', FX.shockwave.push)],
  rocketeer_tandem: () => [row('한 발이 터지는 횟수', '1번', '2번'), gain('두 번째 폭발의 피해', `×${num(A.tandem.mul)}`)],
  heavy_barrage: () => [gain('잇달아 쏘는 로켓', `${FX.barrage.rockets}발`)],
  rocketeer_top_attack: (x) => [...blast(x, '강습탄', A.topAttack)],
  heavy_firestorm: () => [row('로켓 주기', sec(ROCKET.interval), sec(ROCKET.interval * FX.firestorm.cooldownMul)), gain('폭발 자리의 불길', `초당 ${FX.firestorm.dps}, ${sec(FX.firestorm.sec)}`)],
  rocketeer_triple_guided: () => [row('한 번에 쏘는 유도탄', '1발', `${A.guided.count}발`)],
  // ─── 기관총병 ───
  heavy_pinning_fire: (x) => {
    const base = machineGun(x).hitSlow!;
    return [times('맞은 적의 이동', FX.pinning.slowMul, base.mul), row('맞은 적이 느려지는 시간', sec(base.sec), sec(FX.pinning.sec)), gain('맞은 원거리 적이 조준하지 못하는 시간', sec(FX.pinning.sec))];
  },
  heavy_suppress: () => [times('훑는 동안 연사', FX.suppress.fireRateMul), gain('훑는 폭', deg(FX.suppress.arc))],
  heavy_braced: (x) => {
    const w = machineGun(x);
    return [times('걸으면서 쏠 때 피해', w.brace!.damageMul), ...((w.moveRateMul ?? 1) === 1 ? [] : [times('걸으면서 쏠 때 연사', 1, w.moveRateMul)])];
  },
  heavy_spin_up: () => [upTo(`${sec(FX.spinUp.rampSec)} 이어 쏠 때 연사`, 1 + FX.spinUp.maxBonus)],
  heavy_ammo_belt: () => [row('멈춰 서는 장전', '탄창마다', '두 탄창에 한 번')],
  heavy_he_rounds: (x) => [gain('터지는 탄', `${A.heRounds.every}발마다`), ...blast(x, '작은 폭발', A.heRounds)],
  heavy_gun_shield: () => [gain('방탄판을 펴는 시간', `${sec(trigger('heavy_gun_shield').every)}마다 ${sec(trigger('heavy_gun_shield').lasts)}`)],
  heavy_lockdown: () => [gain(`${A.lockdown.hits}번 맞은 적이 멈추는 시간`, sec(A.lockdown.sec))],
  heavy_ring_fire: () => [gain('온 둘레로 쏟는 탄', `${Math.round(trigger('heavy_ring_fire').lasts / A.ringFire.gap)}발`)],
  heavy_ally_cover: () => [gain('맞은 동료를 지키는 시간', sec(trigger('heavy_ally_cover').lasts)), times('그동안 연사', 1 + A.allyCover.fireRateBonus)],
  heavy_twin_sweep: () => [row('탄막이 훑는 쪽', '앞', '앞과 뒤')],
  heavy_fortress: () => [row('방탄판', '1장', '3장'), times('그동안 분대의 피해', A.fortress.damageMul), times('그동안 분대의 퍼짐', A.fortress.spreadMul)],
  // ─── 저격병 ───
  sniper_marksman: () => [times('강화 사격 피해', FX.marksman.damageMul)],
  sniper_mark: () => [times('지정한 적이 분대에게 받는 피해', FX.mark.damageMul)],
  sniper_close_guard: () => [gain('붙은 적에게 응사하는 반경', FX.enemyCloseRadius)],
  sniper_stagger: () => [gain('맞은 적이 멈추는 시간', sec(FX.stagger.sec)), gain('함께 멈추는 둘레', FX.stagger.radius), gain('둘레의 적이 멈추는 시간', sec(FX.stagger.aroundSec))],
  sniper_finisher: () => [gain(`체력 ${Math.round(A.finisher.hpBelow * 100)}% 이하인 큰 적에게 더 쏘는 한 발`, `${sec(trigger('sniper_finisher').every)}마다`)],
  sniper_flare: () => [gain('밝히는 반경', A.flare.radius), times('빛 안의 적의 이동', A.flare.slowMul), times('빛 안의 적이 받는 피해', BALANCE.gear.scan.damageMul)],
  sniper_execute: () => [row('강화 사격이 지나간 적', `피해 ×${num(FX.marksman.damageMul)}`, '모두 처치')],
  sniper_twin_shot: () => [row('한 번에 나가는 탄', '1줄', '2줄')],
  sniper_breath: () => [gain('잇달아 쏘는 정밀 사격', `${A.breath.shots}발`)],
  sniper_watch_zone: () => [gain('지키는 반경', A.watchZone.radius), gain('더 쏘는 탄', `${sec(A.watchZone.gap)}마다`)],
  sniper_chain_shot: () => [gain('처치하면 이어 쏘는 발', `${FX.chain.max}발`)],
  sniper_all_guard: () => [row('엄호 경계가 한 번에 쏘는 적', '1', String(A.allGuard.targets))],
  // ─── 의무병 ───
  support_medic_kit: (x) => [gain('드론이 날아가는 반경', BALANCE.classKits.heal.radius), x.cells ? gain('한 번의 치료', '한 명 1칸') : gain('회복량', `HP ${BALANCE.classKits.heal.amount}`)],
  support_combat_stim: (x) => [
    times(`반경 ${FX.combatStim.radius} 안 대원 연사`, 1 + FX.combatStim.fireRateBonus),
    times(`반경 ${FX.combatStim.radius} 안 대원 장전 시간`, FX.combatStim.reloadMul),
    ...(x.cells ? [gain('보호막을 거는 대원', '1명')] : []),
  ],
  support_attack_drone: (x) => [gain('드론의 사격', `${sec(A.drone.fireGap)}마다 ${hurt(x, A.drone.damage)}`), gain('쫓아가는 거리', A.drone.range)],
  support_field_care: () => [row('드론이 한 번에 고치는 대원', '1명', `${CELLS.medic.fieldCarePatients}명`)],
  support_drone_dive: (x) => blast(x, '급강하', A.dive),
  support_long_smoke: (x) => [gain('연막 반경', FX.smoke.radius), x.cells ? gain('연막 안에서 탄 막기', everyNth(FX.smoke.reduction)) : times('연막 안에서 받는 원거리 피해', 1 - FX.smoke.reduction)],
  support_drone_emp: () => [gain('적이 멈추는 시간', sec(A.emp.sec)), gain('멈추는 반경', A.emp.radius)],
  support_combat_care: (x) => [
    times(`${sec(FX.combatCare.sec)} 동안 분대 이동`, 1 + FX.combatCare.speedBonus),
    times(`${sec(FX.combatCare.sec)} 동안 분대 연사`, 1 + FX.combatCare.fireRateBonus),
    ...(x.cells ? [row('방호 자극제가 보호막을 거는 대원', '1명', `${CELLS.ward.combatCareTargets}명`)] : []),
  ],
  support_twin_drone: () => [row('드론', '1대', '2대')],
  support_rally: (x) => [gain('일으킨 대원의 체력', x.cells ? `${CELLS.medic.rallyCells}칸` : `${Math.round(FX.rally.hpFrac * 100)}%`)],
  support_drone_overdrive: () => [row('드론의 사격', `${sec(A.drone.fireGap)}마다`, `${sec(A.overdrive.gap)}마다`)],
  support_lifeline: (x) => [times('분대 출혈 시간', FX.lifeline.bleedMul), x.cells ? gain('쓰러진 대원이 일어나는 치료', `${CELLS.medic.lifelineHeals}번`) : gain('쓰러진 대원의 회복', `HP ${FX.lifeline.downedHeal}`)],
  support_drone_wing: () => [row('드론', '1대', '2대'), row('급강하하는 드론', '1대', '모두')],
  // ─── 기술병 ───
  engineer_turret: (x) => [gain('포탑의 사격', `${sec(A.turret.fireGap)}마다 ${hurt(x, A.turret.damage)}`), gain('포탑 사거리', A.turret.range)],
  engineer_shoulder_gun: (x) => [gain('어깨 포탑의 사격', `${sec(A.shoulder.gap)}마다 ${hurt(x, A.shoulder.damage)}`)],
  engineer_claymore: (x) => [gain('폭약 피해', hurt(x, A.claymore.damage)), gain('한꺼번에 심어 두는 폭약', `${A.claymore.max}개`)],
  engineer_twin_turret: () => [row('한 번에 세우는 포탑', '1대', '2대')],
  engineer_self_destruct: (x) => blast(x, '자폭', A.selfDestruct),
  engineer_ammo_crate: () => [gain('바로 끝내는 장전', `${A.crate.uses}번`), gain('상자가 닿는 반경', A.crate.radius)],
  engineer_barricade: () => [gain('벽이 서 있는 시간', sec(trigger('engineer_barricade').lasts)), gain('벽의 길이', A.barricade.length)],
  engineer_turret_rocket: (x) => [gain('포탑의 로켓', `${sec(A.turretRocket.gap)}마다`), ...blast(x, '로켓', A.turretRocket)],
  engineer_shrapnel: (x) => [gain('튀는 파편', `${A.shrapnel.count}개`), gain('파편 피해', hurt(x, A.shrapnel.damage))],
  engineer_heavy_turret: (x) => [gain('포탄', `${sec(A.heavyTurret.gap)}마다`), ...blast(x, '포탄', A.heavyTurret)],
  engineer_line_charge: (x) => [gain('줄지어 터지는 폭약', `${A.lineCharge.count}개`), ...blast(x, '폭약', A.lineCharge)],
  engineer_walking_turret: () => [row('포탑이 있는 곳', '세운 자리', '분대 곁')],
  engineer_minefield: (x) => [gain('깔아 두는 지뢰', `${A.minefield.max}개까지`), ...blast(x, '지뢰', A.minefield)],
};

/** 능력이 바꾸는 행동의 수치. 수치 보정뿐인 능력이면 빈 배열 */
export function fxChanges(id: string, x: FxContext): StatChange[] {
  return ROWS[id]?.(x) ?? [];
}
