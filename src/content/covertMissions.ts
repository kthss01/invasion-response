// 비밀 작전 (계획 12 의 4절, 결정 76) [잠정]: 자료 빼내기, 자료 지키기, 본부 습격. 지금은 테스트 모드에서만 고를 수 있다.
// 캠페인 작전 목록(meta/strategy/offers.ts)과 저장에는 넣지 않는다. 이름·문구·수치는 모두 잠정이다.
import type { ChapterDef } from './chapters';
import type { RivalBranch } from './rival';

export type CovertMode = 'extract' | 'defend' | 'base';

export const COVERT = {
  /**
   * 외계 무리 비율 (평소 = 1, 테스트 모드에서 따로 고르면 그 값). 지키기와 본부는 자리를 지키며 쏘아야 하는데,
   * 0.4 이면 무리를 피하느라 서서 쏘지 못해 중화기병만의 분대가 이기지 못했다
   */
  crowd: { extract: 0.4, defend: 0.2, base: 0.3 },
  /** 요원: 보통 대원과 같은 규칙으로 움직이고 쓰러진다. 소음 권총 대신 위력을 낮춘 카빈을 든다 */
  agent: { damageMul: 0.6, hideDist: 800, hideSec: 90, joinRadius: 110 },
  /** 자료 빼내기: 요원이 반경 안에 모두 sec 초 있으면 끝난다. 업힌 채로는 절반 속도. 계획의 6초·가까운 거리는 봇이 55초 만에 끝내 늘렸다 */
  extract: { points: 2, distMin: 1400, distMax: 1800, radius: 90, sec: 14, alertRadius: 480, finalEta: 8 },
  /** 자료 지키기: 침투원이 반경 안에 우리 대원 없이 loseSec 초 있으면 장치를 잃는다 */
  defend: { offset: 90, radius: 90, guardRadius: 150, recoverEvery: 2, loseSec: 8, spareDist: 500, cells: 3, firstSec: 6, gapSec: 8, maxGapSec: 55, holdSec: 240, beacons: 2 },
  /** 본부: 바깥 신호기 → 기록실 → 수신실 */
  base: {
    beacons: 2,
    roomDist: 900,
    hallDist: 850,
    alertRadius: 520,
    room: ['leader', 'agent', 'shield', 'medic', 'agent'] as readonly RivalBranch[],
    // 정예 넷. 방패수는 넣지 않는다: 총알을 막는 정예가 끼면 중화기병만의 분대가 거의 이기지 못했다 (방패수는 기록실 조에 있다)
    guard: ['agent', 'agent', 'gunner', 'medic'] as readonly RivalBranch[],
  },
} as const;

/** 요원 이름 */
export const COVERT_AGENT_NAME = '요원'; // [잠정]

/** 작전이 끝났을 때 요원의 상태: 수송기에 타면 살고, 업혀 탔으면 부상, 못 탔거나 합류하지 못했으면 잃는다 (계획 12 의 4.4) */
export type CovertAgentStatus = 'home' | 'wounded' | 'dead' | 'missed' | 'unknown';
export const COVERT_AGENT_RESULT: Record<CovertAgentStatus, string> = {
  home: '무사 귀환',
  wounded: '부상 귀환',
  dead: '전사',
  missed: '합류하지 못함 (전사 처리)',
  unknown: '작전 중단',
};

/** 응답회 신호기가 부르는 외계 무리. 실제 속도는 rivalCrowdMul(COVERT.crowd)이 줄인다 */
const SCHEDULE: ChapterDef['spawn'] = {
  schedule: [
    { from: 0, to: 20, rate: 1.4, weights: { chaser: 1 } },
    { from: 20, to: 120, rate: 2.6, weights: { chaser: 3, runner: 2 } },
    { from: 120, to: 600, rate: 3.2, weights: { chaser: 3, runner: 2, brute: 0.5 } },
  ],
};

export const COVERT_OPERATIONS: Record<CovertMode, ChapterDef> = {
  extract: {
    id: 'covert-extract',
    number: 1,
    title: '비밀 작전 · 자료 빼내기',
    briefing: ['우리 요원이 응답회 거점 근처에 숨어 있다. 1분 30초가 지나면 들킨다.', '요원과 합류해 신호기 두 곳에서 자료를 빼내라. 요원이 신호기 곁에 있어야 한다.'],
    summary: '요원과 합류해 신호기 2곳에서 자료를 빼낸 뒤, 요원을 수송기에 태워 탈출',
    debrief: { victory: ['요원이 자료를 들고 돌아왔다.'], defeat: ['자료를 얻지 못했다. 거점은 다른 곳으로 숨을 것이다.'] },
    objective: { kind: 'covert', mode: 'extract' },
    timeLimit: 420,
    boss: { enabled: false },
    packs: false,
    spawn: SCHEDULE,
    radio: [{ time: 0, text: '관제: 요원이 숨어서 기다린다. 들키기 전에 데리러 가라.' }],
  },
  defend: {
    id: 'covert-defend',
    number: 1,
    title: '비밀 작전 · 자료 지키기',
    briefing: ['요원이 빼낸 자료를 중계 장치로 보내고 있다. 응답회가 장치를 되찾으러 온다.', '장치 곁에 한 명이라도 있으면 저들이 손대지 못한다. 첫 장치를 잃으면 예비 장치로 옮겨라.'],
    summary: '세 조를 물리치거나 4분 동안 중계 장치를 지킨 뒤 탈출 (장치 둘을 모두 잃으면 실패)',
    debrief: { victory: ['전송이 끝났다. 자료는 우리 손에 있다.'], defeat: ['전송이 끊겼다. 자료를 잃었다.'] },
    objective: { kind: 'covert', mode: 'defend' },
    timeLimit: 330,
    boss: { enabled: false },
    packs: false,
    spawn: SCHEDULE,
    radio: [{ time: 0, text: '관제: 전송을 시작했다. 중계 장치 곁을 비우지 마라.' }],
  },
  base: {
    id: 'covert-base',
    number: 1,
    title: '비밀 작전 · 본부 습격',
    briefing: ['버려진 전파 관측소가 응답회의 본부다. 바깥 신호기 두 개부터 꺼라.', '기록실을 지나 수신실로 가면 수석 응답자가 있다. 등에 진 신호기를 켜면 무리가 몰려온다.'],
    summary: '바깥 신호기 2개 파괴 → 기록실 → 수신실의 수석 응답자를 쓰러뜨리고 탈출',
    debrief: { victory: ['수신실이 조용해졌다. 응답회는 더 대답하지 않는다.'], defeat: ['본부는 그대로 남았다.'] },
    objective: { kind: 'covert', mode: 'base' },
    timeLimit: 540,
    boss: { enabled: false },
    packs: false,
    spawn: SCHEDULE,
    radio: [{ time: 0, text: '관제: 바깥 신호기 두 개가 무리를 부른다. 먼저 꺼라.' }],
  },
};

/** 작전 ID(ChapterDef.id)로 찾는다 */
export function findCovertOperation(id: string): ChapterDef | undefined {
  return Object.values(COVERT_OPERATIONS).find((c) => c.id === id);
}
