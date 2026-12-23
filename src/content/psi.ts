// 감응(사이오닉) 데이터: 능력, 수치, 적 의지, 쓴 이유 글. 설계: docs/design/09-enhanced-soldiers.md 6절. 모든 이름과 수치는 [잠정]이다.
// 규칙은 src/simulation/psi.ts 가 맡는다. 감응 능력은 병과 능력(classes.ts ABILITIES)과 따로 둔다: 병과·계급에 묶이지 않고, 대원은 병과 능력을 그대로 갖는다.

export type PsiAbilityId = 'psi_rupture' | 'psi_courage' | 'psi_dread' | 'psi_ward' | 'psi_dominate';
export type PsiAbilityLevel = 1 | 2 | 3;

export interface PsiAbilityDef {
  id: PsiAbilityId;
  /** 이 능력을 얻는 감응 단계. 2·3단계는 둘 중 하나를 고른다 */
  level: PsiAbilityLevel;
  name: string;
  description: string;
  icon: string;
  trigger: { kind: 'cooldown'; cooldownSec: number; durationSec?: number };
}

export const PSI_ABILITIES: readonly PsiAbilityDef[] = [
  {
    id: 'psi_rupture', level: 1, name: '정신 파열', icon: 'psi-rupture', trigger: { kind: 'cooldown', cooldownSec: 12 },
    description: '강한 적 하나에 피해를 주고 2.5초 멈춘다. 준비 중이던 공격도 끊는다 (의지로 버티면 피해만 조금 받는다)',
  },
  {
    id: 'psi_courage', level: 2, name: '용기의 파동', icon: 'psi-courage', trigger: { kind: 'cooldown', cooldownSec: 20, durationSec: 5 },
    description: '분대의 정신 교란을 풀고 5초 동안 막는다. 그동안 대원에게 닿은 적은 밀려나 잠깐 멈춘다',
  },
  {
    id: 'psi_dread', level: 2, name: '공포의 파동', icon: 'psi-dread', trigger: { kind: 'cooldown', cooldownSec: 18 },
    description: '주변의 무리가 2.5초 동안 도망친다. 도망치는 적은 공격하지 못한다',
  },
  {
    id: 'psi_ward', level: 3, name: '방어 구역', icon: 'psi-ward', trigger: { kind: 'cooldown', cooldownSec: 26, durationSec: 7 },
    description: '분대 자리에 7초 동안 돔을 세운다. 밖에서 오는 탄과 돌진을 막지만, 걸어오는 적과 포격은 막지 못한다',
  },
  {
    id: 'psi_dominate', level: 3, name: '지배', icon: 'psi-dominate', trigger: { kind: 'cooldown', cooldownSec: 35, durationSec: 8 },
    description: '정예나 특수 개체 하나를 8초 동안 아군으로 만든다. 감응병이 쓰러지면 바로 풀린다',
  },
];

export function findPsiAbility(id: string): PsiAbilityDef | undefined {
  return PSI_ABILITIES.find((a) => a.id === id);
}

/** 그 단계의 능력 (1단계 1개, 2·3단계 2개) */
export function psiOptions(level: PsiAbilityLevel): PsiAbilityDef[] {
  return PSI_ABILITIES.filter((a) => a.level === level);
}

/** 단계와 고른 능력 → 실제로 쓰는 능력. 고르지 않은 단계는 비워 두고, 단계보다 높은 능력과 모르는 ID 는 버린다 */
export function psiAbilitiesOf(p: { level: number; picks: readonly string[] }): PsiAbilityId[] {
  const out: PsiAbilityId[] = [];
  for (const level of [1, 2, 3] as const) {
    if (level > p.level) break;
    const opts = psiOptions(level);
    const a = opts.length === 1 ? opts[0] : opts.find((o) => p.picks.includes(o.id));
    if (a) out.push(a.id);
  }
  return out;
}

/** 능력을 쓴 이유 (psiCast.reason). 자동으로 쓰이므로 플레이어가 왜 썼는지 알 수 있게 화면에 띄운다 */
export type PsiReason = 'interrupt' | 'strong' | 'boss' | 'mind' | 'surrounded' | 'swarm' | 'shots' | 'dash' | 'elite';

export const PSI_REASON_TEXT: Readonly<Record<PsiReason, string>> = {
  interrupt: '공격 끊기',
  strong: '강한 적',
  boss: '지휘체',
  mind: '정신 교란',
  surrounded: '적 접촉',
  swarm: '무리 접근',
  shots: '집중 사격',
  dash: '돌진 예고',
  elite: '정예 발견',
};

/** 말풍선 글: "공포의 파동 · 무리 접근" */
export function psiCastText(abilityId: string, reason: PsiReason): string {
  return `${findPsiAbility(abilityId)?.name ?? abilityId} · ${PSI_REASON_TEXT[reason]}`;
}

/**
 * 적의 의지. 대원이 정신 교란에 버티는 것과 같은 규칙(03 2.6)으로 감응에 버틴다: 대원 의지가 '세기'가 된다.
 * 키는 03 안정 ID. 정예 변형은 elite 만큼 더한다. mindless 는 정신이 없는 기계·구조물이라 감응이 듣지 않는다
 */
export const PSI_ENEMY_WILL = {
  base: 15,
  elite: 15,
  byId: { chaser: 15, runner: 15, brute: 30, spitter: 25, glider: 25, linker: 40, infector: 30, trooper: 45, breaker: 45, warden: 60, controller: 70 } as Record<string, number>,
  /** 지휘 개체 (Enemy.commander) */
  commander: 65,
  mindless: ['repair_drone', 'outpost_spire', 'walker'] as readonly string[],
};

/** 시뮬레이션 수치 (balance.psi) */
export const PSI_BALANCE = {
  /** 감응병의 약한 방어 (09 2절): 최대 체력 배율 */
  hpMul: 0.9,
  /** 한 능력을 쓴 뒤 다음 능력까지 쉬는 시간(초). 여러 효과가 한꺼번에 터져 읽기 어려운 것을 막는다 */
  gapSec: 1.5,
  rupture: { range: 340, damage: 60, maxHpFrac: 0.12, bossHpFrac: 0.015, resistMul: 0.5, stunSec: 2.5 },
  courage: { nearRadius: 45, nearCount: 4, push: 40, stunSec: 0.5, everySec: 0.9, reach: 6 },
  dread: { checkRadius: 150, count: 7, radius: 190, sec: 2.5, speedMul: 1.15 },
  ward: { radius: 150, strength: 14, dashCost: 5, dashStunSec: 1, shots: 4, shotRange: 320, aimers: 3, aimRange: 440, dashRange: 420 },
  dominate: { range: 320, crowd: 4, crowdRadius: 280, resistCooldownMul: 0.5, speedMul: 1.15, seek: 420, meleeReach: 14, meleeMul: 4, shotRange: 260, shotMul: 4, everySec: 0.6, endStunSec: 1.5, hold: 90 },
};
