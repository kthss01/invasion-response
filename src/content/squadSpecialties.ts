// 분대 특기와 고유 스킬 (docs/design/18-identity-overhaul.md 2절). 이름과 수치는 모두 [잠정]이다.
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
    /** 언제 나가는가 (화면 글) */
    when: string;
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
    id: 'battery', name: '포병 연락', line: '포탄을 불러 나아갈 길을 낸다',
    skill: {
      name: '이동 탄막', when: '적이 많이 몰리면', cooldownSec: 30,
      ranks: ['포탄 6발이 적이 많은 쪽으로 걸어 나가듯 떨어진다', '포탄 9발이 양옆을 번갈아 밟으며 더 넓게 떨어진다', '포탄이 떨어진 자리가 잠깐 불탄다'],
    },
    tactic: 'barrage', partner: 'chainBlast',
  },
  {
    id: 'breach', name: '충격 돌파', line: '둘러싸여도 무리를 가르고 빠져나간다',
    skill: {
      name: '돌파구', when: '적에게 둘러싸이면', cooldownSec: 26,
      ranks: ['가는 방향의 무리를 양옆으로 가르고 분대가 잠깐 빨라진다', '더 넓게 가르고 갈라진 적이 잠깐 멈춘다', '등 뒤의 무리도 함께 가른다'],
    },
    tactic: 'shockwave', partner: 'fieldAid',
  },
  {
    id: 'storm', name: '전격', line: '성장하는 순간마다 번개를 퍼붓는다',
    skill: {
      name: '방전 폭풍', when: '전술을 고를 때마다', cooldownSec: 6,
      ranks: ['대원들에게서 뻗은 번개가 적 스물넷에게 옮겨 붙는다', '번개가 서른여섯에게 옮겨 붙는다', '마흔여덟에게 옮겨 붙고 맞은 적이 잠깐 멈춘다'],
    },
    tactic: 'arcBolt', partner: 'fireRate',
  },
  {
    id: 'sapper', name: '공병', line: '둘레에 지뢰를 묻어 다가오지 못하게 한다',
    skill: {
      name: '지뢰 고리', when: '적이 다가오면', cooldownSec: 28,
      ranks: ['분대 둘레에 지뢰 여덟 개를 한꺼번에 묻는다', '지뢰가 열두 개로 는다', '하나가 터지면 고리를 따라 차례로 더 크게 터진다'],
    },
    tactic: 'mineTrail', partner: 'chainBlast',
  },
  {
    id: 'frost', name: '빙결 봉쇄', line: '다치는 순간 둘레를 얼려 위기를 끊는다',
    skill: {
      name: '긴급 냉각', when: '대원이 다치거나 보호막이 깨지면', cooldownSec: 30,
      ranks: ['둘레의 적이 1.8초 얼어붙고 피해를 더 받는다', '더 넓게, 더 오래 얼린다', '훨씬 넓게, 훨씬 오래 얼린다'],
    },
    tactic: 'cryoField', partner: 'gearCycle',
  },
  {
    id: 'drill', name: '사격 통제', line: '강한 적이 나타나면 모두가 한 점을 쏜다',
    skill: {
      name: '일제 사격', when: '강한 적이 나타나거나 적이 많이 몰리면', cooldownSec: 30,
      ranks: ['모두가 한 표적에 세 번 맞춰 쏜다', '네 번 맞춰 쏜다', '다섯 번 맞춰 쏜다'],
    },
    tactic: 'jointFire', partner: 'rapidReload',
  },
];

export const SQUAD_SPECIALTY_IDS: readonly SquadSpecialtyId[] = SQUAD_SPECIALTIES.map((s) => s.id);

export function findSquadSpecialty(id: unknown): SquadSpecialtyDef | undefined {
  return SQUAD_SPECIALTIES.find((s) => s.id === id);
}

/** 고유 스킬 수치. 배열은 단계 1~3이다. 피해에는 전술과 같은 배율(평균 무기 단계 × 분대 레벨 상승)을 곱한다 */
export const SQUAD_SKILL = {
  /** 조건을 다시 보는 간격(초) */
  checkSec: 0.25,
  /**
   * 이동 탄막: 첫 포탄은 delay 초 뒤, 그다음은 stagger 초마다 from 에서 to 까지 줄지어 떨어진다.
   * 여섯 발이면 이미 한 줄이 빈틈없이 덮여 같은 줄에 더 떨어뜨려도 맞는 적이 늘지 않는다: 아홉 발은 stride 만큼 양옆을 번갈아 밟는다. 불길(3단계)은 옆자리와 겹친다
   */
  battery: { firstSec: 14, count: 12, range: 420, shells: [6, 9, 9], stride: [0, 50, 50], from: 90, to: 430, radius: 70, damage: 24, delay: 0.6, stagger: 0.14, fireSec: [0, 0, 2.5], fireDps: 10 },
  breach: { firstSec: 12, count: 10, range: 110, length: 360, width: [110, 150, 150], damage: 18, push: 120, stunSec: [0, 0.8, 0.8], waves: [1, 1, 2], hasteMul: 1.25, hasteSec: 2.5 },
  /** 방전 폭풍: 전술을 고르는 레벨(두 레벨)마다 한 번이라 한 작전에 열두 번쯤 나간다. 레벨마다(스물몇 번) 나가면 한 번 한 번이 작아 보이지 않는다 */
  storm: { targets: [24, 36, 48], first: 360, hop: 170, damage: 18, stunSec: [0, 0, 0.6] },
  /** 지뢰 고리: 이어 터질 때(3단계)는 chainSec 초마다 옆 지뢰로 번진다. 적이 아직 닿지 않은 쪽까지 터지므로 폭발이 커야 한 개씩 터지는 것보다 많이 맞힌다 */
  sapper: { firstSec: 14, count: 8, range: 260, mines: [8, 12, 12], ring: 130, arm: 0.5, trigger: 34, radius: [60, 60, 120], damage: 26, lifeSec: 14, chain: [false, false, true], chainSec: 0.12 },
  frost: { radius: [230, 280, 320], sec: [1.8, 2.2, 2.6], damageTaken: 1.2 },
  /** 일제 사격: gap 초 겨눈 뒤 gap 초마다 쏜다. 보스급이 처음 보이면 쿨다운을 기다리지 않는다 */
  drill: { firstSec: 10, count: 20, volleys: [3, 4, 5], gap: 0.35, damageMul: 1.2, pierce: 2, spreadMul: 0.1 },
};
