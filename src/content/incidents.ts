// 상황 사건 (결정 74): 작전 사이에 시간을 끊고 들어와 선택을 묻는 작은 사건. 이 목록에 항목을 더하면 게임에 나온다.
// 규칙 본체는 src/meta/strategy/incidents.ts. 새 자원은 쓰지 않는다: 시료(자금)·합금·무기 파편·과학자·기술자·지역 공포만 움직인다.
// 약속: 마지막 선택지는 언제나 대가도 효과도 없는 "넘기기"다. 그래서 아무것도 고를 수 없는 상황이 없다.
// 이야기·이름·문구는 자체 창작이고, 모든 수치는 [잠정]이다.
import type { SpeakerId } from './commandLines';

/** 얻거나 잃는 것. 음수 = 잃는다 */
export interface IncidentEffect {
  sample?: number;
  alloy?: number;
  fragment?: number;
  /** 과학자·기술자는 늘기만 한다 */
  scientists?: number;
  engineers?: number;
  /** 사건이 일어난 지역의 공포 */
  panic?: number;
}

export interface IncidentOutcome {
  /** 이 결과가 나올 비중 (한 선택지 안의 합에 대한 비율) */
  weight: number;
  text: string;
  effect?: IncidentEffect;
}

export interface IncidentOption {
  id: string;
  label: string;
  /** 고를 때 바로 내는 재료 (모자라면 고를 수 없다) */
  cost?: Partial<Record<'sample' | 'alloy' | 'fragment', number>>;
  /** 하나를 시드로 고른다. 둘 이상이면 화면이 "결과가 갈린다"고 알려 준다 */
  outcomes: readonly IncidentOutcome[];
  /** 며칠 뒤 들어오는 후속 소식 */
  later?: { days: number; outcomes: readonly IncidentOutcome[] };
}

export interface IncidentDef {
  id: string;
  title: string;
  who: SpeakerId;
  line: string;
  /** 상황. {region} 은 지역 이름 */
  body: readonly string[];
  /**
   * 일어나는 지역의 조건. any = 떠나지 않은 아무 지역, uneasy = 공포 2 이상, afraid = 공포 3 이상. 맞는 지역이 없으면 나오지 않는다.
   * base = 기지 안의 일(지역 없음, 공포 효과를 쓰지 않는다)
   */
  place: 'base' | 'any' | 'uneasy' | 'afraid';
  /** 이 날(0부터)부터 나온다 */
  minDay?: number;
  options: readonly IncidentOption[];
}

/** 간격 [잠정] */
export const INCIDENT = {
  /** 첫 사건까지 최소 시간 */
  firstHours: 58,
  firstJitterHours: 30,
  /** 다음 사건까지 */
  gapHours: 92,
  gapJitterHours: 76,
  /** 답하지 않고 이만큼 지나면 넘긴 것으로 본다 (카드를 닫지 않고 작전만 이어 갈 때) */
  expireHours: 48,
} as const;

export const INCIDENTS: readonly IncidentDef[] = [
  {
    id: 'refugees', title: '문 앞에 선 사람들', who: 'ops', place: 'uneasy',
    line: '돌려보내면 갈 곳이 없습니다. 받아들이면 창고가 줄어듭니다.',
    body: ['{region}에서 온 피난민 수십 명이 수송로를 따라 걸어와 기지 정문 앞에 섰다.', '아이가 많다. 아무도 소리를 내지 않는다.'],
    options: [
      {
        id: 'shelter', label: '식량과 담요를 내준다', cost: { sample: 14 },
        outcomes: [{ weight: 1, text: '정문이 열렸다. 그날 밤 {region} 방송에 우리 기지의 불빛이 나왔다.', effect: { panic: -1 } }],
        later: { days: 4, outcomes: [{ weight: 1, text: '피난민 가운데 용접공이 있었다. 떠나는 대신 공구를 들었다.', effect: { engineers: 1 } }, { weight: 1, text: '피난민들은 아침 일찍 떠났다. 정문에는 접은 담요가 쌓여 있었다.' }] },
      },
      { id: 'guide', label: '가까운 대피소를 알려 준다', outcomes: [{ weight: 1, text: '행렬은 다시 움직이기 시작했다. 끝이 보이지 않을 때까지 한참이 걸렸다.' }] },
    ],
  },
  {
    id: 'night-calculation', title: '하룻밤만 빌려 주십시오', who: 'lab', place: 'base',
    line: '틀리면 전기만 버리는 겁니다. 맞으면 몇 주를 법니다.',
    body: ['연구실이 기지 전산망 전체를 하룻밤 쓰겠다고 한다.', '외계 무기 파편의 결을 한꺼번에 맞춰 보려는 계산이다.'],
    options: [
      {
        id: 'lend', label: '전산망을 내준다', cost: { sample: 10 },
        outcomes: [{ weight: 3, text: '새벽 네 시, 화면 하나가 초록색으로 바뀌었다. 부서진 조각들의 제자리를 찾았다.', effect: { fragment: 7 } }, { weight: 2, text: '아침까지 계산은 끝나지 않았다. 연구 책임은 말없이 커피를 비웠다.' }],
      },
      { id: 'refuse', label: '감시망에 쓴다', outcomes: [{ weight: 1, text: '감시망은 밤새 조용했다. 연구실의 불은 일찍 꺼졌다.' }] },
    ],
  },
  {
    id: 'scrap-dealer', title: '잔해를 파는 사람', who: 'engineering', place: 'any',
    line: '진짜입니다. 어디서 났는지는 묻지 않는 게 좋겠습니다.',
    body: ['{region}의 고물상이 외계 합금을 트럭째 싣고 와 값을 부른다.', '법대로라면 모두 협약에 넘겨야 하는 물건이다.'],
    options: [
      { id: 'buy', label: '값을 치르고 산다', cost: { sample: 18 }, outcomes: [{ weight: 1, text: '돈을 세는 손이 떨렸다. 그는 다음에도 오겠다고 했다.', effect: { alloy: 12 } }] },
      { id: 'seize', label: '그 자리에서 압수한다', outcomes: [{ weight: 1, text: '트럭은 비었고, 소문은 빨랐다. {region}에서 우리를 군인이 아니라 강도라고 부른다.', effect: { alloy: 9, panic: 1 } }] },
      { id: 'turn-away', label: '돌려보낸다', outcomes: [{ weight: 1, text: '트럭은 왔던 길로 돌아갔다. 짐칸의 덮개가 바람에 들썩였다.' }] },
    ],
  },
  {
    id: 'reporter', title: '취재 요청', who: 'liaison', place: 'uneasy',
    line: '숨기면 의심받고, 보여 주면 겁먹을지도 모릅니다.',
    body: ['{region}의 기자가 기지 안을 찍게 해 달라고 한다.', '사람들은 우리가 이기고 있는지 알고 싶어 한다.'],
    options: [
      {
        id: 'open', label: '격납고까지 보여 준다',
        outcomes: [{ weight: 3, text: '방송은 정비사의 기름 묻은 손을 오래 비췄다. {region}이 조금 덜 두려워한다.', effect: { panic: -1 } }, { weight: 2, text: '카메라는 하필 빈 침상이 늘어선 병영을 비췄다. {region}이 술렁인다.', effect: { panic: 1 } }],
      },
      { id: 'decline', label: '정중히 거절한다', outcomes: [{ weight: 1, text: '기자는 정문 사진 한 장을 찍고 돌아갔다.' }] },
    ],
  },
  {
    id: 'invited-scholar', title: '기차역에서 온 전화', who: 'lab', place: 'base', minDay: 10,
    line: '그분 논문으로 공부했습니다. 여기까지 오신다면 제가 마중 나가겠습니다.',
    body: ['이름난 신경학자가 가족을 데리고 피난 중이다.', '가족이 머물 곳을 마련해 주면 연구실에서 일하겠다고 한다.'],
    options: [
      { id: 'welcome', label: '가족까지 받아들인다', cost: { sample: 34 }, outcomes: [{ weight: 1, text: '연구실 책상이 하나 늘었다. 첫날부터 불이 꺼지지 않는다.', effect: { scientists: 1 } }] },
      { id: 'regret', label: '여력이 없다고 전한다', outcomes: [{ weight: 1, text: '수화기 너머에서 긴 침묵이 흐른 뒤, 이해한다는 답이 왔다.' }] },
    ],
  },
  {
    id: 'sky-worship', title: '하늘을 향해 앉은 사람들', who: 'ops', place: 'afraid',
    line: '무기는 없습니다. 그냥 기다립니다. 데려가 주기를요.',
    body: ['{region}의 광장에 수백 명이 모여 하늘만 올려다본다.', '그들은 저것을 구원이라고 부른다. 날마다 수가 는다.'],
    options: [
      {
        id: 'talk', label: '구조된 사람들을 보내 말을 걸게 한다', cost: { sample: 12 },
        outcomes: [{ weight: 7, text: '그곳에서 돌아온 사람의 이야기를 듣고, 하나둘 자리에서 일어났다.', effect: { panic: -1 } }, { weight: 3, text: '아무도 고개를 돌리지 않았다. 말을 걸던 사람만 울면서 돌아왔다.' }],
      },
      { id: 'watch', label: '지켜본다', outcomes: [{ weight: 1, text: '사흘째 되는 날 비가 왔고, 절반이 집으로 돌아갔다.' }] },
    ],
  },
  {
    id: 'field-debris', title: '논에 떨어진 것', who: 'engineering', place: 'any',
    line: '트럭 한 대면 됩니다. 누가 먼저 가져가지만 않았다면요.',
    body: ['{region}의 농부가 논 한가운데 박힌 쇳조각을 신고했다.', '밤이면 희미하게 빛나고, 개들이 가까이 가지 않는다.'],
    options: [
      {
        id: 'fetch', label: '회수 트럭을 보낸다', cost: { sample: 7 },
        outcomes: [{ weight: 3, text: '진흙에서 끌어낸 조각은 아직 따뜻했다.', effect: { alloy: 7, fragment: 2 } }, { weight: 1, text: '도착했을 때는 움푹 팬 자국뿐이었다. 바퀴 자국은 우리 것이 아니었다.' }],
      },
      { id: 'cordon', label: '가까이 가지 말라고 알린다', outcomes: [{ weight: 1, text: '농부는 줄을 치고 팻말을 세웠다. 모내기는 옆 논부터 하기로 했다.' }] },
    ],
  },
  {
    id: 'dismantle', title: '뜯어 쓰면 더 나옵니다', who: 'engineering', place: 'base',
    line: '전시해 둘 것도 아니잖습니까. 녹이면 판 몇 장은 나옵니다.',
    body: ['정비소가 쌓아 둔 무기 파편을 녹여 합금을 뽑자고 한다.', '파편은 총을 개량할 때도 쓰인다. 되돌릴 수는 없다.'],
    options: [
      { id: 'melt', label: '파편을 녹인다', cost: { fragment: 6 }, outcomes: [{ weight: 1, text: '불꽃이 푸른색으로 바뀌더니 묵직한 판이 굳었다.', effect: { alloy: 11 } }] },
      { id: 'keep', label: '그대로 둔다', outcomes: [{ weight: 1, text: '상자에 이름표를 붙여 다시 선반에 올렸다.' }] },
    ],
  },
  {
    id: 'drifting-ship', title: '표류하는 수송선', who: 'liaison', place: 'any',
    line: '짐보다 사람이 먼저라고 적혀 있습니다. 하지만 짐 목록도 함께 보내 왔습니다.',
    body: ['{region} 앞바다에서 협약 수송선이 멈췄다. 엔진이 한꺼번에 꺼졌다고 한다.', '예인선을 띄울 연료를 우리가 대 줄 수 있다.'],
    options: [
      {
        id: 'tow', label: '예인선을 띄운다', cost: { sample: 12 },
        outcomes: [{ weight: 1, text: '예인선이 어두운 바다로 나갔다. 소식은 이틀 뒤에나 들어온다.' }],
        later: { days: 2, outcomes: [{ weight: 7, text: '수송선이 항구에 닿았다. 선장이 짐의 일부를 우리 앞으로 돌렸다.', effect: { sample: 28 } }, { weight: 3, text: '사람은 모두 구했다. 짐은 바다에 버려야 했다.', effect: { panic: -1 } }] },
      },
      { id: 'relay', label: '가까운 항구에 알린다', outcomes: [{ weight: 1, text: '항구에서 알았다는 답이 왔다. 그 뒤의 일은 듣지 못했다.' }] },
    ],
  },
  {
    id: 'fever', title: '이름 없는 열병', who: 'lab', place: 'uneasy',
    line: '전염은 아닙니다. 잠든 사람들이 같은 꿈을 꾼다는 게 문제입니다.',
    body: ['{region}의 한 마을에서 스무 명이 같은 날 열이 올랐다.', '비행체가 지나간 뒤의 일이라고 한다.'],
    options: [
      {
        id: 'team', label: '연구원과 약을 보낸다', cost: { sample: 18 },
        outcomes: [{ weight: 1, text: '사흘 만에 열이 내렸다. 마을이 우리 이름을 기억한다.', effect: { panic: -1 } }],
        later: { days: 3, outcomes: [{ weight: 1, text: '피에서 걸러 낸 가루를 연구원이 병에 담아 왔다. 무기 파편과 같은 물질이었다.', effect: { fragment: 4 } }] },
      },
      { id: 'local', label: '현지 의료진에게 맡긴다', outcomes: [{ weight: 1, text: '열은 저절로 내렸다. 꿈 이야기는 아무도 하지 않는다.' }] },
    ],
  },
  {
    id: 'old-mechanics', title: '은퇴한 정비사들', who: 'engineering', place: 'base', minDay: 12,
    line: '손이 느리다고요? 저 사람들은 부품을 소리로 고릅니다.',
    body: ['예순이 넘은 정비사 셋이 공구함을 들고 찾아왔다.', '쓸 만한 작업대만 있으면 된다고 한다.'],
    options: [
      { id: 'bench', label: '작업대를 만들어 준다', cost: { alloy: 10 }, outcomes: [{ weight: 1, text: '셋 가운데 하나가 남기로 했다. 나머지 둘은 주말마다 온다.', effect: { engineers: 1 } }] },
      { id: 'thank', label: '마음만 받는다', outcomes: [{ weight: 1, text: '그들은 정문 경첩의 삐걱거림을 고쳐 주고 돌아갔다.' }] },
    ],
  },
  {
    id: 'letters', title: '편지 상자', who: 'liaison', place: 'any',
    line: '대부분 아이들 글씨입니다. 답장을 바라는 것 같지는 않습니다.',
    body: ['{region}의 학교에서 편지 한 상자가 왔다.', '그림마다 우리 대원들이 있다. 다들 실제보다 훨씬 크게 그려져 있다.'],
    options: [
      {
        id: 'reply', label: '대원들이 답장을 쓴다', cost: { sample: 4 },
        outcomes: [{ weight: 1, text: '훈련이 끝난 저녁, 병영이 이상하리만치 조용했다. 모두 무언가를 쓰고 있었다.' }],
        later: { days: 5, outcomes: [{ weight: 3, text: '{region}의 학교 벽에 답장이 붙었다. 문을 닫았던 학교가 다시 열렸다.', effect: { panic: -1 } }, { weight: 2, text: '답장이 갔다는 소식만 돌아왔다. 그래도 병영 벽에는 그림이 남았다.' }] },
      },
      { id: 'pin', label: '병영 벽에 붙인다', outcomes: [{ weight: 1, text: '출격하는 대원들이 문을 나서기 전에 한 번씩 그 벽을 본다.' }] },
    ],
  },
  {
    id: 'dead-frequency', title: '아무도 쓰지 않는 주파수', who: 'ops', place: 'any', minDay: 6,
    line: '사람 목소리입니다. 그런데 숨을 쉬지 않습니다.',
    body: ['{region} 상공의 빈 주파수에서 구조 신호가 잡혔다.', '함정일 수 있다. 진짜일 수도 있다.'],
    options: [
      {
        id: 'probe', label: '무인기를 보내 살핀다', cost: { alloy: 5 },
        outcomes: [{ weight: 3, text: '낡은 관측소에서 고장 난 외계 송신기를 찾았다. 뜯어 온 부품이 상자 하나다.', effect: { fragment: 5, sample: 10 } }, { weight: 2, text: '무인기는 관측소 지붕을 비추다가 꺼졌다. 신호도 함께 멎었다.' }],
      },
      { id: 'jam', label: '그 주파수를 막는다', outcomes: [{ weight: 1, text: '잡음으로 덮었다. 관제실 사람들은 한동안 그쪽 채널을 돌리지 않았다.' }] },
    ],
  },
  {
    id: 'blackout', title: '꺼진 도시', who: 'engineering', place: 'afraid',
    line: '변전소만 살리면 됩니다. 어두우면 사람들은 뭐든 믿습니다.',
    body: ['{region}의 큰 도시가 이틀째 정전이다.', '밤마다 창문에 불빛을 봤다는 신고가 몇 배로 늘었다.'],
    options: [
      { id: 'repair', label: '정비 인력과 자재를 보낸다', cost: { alloy: 8 }, outcomes: [{ weight: 1, text: '불이 구역마다 차례로 들어왔다. 광장에서 박수 소리가 났다.', effect: { panic: -1 } }] },
      { id: 'wait', label: '현지 복구를 기다린다', outcomes: [{ weight: 1, text: '나흘째 저녁에야 불이 돌아왔다.' }] },
    ],
  },
];

export function findIncident(id: string): IncidentDef | undefined {
  return INCIDENTS.find((d) => d.id === id);
}
