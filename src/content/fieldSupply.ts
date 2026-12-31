// 맵에서 줍는 물건 (docs/design/19-modern-squad-combat.md 5.2절, 결정 114). 이름과 수치는 모두 [잠정]이다.
// 규칙은 src/simulation/fieldSupply.ts 가 맡는다. 뱀서 전환이 켜진 런에만 나온다.

/** 줍는 물건: 회수 신호기, 응급 키트, 탄약 상자, 폭격 요청 무전기 */
export type SupplyKind = 'beacon' | 'medkit' | 'ammo' | 'radio';
export const SUPPLY_KINDS: readonly SupplyKind[] = ['beacon', 'medkit', 'ammo', 'radio'];

export const SUPPLIES: Record<SupplyKind | 'airdrop', { name: string; line: string }> = {
  beacon: { name: '회수 신호기', line: '맵에 흩어진 조각과 전리품이 모두 빨려 온다' },
  medkit: { name: '응급 키트', line: '분대의 체력을 채운다' },
  ammo: { name: '탄약 상자', line: '탄창을 채우고 8초 동안 장전하지 않는다' },
  radio: { name: '폭격 요청 무전기', line: '폭격이 화면을 쓸고 지나간다' },
  airdrop: { name: '보급 상자', line: '지원 화기나 강화가 오른다' },
};

export const SUPPLY = {
  /** 부술 수 있는 군용 물건: 첫 등장, 간격(초), 한 번에 있는 수, 분대에서의 거리, 이보다 멀어지면 치운다 */
  prop: { firstSec: 6, everySec: 30, max: 3, near: 340, far: 620, dropFar: 1300, radius: 18, touch: 30 },
  /** 물건: 닿는 거리, 끌려오는 거리와 속도 (회수 장비가 늘린다), 바닥에 두는 최대 수와 치우는 거리 */
  item: { touch: 34, magnet: 90, speed: 340, max: 8, dropFar: 2600 },
  /** 부서진 물건에서 나오는 무게. 응급 키트는 다친 만큼 hurtMedkit 이 더해진다 */
  weights: { beacon: 1, medkit: 0.5, ammo: 1.1, radio: 0.3 } as Record<SupplyKind, number>,
  hurtMedkit: 1.5,
  /** 정예가 보급 상자 대신 물건을 떨어뜨리는 최소 간격(초). 후반에는 정예가 매우 많다 */
  eliteItemSec: 45,
  /** 공중 투하: 첫 시각과 간격(초), 정예가 부를 때의 최소 간격, 떨어지는 시간(실내는 운반 드론), 자리의 거리, 여는 거리와 시간, 한 번에 있는 수 */
  airdrop: { firstSec: 55, everySec: 110, eliteGapSec: 60, fallSec: 2.8, indoorSec: 1.6, near: 260, far: 480, touch: 48, openSec: 0.65, max: 2 },
  /** 상자 하나가 올려 주는 단계 수의 무게 */
  gains: { 1: 0.76, 2: 0.2, 3: 0.04 } as Record<1 | 2 | 3, number>,
  /** 상자에서 뽑히는 무게: 진화를 완성하는 것, 가진 것, 새것 */
  gainWeight: { evolve: 6, owned: 3, fresh: 1 },
  /** 회수 신호기: 조각의 처음 속도, 가속, 최고 속도, 전리품까지 끌려오는 시간(초) */
  beacon: { speed: 260, accel: 1500, maxSpeed: 1900, lootSec: 3.5, lootSpeed: 1300 },
  medkit: { cells: 1, frac: 0.35 },
  ammo: { sec: 8 },
  /** 폭격: 화면 절반 폭과 높이, 쓸고 가는 시간, 단단한 적에게 주는 피해(지원 화기와 같은 배율), 보스는 최대 체력의 이 몫, 보이는 폭발의 간격(초)과 반경 */
  radio: { halfW: 720, halfH: 430, sec: 1, delay: 0.7, damage: 150, bossFrac: 0.03, blastEvery: 0.045, blastRadius: 95 },
} as const;
