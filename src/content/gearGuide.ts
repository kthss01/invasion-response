// 소형 장비마다 "언제 쓰나" 한 줄 (19 문서 6절). 장비를 고르는 화면이 움직이는 그림과 함께 보이고, 처음 든 작전의 무전(ruleGuide.ts)도 이것을 쓴다.
// 수치는 적지 않는다: 수치는 items.ts·cellText.ts 의 설명이 맡는다. 문구는 [잠정].
import { ITEMS } from './items';

/** 어떻게 쓰는가: throw = 던지거나 놓는다, button = 누르면 바로, always = 들고만 있으면 된다 */
export type GearHow = 'throw' | 'button' | 'always';

export interface GearGuide {
  how: GearHow;
  /** 언제 쓰나. 한 문장 */
  when: string;
}

export const GEAR_GUIDE: Readonly<Record<string, GearGuide>> = {
  // 던지고 놓는 것
  grenade: { how: 'throw', when: '앞길이 무리로 막혔을 때 던져서 길을 연다' },
  alien_grenade: { how: 'throw', when: '수류탄으로 모자란 큰 무리가 길을 막았을 때 던진다' },
  flashbang: { how: 'throw', when: '무리가 코앞까지 덮쳤을 때 던져 멈춰 세우고 쏜다' },
  stealth_smoke: { how: 'throw', when: '사방이 막혀 빠져나가야 할 때 발밑에 던진다' },
  brood_inhibitor: { how: 'throw', when: '숙주나 번식 모체가 보일 때 그 위에 뿌린다' },
  deploy_plate: { how: 'throw', when: '쏘는 적이 여럿일 때 그쪽을 막아 세운다' },
  // 누르면 바로 듣는 것
  riot_shield: { how: 'button', when: '들고만 있어도 앞의 탄과 무리를 막는다. 둘러싸이면 눌러서 밀친다' },
  carapace_shield: { how: 'button', when: '들고만 있어도 더 넓게, 오래 막는다. 둘러싸이면 눌러서 밀친다' },
  medkit: { how: 'button', when: '대원이 쓰러졌거나 크게 다쳤을 때 누른다' },
  thrust_pack: { how: 'button', when: '포위됐을 때 가고 싶은 쪽으로 움직이며 누른다' },
  reflex_stim: { how: 'button', when: '먼 목표까지 달리거나 무리를 따돌릴 때 누른다' },
  combat_stim: { how: 'button', when: '든 대원이 곧 쓰러질 것 같을 때 누른다' },
  mimic_sensor: { how: 'button', when: '보스나 정예가 나왔을 때 표시해 두고 몰아 쏜다' },
  stun_device: { how: 'button', when: '사로잡을 적의 체력이 바닥일 때 다가가 누른다' },
  // 들고만 있으면 되는 것
  personal_shield: { how: 'always', when: '앞에 서서 자주 맞는 대원에게 준다' },
  vest: { how: 'always', when: '몸이 약한 대원이 한 번 더 버티게 한다' },
  toxin_liner: { how: 'always', when: '산성 침과 총을 쏘는 적이 많은 작전에 입힌다' },
  impact_plate: { how: 'always', when: '무리와 몸으로 부딪치는 대원에게 입힌다' },
  rebreather: { how: 'always', when: '치료해 줄 대원이 없는 긴 작전에 준다' },
  repair_drone: { how: 'always', when: '분대가 오래 버텨야 하는 작전에 하나 데려간다' },
  scope: { how: 'always', when: '멀리서 쏘는 대원에게 준다' },
  extended_mag: { how: 'always', when: '장전이 잦은 총을 든 대원에게 준다' },
  mind_shield: { how: 'always', when: '정신 공격을 하는 적이 나올 때 앞장선 대원에게 준다' },
  psi_guard: { how: 'always', when: '정신 공격을 하는 적이 나올 때 하나로 둘레의 대원까지 지킨다' },
};

export const GEAR_HOW_TEXT: Readonly<Record<GearHow, string>> = { throw: '던져서 쓴다', button: '눌러서 쓴다', always: '들고만 있으면 된다' };

/** 소형 장비 목록 (장면·안내·시험이 함께 쓴다) */
export const GEAR_IDS: readonly string[] = ITEMS.filter((d) => d.slot === 'item').map((d) => d.id);
