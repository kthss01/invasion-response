// 기지 방어전 (docs/design/13-base-defense.md 3절) [잠정]. 지금은 테스트 모드에서만 나온다. 수치와 문구는 모두 [잠정].
import type { DefensePlan, DefenseScenario } from '../arena/plan';
import type { ChapterDef } from './chapters';
import { HORDE } from './garrison';

export const BASE_DEFENSE: Readonly<Record<DefenseScenario, ChapterDef>> = {
  /** 0단계: 방 하나에서 장치를 90초 지킨다 */
  room: {
    id: 'op-defend-room',
    number: 1,
    title: '방 하나 방어',
    briefing: ['지휘실이 뚫렸다. 90초만 버텨라.'],
    summary: '지휘실 장치를 90초 동안 지킨다',
    debrief: { victory: ['지휘실을 지켜 냈다.'], defeat: ['지휘실이 함락됐다.'] },
    objective: { kind: 'defend', acts: [{ name: '지휘실', from: 0, to: 90 }], deviceHp: 1000, keyHp: 1100, siegeShare: 0.6, lostRate: 0 },
    timeLimit: 90,
    boss: { enabled: false },
    packs: false,
    spawn: {
      schedule: [
        { from: 0, to: 25, rate: 1.4, weights: { chaser: 1 } },
        { from: 25, to: 50, rate: 2.2, weights: { chaser: 3, runner: 1 } },
        { from: 50, to: 90, rate: 3, weights: { chaser: 3, runner: 2, brute: 0.4 } },
      ],
    },
    radio: [{ time: 0, text: '본부: 벽이 뚫린다. 지휘실 장치를 지켜라.' }],
  },
  /** 3막: 격납고 → 노려진 시설 2곳 → 지휘실. 침공 대장을 쓰러뜨리면 이긴다 */
  base: {
    id: 'op-defend-base',
    number: 1,
    title: '기지 방어',
    briefing: ['놈들이 기지 안으로 들어왔다.', '격납고에서 막고, 시설을 지킨 뒤, 지휘실에서 끝내라.'],
    summary: '격납고와 시설을 지키고 지휘실에서 침공 대장을 처치',
    debrief: { victory: ['침공을 막아 냈다. 기지는 우리 것이다.'], defeat: ['지휘실이 함락됐다.'] },
    objective: {
      kind: 'defend',
      acts: [
        { name: '격납고', from: 0, to: 75 },
        { name: '시설', from: 90, to: 225 },
        { name: '지휘실', from: 240, to: 600 },
      ],
      deviceHp: 1100,
      keyHp: 2000,
      siegeShare: 0.6,
      lostRate: 0.15,
      leader: { time: 285, hp: 900, speed: 62, contactDamage: 18, radius: 26, shield: { max: 120, regenDelay: 5, regenRate: 20 } },
    },
    timeLimit: 600,
    boss: { enabled: false },
    packs: false,
    spawn: {
      schedule: [
        { from: 0, to: 25, rate: 0.55, weights: { chaser: 1 } },
        { from: 25, to: 75, rate: 0.8, weights: { chaser: 3, runner: 1 } },
        { from: 75, to: 90, rate: 0, weights: { chaser: 1 } }, // 숨 고르기
        { from: 90, to: 130, rate: 0.6, weights: { chaser: 3, runner: 1 } },
        { from: 130, to: 225, rate: 0.7, weights: { chaser: 3, runner: 1.5, brute: 0.5, spitter: 0.5 } },
        { from: 225, to: 240, rate: 0, weights: { chaser: 1 } }, // 숨 고르기
        { from: 240, to: 285, rate: 0.8, weights: { chaser: 3, runner: 2, brute: 0.6, spitter: 0.6 } },
        { from: 285, to: 600, rate: 0.85, weights: { chaser: 3, runner: 2, brute: 0.8, spitter: 0.8 } },
      ],
    },
    radio: [
      { time: 0, text: '본부: 격납고 문이 뚫린다. 문 앞에서 막아라.' },
      { time: 76, text: '본부: 땅이 울린다. 놈들이 시설 아래로 굴을 판다. 다음 방으로 이동하라.' },
      { time: 125, text: '본부: 두 번째 시설에도 굴이 뚫린다.' },
      { time: 226, text: '본부: 남은 놈들이 지휘실로 향한다. 모두 지휘실로.' },
      { time: 283, text: '본부: 침공 대장이 온다. 놈을 쓰러뜨리면 끝난다.' },
    ],
  },
};

/** 이 방어 배치의 작전 정의. 대군이면 생성 일정과 무리 적의 수치를 바꾼다 */
export function defenseChapter(plan: Pick<DefensePlan, 'scenario' | 'horde'>): ChapterDef {
  const c = BASE_DEFENSE[plan.scenario];
  return plan.horde ? { ...c, spawn: { ...c.spawn, horde: HORDE } } : c;
}
