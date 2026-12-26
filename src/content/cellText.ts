// 체력 칸 규칙(설계 17)에서 달라지는 이름과 설명. 모든 글은 [잠정]이다.
// 숫자는 글에 직접 쓰지 않고 규칙 데이터(BALANCE.hpCells·abilityFx, GENE_FX, 능력의 trigger)에서 읽는다. 수치를 바꾸면 글도 따라 바뀐다.
// 기지 화면은 withCellText(정의)로 감싸 쓴다. 캠페인에서 칸 규칙이 꺼져 있으면(campaignRules.ts) 받은 그대로 돌려준다.
import { BALANCE } from './balance';
import { CAMPAIGN_RULES } from './campaignRules';
import { CLASS_LINES, CLASS_LINE_NOTES, findAbility, type AbilityDef, type CombatClassId } from './classes';
import { GENE_FX } from './genes';

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const num = (v: number): string => String(Math.round(v * 100) / 100);

/** 캠페인이 체력 칸 규칙으로 도는가. 기지 화면이 칸과 수치 중 무엇을 보여 줄지 정한다 */
export function cellRules(): boolean {
  return CAMPAIGN_RULES.hpCells;
}

/** 피해 감소 비율 → 막는 빈도. 감소분이 쌓여 1이 되면 한 번을 막는다 (0.15 → "7번에 한 번쯤") */
export function everyNth(cut: number): string {
  return `${Math.max(1, Math.round(1 / cut))}번에 한 번쯤`;
}

/** 최대 칸의 비율로 일어날 때의 칸 (simulation/abilities.ts reviveSoldier 와 같은 반올림) */
export function reviveCells(max: number, frac: number): number {
  return Math.max(1, Math.min(max, Math.round(max * frac)));
}

/** 재생 골수: 이 칸까지 채운다 (비율보다 적은 동안 1칸씩) */
export function marrowCells(max: number): number {
  return Math.ceil(max * GENE_FX.marrowLegs.capFrac - 1e-9);
}

/** 재생 골수가 1칸을 채우는 시간(초) */
export function marrowSec(): number {
  return Math.round(BALANCE.hpCells.hpPerCell / GENE_FX.marrowLegs.hpPerSec);
}

/** 대원마다 최대 칸이 다를 때의 범위 글. 같으면 하나만 ("1~2칸") */
function range(of: (max: number) => number): string {
  const c = BALANCE.hpCells;
  const [a, b] = [of(c.base), of(c.max)];
  return a === b ? `${a}칸` : `${a}~${b}칸`;
}

/** 방어구·소형 장비가 실제로 주는 것. 칸을 바꾸지 않는 장비면 빈 배열 */
export function gearCellEffects(id: string): string[] {
  const g = BALANCE.hpCells.gear[id];
  if (!g) return [];
  const out: string[] = [];
  if (g.cells) out.push(`체력 +${g.cells}칸`);
  if (g.shield) out.push(`보호막 +${g.shield}`);
  return out;
}

function gearLine(id: string): string {
  const g = BALANCE.hpCells.gear[id];
  const out: string[] = [];
  if (g?.cells) out.push(`체력 ${g.cells}칸을 더한다 (방어구를 합쳐 최대 ${BALANCE.hpCells.max}칸)`);
  if (g?.shield) out.push(`보호막이 공격을 ${g.shield}번 통째로 막는다 (다시 차지 않는다)`);
  return out.join('. ');
}

interface Text {
  name?: string;
  description: string;
}

/** 능력의 쿨다운·지속·횟수 (classes.ts trigger) */
function trig(id: string): { every: number; sec: number; uses: number } {
  const t = findAbility(id)?.trigger;
  return { every: t?.kind === 'cooldown' ? t.cooldownSec : 0, sec: t && t.kind !== 'passive' ? (t.durationSec ?? 0) : 0, uses: t?.kind === 'perMission' ? t.uses : 0 };
}

/** ID(능력·장비·유전자·개량) → 칸 규칙의 글. 표에 없으면 원래 글 그대로다 */
const TEXT: Readonly<Record<string, () => Text>> = {
  // ─── 병과 능력 ───
  assault_quick_recover: () => {
    const f = BALANCE.abilityFx.quickRecover;
    const inv = Math.min(BALANCE.hpCells.mulMax, BALANCE.abilities.assault_quick_recover?.invulnMul ?? 1);
    return { description: `반경 ${f.closeRadius} 안에 적이 있는 동안 자신과 반경 ${f.allyRadius} 안 동료가 맞을 공격을 ${everyNth(f.closeCut)} 막는다. 맞은 뒤 무적 ${num(inv)}배, ${f.sec}초 동안 이동 +${pct(f.speedBonus)}` };
  },
  assault_grit: () => {
    const g = BALANCE.hpCells.grit;
    return { description: `반경 ${BALANCE.abilityFx.grit.radius} 안의 적을 ${g.kills}번 처치하면 체력 1칸 회복 (회복한 뒤 ${g.restSec}초 동안은 세지 않는다)` };
  },
  assault_hold_on: () => {
    const t = trig('assault_hold_on');
    return { description: `쓰러질 공격을 1칸으로 버티고, 맞은 뒤 무적이 ${t.sec}초 길어진다 (작전당 ${t.uses}회)` };
  },
  support_medic_kit: () => {
    const m = BALANCE.hpCells.medic;
    return { description: `반경 ${BALANCE.classKits.heal.radius} 안의 다친 대원 한 명을 1칸 회복, 쓰러진 대원 안정화 (${m.interval}초마다). 맞은 지 ${m.calmSec}초가 지나야 치료할 수 있고, 치료받은 대원은 ${m.restSec}초 뒤에 다시 받는다` };
  },
  support_field_care: () => ({ description: `의무 장비가 한 번에 ${BALANCE.hpCells.medic.fieldCarePatients}명을 치료한다` }),
  support_combat_stim: () => {
    const f = BALANCE.abilityFx.combatStim;
    const t = trig('support_combat_stim');
    return { name: '방호 자극제', description: `${t.every}초마다 반경 ${f.radius} 안 대원 ${t.sec}초 동안 연사 +${pct(f.fireRateBonus)}, 장전 시간 −${pct(1 - f.reloadMul)}. 보호막이 없는 대원 한 명에게 다음 한 번을 막는 보호막 1칸` };
  },
  support_long_smoke: () => {
    const t = trig('support_long_smoke');
    return { name: '치료 연막', description: `분대가 위급하거나 원거리 적 ${BALANCE.abilityFx.rangedThreatCount} 이상이면 ${t.sec}초 연막: 연막 안에서 맞는 탄을 ${everyNth(BALANCE.abilityFx.smoke.reduction)} 막고, 마지막 1칸인 대원을 1칸 회복 (작전당 ${t.uses}회)` };
  },
  support_target_share: () => {
    const f = BALANCE.abilityFx.targetShare;
    return { description: `의무병이 맞힌 적이 ${f.sec}초 동안 분대에게 받는 피해 +${pct(f.damageMul - 1)}. 의무병이 준 보호막이 깨질 때 적을 더 멀리 밀어낸다` };
  },
  support_quick_care: () => ({ description: `의무 장비 주기 ×${BALANCE.abilities.support_quick_care?.healIntervalMul ?? 1}` }),
  support_ammo_share: () => {
    const base = findAbility('support_ammo_share')?.description ?? '';
    return { description: `${base}. 깨진 보호막을 더 빨리 다시 걸 수 있다` };
  },
  support_rally: () => ({ description: `안정화된 쓰러진 대원을 ${BALANCE.hpCells.medic.rallyCells}칸으로 일으킨다 (작전당 ${trig('support_rally').uses}회)` }),
  support_morale: () => {
    const f = BALANCE.abilityFx.morale;
    return { description: `대원이 쓰러지거나 1칸만 남으면 ${f.sec}초 동안 분대 피해 +${pct(f.damageMul - 1)}와 보호막. 쓰러졌을 때는 보호막이 없는 대원 모두에게, 1칸일 때는 그 대원에게만 준다 (1칸일 때는 ${f.lastCellRest}초마다)` };
  },
  support_shelter: () => ({ name: '일제 처치', description: `분대 체력이 ${pct(BALANCE.hpCells.medic.massHealBelow)} 이하면 서 있는 대원 모두 1칸 회복 (작전당 ${trig('support_shelter').uses}회)` }),
  support_combat_care: () => {
    const f = BALANCE.abilityFx.combatCare;
    return { name: '이중 방호', description: `의무 장비로 치료한 대원에게 보호막도 건다. 방호 자극제는 한 번에 ${BALANCE.hpCells.ward.combatCareTargets}명에게 건다. 건 뒤 ${f.sec}초 동안 분대 이동 +${pct(f.speedBonus)}, 연사 +${pct(f.fireRateBonus)}` };
  },
  support_lifeline: () => ({ description: `분대 출혈 시간 +${pct(BALANCE.abilityFx.lifeline.bleedMul - 1)}. 의무 장비를 ${BALANCE.hpCells.medic.lifelineHeals}번 받은 쓰러진 대원은 1칸으로 일어난다` }),
  // ─── 기갑병 ───
  mech_guard: () => ({ description: `적이 조금 더 멀어도 기갑병을 먼저 노린다. 공격을 막거나 칸이 닳을 때마다 힘을 모아, ${BALANCE.mech.guard.charge}번이면 적이 몰린 쪽을 내리쳐 밀어내고 ${BALANCE.mech.guard.stunSec}초 멈춘다 (적어도 ${trig('mech_guard').every}초 간격)` }),
  mech_repair_mist: () => {
    const [m, t] = [BALANCE.mech.mist, trig('mech_repair_mist')];
    return { description: `주변에 1칸이라도 닳은 대원이 있으면 안개를 뿜어 바로 ${m.cells}칸(기갑병은 ${m.suitCells}칸) 채운다. 안개는 ${t.sec}초 남아 뒤늦게 닿은 대원도 채우고 쓰러진 기갑병을 일으킨다 (${t.every}초마다)` };
  },
  mech_trace_assault: () => ({ description: `돌격병의 흔적: 적과 닿을 때 ${everyNth(BALANCE.mech.trace.assaultMeleeCut)} 막는다` }),
  mech_trace_rocketeer: () => ({ description: `로켓병의 흔적: 맞는 원거리 공격을 ${everyNth(BALANCE.mech.trace.rocketeerRangedCut)} 막는다` }),
  mech_trace_heavy: () => ({ description: `기관총병의 흔적: 기갑병 뒤쪽 대원이 맞을 공격을 ${everyNth(BALANCE.mech.trace.heavyBackCut)} 막는다` }),
  mech_trace_support: () => ({ description: `의무병의 흔적: 기갑병 주변 대원이 맞을 공격을 ${everyNth(BALANCE.mech.trace.supportCut)} 막는다` }),
  // ─── 유전자 강화 ───
  second_heart: () => {
    const F = GENE_FX.secondHeart;
    return { description: `쓰러지면 스스로 지혈하고 ${F.delaySec}초 뒤 ${range((m) => reviveCells(m, F.hpFrac))}으로 일어난다 (작전당 ${F.uses}회). 분대가 모두 쓰러지면 소용없다` };
  },
  sensing_skin: () => ({ description: `움직이는 동안 맞는 원거리 공격을 ${everyNth(1 - GENE_FX.sensingSkin.rangedMul)} 막는다` }),
  marrow_legs: () => ({ description: `${GENE_FX.marrowLegs.calmSec}초 동안 맞지 않으면 약 ${marrowSec()}초마다 1칸 회복 (${range(marrowCells)}까지). 부상 기간 ×${GENE_FX.marrowLegs.woundMul} (최소 1작전)` }),
  // ─── 장비 ───
  armor_reinforced: () => ({ description: `방호판을 덧댄 전투복. ${gearLine('armor_reinforced')}` }),
  armor_alloy: () => ({ description: `외계 합금으로 만든 중장갑. ${gearLine('armor_alloy')}` }),
  armor_top: () => ({ description: `결정막을 건 합금 장갑. ${gearLine('armor_top')}` }),
  vest: () => ({ description: gearLine('vest') }),
  carapace_plate: () => ({ description: gearLine('carapace_plate') }),
  medkit: () => ({ description: `쓰러진 대원을 즉시 안정화하거나, 다친 대원을 ${BALANCE.hpCells.medkitCells}칸 회복` }),
  stealth_smoke: () => ({ description: `${BALANCE.items.smokeDuration}초 연막. 무리가 분대를 놓치고 연막 둘레를 느리게 헤매며, 연막 안의 대원이 맞는 원거리 공격을 ${everyNth(BALANCE.items.smokeReduction)} 막는다` }),
  toxin_liner: () => ({ description: `칸이 닳을 근접 공격을 ${BALANCE.gear.brace.toxin_liner.every}번에 한 번 막는다 (독 저항은 준비 중)` }),
  impact_plate: () => ({ description: `칸이 닳을 근접 공격과 돌진을 ${BALANCE.gear.brace.impact_plate.every}번에 한 번 막고, 막을 때 둘레의 적을 멀리 밀어낸다 (돌격병)` }),
  rebreather: () => {
    const [b, r] = [BALANCE.hpCells.breather, BALANCE.gear.rebreather];
    return { description: `${num(b.calmSec * r.calmMul)}초 동안 맞지 않으면 1칸을 되찾는다 (원래 ${b.calmSec}초). ${b.upTo + r.extraCells}칸까지 찬다. 포박 면역은 준비 중` };
  },
  repair_drone: () => ({ description: `드론이 따라다니며 ${BALANCE.gear.drone.interval}초마다 가장 많이 다친 주변 대원을 1칸 회복. 치료받은 대원은 ${BALANCE.hpCells.medic.restSec}초 뒤에 다시 받는다 (의무병)` }),
  mind_shield: () => ({ description: `정신 교란 시간 −${pct(1 - BALANCE.gear.mind.timeMul)}, 정신 파동에 ${BALANCE.hpCells.heavyCost}칸 대신 1칸만 닳는다` }),
  // ─── 개량 공방 ───
  'foundry:medkit-plus': () => ({ description: `구급 키트가 쓰러진 대원을 안정화하고 ${range((m) => reviveCells(m, BALANCE.foundrySim.medkitReviveFrac))}으로 일으킨다.` }),
  'foundry:acid-coating': () => ({ description: `맞는 원거리 공격을 ${everyNth(BALANCE.foundrySim.rangedDamageReduction)} 막는다.` }),
};

/** 칸 규칙에서 읽는 글. 달라지지 않는 것이면 null */
export function cellAbilityText(id: string): Text | null {
  return TEXT[id]?.() ?? null;
}

/** 이름·설명이 있는 정의(능력·장비·유전자·개량)를 지금 규칙에 맞춘다. 칸 규칙이 꺼졌으면 받은 것을 그대로 돌려준다 */
export function withCellText<T extends { id: string; name: string; description: string }>(def: T, on = cellRules()): T {
  const t = on ? cellAbilityText(def.id) : null;
  return t ? { ...def, ...t } : def;
}

/** 능력 ID → 지금 규칙의 이름. 모르는 ID 는 그대로 */
export function abilityName(id: string): string {
  const a = findAbility(id);
  return a ? withCellText(a).name : id;
}

/** 칸 규칙의 의무병 두 갈래 이름과 설명 */
const SUPPORT_LINES: readonly [string, string] = ['회복', '보호·강화'];
const SUPPORT_NOTES: readonly [string, string] = ['닳은 칸을 채우고 쓰러진 대원을 일으킨다', '맞기 전에 보호막을 걸고 화력을 끌어올린다'];

export function classLines(id: CombatClassId, on = cellRules()): { names: readonly [string, string]; notes: readonly [string, string] } {
  return on && id === 'support' ? { names: SUPPORT_LINES, notes: SUPPORT_NOTES } : { names: CLASS_LINES[id], notes: CLASS_LINE_NOTES[id] };
}

/** 칸 규칙에서 발동 방식이 달라지는 능력 (스킬 트리의 "발동" 줄). 달라지지 않으면 받은 것 그대로 */
export function cellTrigger(a: AbilityDef): AbilityDef['trigger'] {
  const t = a.trigger;
  if (a.id === 'support_medic_kit' && t.kind === 'cooldown') return { ...t, cooldownSec: BALANCE.hpCells.medic.interval };
  // 일제 처치는 한 번에 끝난다 (보호 장막의 지속 시간이 없다)
  if (a.id === 'support_shelter' && t.kind === 'perMission') return { kind: t.kind, uses: t.uses, condition: t.condition };
  return t;
}
