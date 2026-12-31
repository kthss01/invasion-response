// 분대 특기와 분대 스킬 "본부 지원" (docs/design/19-modern-squad-combat.md 4절, 결정 108). 이름과 수치는 모두 [잠정]이다.
// 규칙은 src/simulation/squadSkill.ts, 분대에 정하는 일은 src/meta/squads.ts 가 맡는다.
import type { TacticId } from './survivorShift';

export type SquadSpecialtyId = 'battery' | 'breach' | 'storm' | 'sapper' | 'frost' | 'drill';

/** 고유 스킬 단계 (누적 레벨 1·4·7에서 오른다) */
export type SquadSkillRank = 1 | 2 | 3;

export interface SquadSpecialtyDef {
  id: SquadSpecialtyId;
  name: string;
  /** 이 특기의 분대가 싸우는 모습 한 줄 */
  line: string;
  skill: {
    name: string;
    /** 언제 저절로 나가는가 (화면 글). 준비되면 그 전에 먼저 부를 수 있다 */
    when: string;
    /** 본부에서 오는 무전 한마디 (야외 / 실내) */
    radio: readonly [string, string];
    /** 실내 맵에서의 모습 한 줄 */
    indoor: string;
    /** 단계별 한 줄 (0번 = 1단계) */
    ranks: readonly [string, string, string];
    /** 다시 나갈 때까지의 시간. 누적 레벨 10이면 짧아진다 (squadLevels.ts) */
    cooldownSec: number;
  };
  /** 누적 레벨 2부터 들고 시작하는 전술 */
  tactic: TacticId;
  /** 누적 레벨 3부터 첫 고르기에 반드시 나오는 전술. 시작 지원 화기를 진화시키는 강화다 (19 문서 5.1절) */
  partner: TacticId;
}

export const SQUAD_SPECIALTIES: readonly SquadSpecialtyDef[] = [
  {
    id: 'battery', name: '포병 연락', line: '포병을 불러 몰려오는 무리를 두들긴다',
    skill: {
      name: '포병 사격', when: '적이 많이 몰리면', cooldownSec: 28,
      radio: ['포대, 사격 개시. 포탄 날아간다', '관통탄 장전. 천장 떨어진다, 조심해라'],
      indoor: '관통탄이 천장을 뚫고 떨어진다',
      ranks: ['적이 가장 몰린 곳에 포탄 12발이 잇달아 떨어진다', '포탄이 18발로 늘어 두 곳을 함께 두들긴다', '포탄 26발이 세 곳을 오래 두들긴다'],
    },
    tactic: 'barrage', partner: 'chainBlast',
  },
  {
    id: 'breach', name: '항공 엄호', line: '둘러싸이면 헬기가 와서 둘레를 쓸어 낸다',
    skill: {
      name: '무장 헬기 엄호', when: '적에게 둘러싸이면', cooldownSec: 36,
      radio: ['머리 위에 도착했다. 둘레를 쓸어 주겠다', '헬기는 못 들어간다. 기총 드론을 보낸다'],
      indoor: '헬기 대신 기총 드론이 들어와 분대 둘레를 돈다',
      ranks: ['무장 헬기가 7초 동안 분대 둘레를 돌며 기총을 쏜다', '기총이 두 줄로 늘고 9초 동안 머문다', '11초 동안 머물며 로켓 여섯 발씩을 함께 쏜다'],
    },
    tactic: 'shockwave', partner: 'fieldAid',
  },
  {
    id: 'storm', name: '항공 통제', line: '공격기를 불러 몰려오는 줄을 통째로 끊는다',
    skill: {
      name: '공중 폭격', when: '적이 많이 몰리면', cooldownSec: 34,
      radio: ['편대 진입한다. 모두 머리 숙여라', '폭격 드론 진입. 통로를 비워라'],
      indoor: '폭격 드론이 문을 뚫고 들어와 통로를 따라 폭탄을 떨어뜨린다',
      ranks: ['공격기 한 대가 지나가며 긴 띠로 폭탄을 떨어뜨리고, 그 자리가 3초 동안 불탄다', '두 대가 나란히 지나가며 띠가 두 줄이 되고 4초 동안 불탄다', '세 대가 나란히 지나가며 띠가 세 줄이 되고 5초 동안 불탄다'],
    },
    tactic: 'arcBolt', partner: 'fireRate',
  },
  {
    id: 'sapper', name: '진지 구축', line: '버틸 자리를 만들어 다가오는 적을 막아 낸다',
    skill: {
      name: '방어 진지', when: '적이 다가오면', cooldownSec: 36,
      radio: ['공병대가 진지를 깐다. 그 자리에서 버텨라', '진지 자재 내려간다. 그 자리에서 버텨라'],
      indoor: '모습이 같다. 벽에 막힌 자리는 건너뛴다',
      ranks: ['모래주머니와 지뢰 8개, 기관총 거치대 1대가 14초 동안 놓인다', '지뢰가 12개, 거치대가 2대로 는다', '지뢰가 18개, 거치대가 3대로 는다'],
    },
    tactic: 'mineTrail', partner: 'chainBlast',
  },
  {
    id: 'frost', name: '보급 연락', line: '탄과 약이 떨어지는 순간 보급이 내려온다',
    skill: {
      name: '보급 투하', when: '탄이 바닥나거나 대원이 다치면', cooldownSec: 36,
      radio: ['보급 상자 투하. 아끼지 말고 쏴라', '수송 드론이 들어간다. 아끼지 말고 쏴라'],
      indoor: '낙하산 대신 수송 드론이 상자를 놓고 간다',
      ranks: ['상자가 떨어져 전원 탄창을 채운다. 6초 동안 장전 없이 더 빨리 쏘고, 가장 다친 대원이 낫는다', '상자 둘. 8초로 늘고 다친 대원 둘이 낫는다', '상자 셋. 10초로 늘고 전원이 나으며 탄이 한 명을 더 뚫는다'],
    },
    tactic: 'cryoField', partner: 'gearCycle',
  },
  {
    id: 'drill', name: '드론 관제', line: '드론을 떼로 불러 강한 적부터 터뜨린다',
    skill: {
      name: '드론 떼', when: '강한 적이 나타나거나 적이 많이 몰리면', cooldownSec: 28,
      radio: ['드론 떼 출발. 표적은 알아서 고른다', '드론 떼가 문을 뚫는다. 비켜서라'],
      indoor: '드론이 문 쪽에서 날아든다',
      ranks: ['자폭 드론 12대가 저마다 표적을 골라 파고든다', '드론이 18대로 는다', '드론이 24대로 늘고 더 크게 터진다'],
    },
    tactic: 'jointFire', partner: 'rapidReload',
  },
];

export const SQUAD_SPECIALTY_IDS: readonly SquadSpecialtyId[] = SQUAD_SPECIALTIES.map((s) => s.id);

export function findSquadSpecialty(id: unknown): SquadSpecialtyDef | undefined {
  return SQUAD_SPECIALTIES.find((s) => s.id === id);
}

/** 본부 지원 수치. 배열은 단계 1~3이다. 피해에는 전술과 같은 배율(평균 무기 단계 × 분대 레벨 상승)을 곱한다 */
export const SQUAD_SKILL = {
  /** 저절로 나갈 조건을 다시 보는 간격(초) */
  checkSec: 0.25,
  /** 준비된 뒤 이만큼은 저절로 나가지 않는다(초): 플레이어가 먼저 부를 틈 */
  holdSec: 2.5,
  /** 첫 지원이 준비되기까지(초) */
  firstSec: 16,
  /** 부를 적이 있는가를 보는 거리 */
  callRange: 460,
  /** 화면에서 HUD 를 뺀 넓이의 절반(1280×720 기준). 폭격과 포격은 이 안에서 적이 몰린 곳을 먼저 겨눈다 */
  view: { x: 480, y: 230 },
  /**
   * 공중 폭격: warn 초 예고한 뒤 length 길이의 띠를 pass 초에 지나간다. 떨어진 자리는 burnSec 초 불탄다. 띠는 적이 몰린 곳을 지나고 분대에서 바라보는 방향과 직각이라 분대를 덮지 않는다.
   * 공격기마다 bombs 발. 줄 사이는 laneGap (분대에서 먼 쪽으로 는다). 실내에서는 분대에서 적 쪽으로 통로를 따라 떨어진다
   */
  storm: { count: 14, range: 420, warn: 1.1, pass: 0.7, length: 860, bombs: 10, lanes: [1, 2, 3], laneGap: 124, near: 150, indoorGap: 120, radius: 100, damage: 75, push: 60, burnSec: [3, 4, 5], burnTick: 0.25, burnDps: 26, burnRadius: 0.8 },
  /** 포병 사격: warn 초 뒤 첫 포탄, 그다음은 stagger 초마다. 포탄마다 그때 가장 몰린 spots 곳 가운데 하나를 scatter 만큼 빗겨 고른다. 걸어오는 만큼(lead) 분대 쪽으로 당겨 겨눈다 */
  battery: { count: 14, range: 400, warn: 0.9, stagger: 0.24, lead: 60, shells: [12, 18, 26], spots: [1, 2, 3], scatter: 70, radius: 100, damage: 75, push: 46 },
  /** 드론 떼: rally 초 동안 분대 둘레(ring)로 모인 뒤 gap 초마다 하나씩 speed 로 파고든다. 보스급에는 chiefMax 대, 정예에는 eliteMax 대까지 몰린다 */
  drill: { count: 14, range: 400, drones: [12, 18, 24], from: 460, fromIndoor: 200, rally: 0.9, ring: 74, gap: 0.14, speed: 430, lifeSec: 6, chiefMax: 6, eliteMax: 3, radius: [84, 84, 100], damage: 95, push: 30 },
  /** 무장 헬기 엄호: arrive 초에 걸쳐 와서 orbit 거리로 돌며 gap 초마다 streams 발. 로켓(3단계)은 rocketGap 초마다 rockets 발 */
  breach: { count: 8, range: 190, sec: [7, 9, 11], arrive: 1, leave: 1.2, orbit: 170, orbitIndoor: 66, spin: 1, reach: 320, gap: 0.12, streams: [1, 2, 2], radius: 36, damage: 8, rockets: [0, 0, 6], rocketGap: 2.4, rocketRadius: 66, rocketDamage: 26, rocketFly: 0.45, push: 14 },
  /**
   * 보급 투하: fall 초에 걸쳐 내려오고 닿는 순간 반경 shock 의 적을 밀어낸다. 장전 없이 쏘는 sec 초 동안 발사 간격이 cooldownMul 배가 된다.
   * 저절로 나가는 때: 분대의 탄이 ammoBelow 아래이거나 대원이 다쳤을 때
   */
  frost: { ammoBelow: 0.4, fall: 1.3, crates: [1, 2, 3], ring: 62, shock: 110, damage: 40, push: 110, sec: [6, 8, 10], cooldownMul: 0.7, heals: [1, 2, 99], pierce: [0, 0, 1] },
  /** 방어 진지: 지뢰는 ring 에, 모래주머니는 bagRing 에 놓인다. 모래주머니는 적탄을 막고 넘어오는 적을 늦춘다. 거치대는 guns 대 */
  sapper: { count: 8, range: 260, lifeSec: 14, build: 0.6, mines: [8, 12, 18], ring: 150, trigger: 34, radius: 72, damage: 34, push: 50, bags: [8, 10, 12], bagRing: 96, bagRadius: 17, slow: { sec: 0.3, mul: 0.45 }, guns: [1, 2, 3], gunRing: 58, gunReach: 300, gunGap: 0.17, gunDamage: 9, gunRadius: 26 },
} as const;
