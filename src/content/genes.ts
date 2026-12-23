// 유전자 강화 데이터 (강화 병사 docs/design/09-enhanced-soldiers.md 5절). 이름·수치·비용은 모두 [잠정]이고 원작 명칭을 쓰지 않는다.
// 부위마다 둘 중 하나만 고른다. 효과는 병과 능력(07)과 겹치지 않게 다듬었다:
// - 심장 "예비 심장"은 버티기(돌격 6계급: HP 1로 버티고 무적)와 달리 일단 쓰러지고, 스스로 지혈한 뒤 잠시 뒤에 일어난다.
// - 다리 "재생 골수"는 야전 처치(의무병 회복량)와 달리 혼자, 맞지 않는 동안만, 절반까지만 차오른다.
// 효과 계산은 src/simulation/genes.ts, 기지 규칙은 src/meta/enhance.ts 가 맡는다.
import type { GeneSlot, ResearchId, ResourceBag, SoldierEnhance } from '../squad/contract';

export const GENE_SLOTS: readonly GeneSlot[] = ['brain', 'eyes', 'heart', 'skin', 'legs'];

export const GENE_SLOT_NAMES: Readonly<Record<GeneSlot, string>> = { brain: '뇌', eyes: '눈', heart: '심장', skin: '피부', legs: '다리' };

/** 효과 수치 [잠정] */
export const GENE_FX = {
  /** 신경 방벽: 의지 가산, 정신 교란 시간 배율 */
  mindWall: { will: 20, mindMul: 0.35 },
  /** 신경 반격: 교란을 건 적이 잃는 최대 HP 비율과 멈추는 시간, 자신의 교란 시간 배율, 조준 가산 */
  mindRecoil: { hpFrac: 0.5, stunSec: 3, mindMul: 0.6, aim: 4 },
  /** 추적 시야: 빗맞힌 다음 사격의 퍼짐 배율 */
  trackingEye: { spreadMul: 0.25 },
  /** 원시 망막: 사거리의 minRangeFrac 보다 먼 적을 every 번째 맞힐 때마다 피해 배율 */
  farEye: { minRangeFrac: 0.6, every: 4, damageMul: 2 },
  /** 예비 심장: 쓰러진 뒤 일어나기까지의 시간, 일어날 때 HP 비율, 작전당 횟수 */
  secondHeart: { delaySec: 8, hpFrac: 0.3, uses: 1 },
  /** 투쟁 분비샘: 이 수만큼 처치할 때마다 반경 안 대원(자신 포함)의 피해 배율과 시간 */
  battleRush: { kills: 15, radius: 180, sec: 5, damageMul: 1.15 },
  /** 감지 피부: 움직이는 동안 원거리 피해 배율 */
  sensingSkin: { rangedMul: 0.7 },
  /** 보호색 피부: stillSec 동안 멈춰 있으면 적이 표적을 고를 때 거리를 이만큼 멀게 본다 */
  camoSkin: { stillSec: 1, distanceMul: 1.8 },
  /** 도약 근육: 기동력 배율. 동료를 업어도 느려지지 않는다 */
  springLegs: { mobilityMul: 1.08 },
  /** 재생 골수: 이 시간 동안 맞지 않으면 초당 회복, 회복 상한 HP 비율, 부상 기간 배율 */
  marrowLegs: { calmSec: 5, hpPerSec: 1.5, capFrac: 0.6, woundMul: 0.5 },
} as const;

export interface GeneDef {
  id: string;
  slot: GeneSlot;
  name: string;
  /** 한 줄 요약 (그림 카드에 쓰는 짧은 말) */
  short: string;
  description: string;
  /** 먼저 끝내야 하는 해부 */
  autopsy: ResearchId;
  /** 재료 (sample = 자금) */
  cost: ResourceBag;
  days: number;
}

const F = GENE_FX;
const pct = (v: number): string => `${Math.round(v * 100)}%`;

export const GENES: readonly GeneDef[] = [
  {
    id: 'mind_wall', slot: 'brain', name: '신경 방벽', short: '정신 교란에 버틴다', autopsy: 'autopsy:linker', cost: { gel: 10, sample: 25 }, days: 3,
    description: `의지 +${F.mindWall.will}, 정신 교란에 걸리는 시간 −${pct(1 - F.mindWall.mindMul)}`,
  },
  {
    id: 'mind_recoil', slot: 'brain', name: '신경 반격', short: '교란을 건 적에게 되돌린다', autopsy: 'autopsy:controller', cost: { gel: 15, sample: 35 }, days: 3,
    description: `정신 교란을 당하면 건 적이 최대 HP의 ${pct(F.mindRecoil.hpFrac)}를 잃고 ${F.mindRecoil.stunSec}초 멈춘다. 자신의 교란 시간 −${pct(1 - F.mindRecoil.mindMul)}, 조준 +${F.mindRecoil.aim}`,
  },
  {
    id: 'tracking_eye', slot: 'eyes', name: '추적 시야', short: '빗맞히면 다음 탄이 정확하다', autopsy: 'autopsy:glider', cost: { gel: 10, sample: 25 }, days: 2,
    description: `쏜 탄이 빗나가면 다음 사격의 퍼짐 −${pct(1 - F.trackingEye.spreadMul)}`,
  },
  {
    id: 'far_eye', slot: 'eyes', name: '원시 망막', short: '먼 적에게 치명타', autopsy: 'autopsy:trooper', cost: { gel: 15, sample: 35 }, days: 2,
    description: `사거리의 ${pct(F.farEye.minRangeFrac)}보다 먼 적을 ${F.farEye.every}번째 맞힐 때마다 피해 ×${F.farEye.damageMul}`,
  },
  {
    id: 'second_heart', slot: 'heart', name: '예비 심장', short: '쓰러져도 스스로 일어난다', autopsy: 'autopsy:brute', cost: { gel: 20, sample: 40 }, days: 4,
    description: `쓰러지면 스스로 지혈하고 ${F.secondHeart.delaySec}초 뒤 HP ${pct(F.secondHeart.hpFrac)}로 일어난다 (작전당 ${F.secondHeart.uses}회). 분대가 모두 쓰러지면 소용없다`,
  },
  {
    id: 'battle_rush', slot: 'heart', name: '투쟁 분비샘', short: '처치로 주변 대원을 북돋운다', autopsy: 'autopsy:invasion_leader', cost: { gel: 15, sample: 35 }, days: 4,
    description: `${F.battleRush.kills}명을 처치할 때마다 반경 ${F.battleRush.radius} 안 대원의 피해 +${pct(F.battleRush.damageMul - 1)} (${F.battleRush.sec}초)`,
  },
  {
    id: 'sensing_skin', slot: 'skin', name: '감지 피부', short: '움직이면 탄을 흘린다', autopsy: 'autopsy:spitter', cost: { gel: 10, sample: 25 }, days: 2,
    description: `움직이는 동안 받는 원거리 피해 −${pct(1 - F.sensingSkin.rangedMul)}`,
  },
  {
    id: 'camo_skin', slot: 'skin', name: '보호색 피부', short: '멈추면 적이 덜 노린다', autopsy: 'autopsy:chaser', cost: { gel: 10, sample: 25 }, days: 2,
    description: `${F.camoSkin.stillSec}초 동안 멈춰 있으면 적이 다른 대원을 먼저 노린다`,
  },
  {
    id: 'spring_legs', slot: 'legs', name: '도약 근육', short: '빠르고, 업어도 느려지지 않는다', autopsy: 'autopsy:runner', cost: { gel: 10, sample: 25 }, days: 3,
    description: `기동력 +${pct(F.springLegs.mobilityMul - 1)}, 쓰러진 동료를 업어도 분대가 느려지지 않는다`,
  },
  {
    id: 'marrow_legs', slot: 'legs', name: '재생 골수', short: '천천히 낫고 빨리 복귀한다', autopsy: 'autopsy:infector', cost: { gel: 15, sample: 30 }, days: 3,
    description: `${F.marrowLegs.calmSec}초 동안 맞지 않으면 HP ${pct(F.marrowLegs.capFrac)}까지 초당 ${F.marrowLegs.hpPerSec} 회복. 부상 기간 절반(최소 1작전)`,
  },
];

const BY_ID = new Map(GENES.map((g) => [g.id, g]));

export function findGene(id: string): GeneDef | undefined {
  return BY_ID.get(id);
}

export function genesOf(slot: GeneSlot): GeneDef[] {
  return GENES.filter((g) => g.slot === slot);
}

/** 이 유전자를 가졌는가 */
export function hasGene(e: SoldierEnhance | undefined, id: string): boolean {
  if (!e?.genes) return false;
  const def = BY_ID.get(id);
  return def !== undefined && e.genes[def.slot] === id;
}
