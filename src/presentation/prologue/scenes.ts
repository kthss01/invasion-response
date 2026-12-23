// 프롤로그 장면 데이터 (결정 69). 순수 데이터이며 DOM 을 쓰지 않는다. 글은 모두 [잠정]이다.
// 장면 = 그림 층 목록 + 글 + 머무는 시간 + 카메라 이동 + 전환. 나중에 애니메이션으로 바꿀 때는 층을 더 잘게 나누거나
// drift·pulse 를 늘리면 되고, 재생 화면(prologueScreen.ts)은 고치지 않아도 된다.
//
// 설정 제약: 캠페인 첫날이 "침공 1개월 차 · 1일"이고 챕터 1 브리핑이 "본부가 문을 연 첫날"이다.
// 그래서 며칠·몇 달이 지났다고 쓰지 않고, 뒤 챕터에서 밝혀지는 것(지휘 신호·거점·근원)도 미리 말하지 않는다.
import type { SoundId } from '../../audio/sounds';

/** 그림 층 이름. 실제 그림은 art/ 의 PAINTERS 가 하나씩 맡는다 */
export type LayerArt =
  | 'signal-sky'
  | 'signal-lights'
  | 'signal-hills'
  | 'signal-waves'
  | 'signal-dishes'
  | 'signal-front'
  | 'raid-sky'
  | 'raid-ship'
  | 'raid-far'
  | 'raid-beams'
  | 'raid-city'
  | 'raid-aliens'
  | 'raid-front'
  | 'front-field'
  | 'front-units'
  | 'front-fire'
  | 'front-shots'
  | 'front-smoke'
  | 'base-earth'
  | 'base-surface'
  | 'base-rooms'
  | 'base-light'
  | 'post-room'
  | 'post-map'
  | 'post-blips'
  | 'post-crew'
  | 'post-commander'
  | 'dawn-sky'
  | 'dawn-city'
  | 'dawn-swarm'
  | 'dawn-ground'
  | 'dawn-light'
  | 'dawn-squad'
  | 'dawn-ship';

export interface PrologueLayer {
  art: LayerArt;
  /** 카메라 이동을 따라가는 비율. 0 = 멀어서 움직이지 않음, 1 = 카메라만큼, 1보다 크면 더 가까운 앞쪽 */
  depth?: number;
  alpha?: number;
  /** add = 빛 더하기 */
  blend?: 'normal' | 'add';
  /** 머무는 시간 동안 저절로 흐르는 거리 (아트 픽셀). 구름·연기·빛 */
  drift?: readonly [x: number, y: number];
  /** 밝기가 min ~ 1 사이를 오간다. 한 번 오가는 시간(초). 번쩍이지 않게 1초보다 짧게 두지 않는다 */
  pulse?: { min: number; period: number; phase?: number };
}

/** 카메라 자리 (아트 픽셀)와 확대 비율 (1 이상) */
export interface CameraKey {
  x: number;
  y: number;
  zoom: number;
}

export type TransitionKind = 'fade' | 'dissolve' | 'flash';

export interface PrologueScene {
  id: string;
  /** 글 [잠정]. 한 줄에 한 문장, 1~3줄 */
  text: readonly string[];
  /** 화면을 읽어 주는 도구에 알려 줄 그림 설명 */
  alt: string;
  /** 머무는 시간(초): 카메라가 from 에서 to 까지 가는 시간. 끝나면 멈춰 서서 다음 입력을 기다린다 */
  hold: number;
  /** 이 장면으로 들어올 때의 전환 */
  enter: { kind: TransitionKind; sec: number };
  camera: { from: CameraKey; to: CameraKey };
  /** 그림 한 칸의 크기: 1 = 넓은 장면, 2 = 가까운 장면(모든 층이 같이 두 배). 한 장면 안에서 섞지 않는다 */
  pixel: 1 | 2;
  /** 뒤에서 앞 순서 */
  layers: readonly PrologueLayer[];
  /** 장면이 시작될 때 내는 소리 (이미 있는 합성 효과음) */
  sounds?: readonly { id: SoundId; at: number }[];
}

/** 무대 크기 (넓은 장면의 아트 픽셀). 가로로 긴 영화 화면 비율이라 1366×768 에서도 아래에 글 자리가 남는다 */
export const STAGE_W = 640;
export const STAGE_H = 270;
/** 카메라가 움직여도 가장자리가 비지 않게 층을 더 그려 두는 여백 (넓은 장면의 아트 픽셀) */
export const STAGE_MARGIN = 32;

export const PROLOGUE_SCENES: readonly PrologueScene[] = [
  {
    id: 'signal',
    text: ['어느 밤, 하늘에서 정체를 알 수 없는 신호가 내려왔다.', '누가 보냈는지, 무엇을 말하는지 아무도 답하지 못했다.'],
    alt: '밤 언덕에 늘어선 전파 접시들과 밤하늘에 줄지어 뜬 낯선 불빛',
    hold: 9,
    enter: { kind: 'fade', sec: 1.2 },
    camera: { from: { x: -10, y: 12, zoom: 1 }, to: { x: 10, y: -10, zoom: 1.05 } },
    pixel: 1,
    layers: [
      { art: 'signal-sky', depth: 0.1 },
      { art: 'signal-lights', depth: 0.15, pulse: { min: 0.55, period: 3.2 } },
      { art: 'signal-hills', depth: 0.4 },
      { art: 'signal-waves', depth: 0.6, blend: 'add', pulse: { min: 0.15, period: 2.6 } },
      { art: 'signal-dishes', depth: 0.8 },
      { art: 'signal-front', depth: 1.4 },
    ],
    sounds: [{ id: 'radio_open', at: 0.6 }],
  },
  {
    id: 'raid',
    text: ['답을 찾기도 전에 놈들이 왔다.', '도시의 불빛이 하나씩 꺼지고, 꺼진 자리마다 외계인이 내려섰다.'],
    alt: '불타는 도시 위에 뜬 거대한 외계 비행체와 거리로 걸어 나오는 외계인들',
    hold: 9,
    enter: { kind: 'flash', sec: 0.9 },
    camera: { from: { x: 0, y: -12, zoom: 1 }, to: { x: 0, y: 10, zoom: 1.07 } },
    pixel: 1,
    layers: [
      { art: 'raid-sky', depth: 0.1 },
      { art: 'raid-far', depth: 0.3 },
      { art: 'raid-ship', depth: 0.2, drift: [0, 5] },
      { art: 'raid-beams', depth: 0.25, blend: 'add', pulse: { min: 0.55, period: 2.2 } },
      { art: 'raid-city', depth: 0.6 },
      { art: 'raid-aliens', depth: 1 },
      { art: 'raid-front', depth: 1.5 },
    ],
    sounds: [
      { id: 'explosion_large', at: 0.3 },
      { id: 'alarm_ufo', at: 1.8 },
    ],
  },
  {
    id: 'front',
    text: ['나라마다 군대를 보냈지만 전선은 하룻밤을 버티지 못했다.', '지원 요청은 국경에서 멈췄고, 각자 싸운 나라는 각자 무너졌다.'],
    alt: '부서진 도로 방어선에서 몰려오는 외계 무리에게 밀리는 병사들',
    hold: 9,
    enter: { kind: 'dissolve', sec: 1 },
    camera: { from: { x: 16, y: 0, zoom: 1.06 }, to: { x: -16, y: 0, zoom: 1 } },
    pixel: 1,
    layers: [
      { art: 'front-field', depth: 1 },
      { art: 'front-units', depth: 1 },
      { art: 'front-fire', depth: 1, blend: 'add', pulse: { min: 0.6, period: 1.6 } },
      { art: 'front-shots', depth: 1, pulse: { min: 0.35, period: 1.3, phase: 0.5 } },
      { art: 'front-smoke', depth: 1.4, drift: [-18, -6] },
    ],
    sounds: [
      { id: 'fire_mg_conventional', at: 0.4 },
      { id: 'enemy_shot', at: 1.1 },
      { id: 'explosion', at: 1.9 },
    ],
  },
  {
    id: 'base',
    text: ['그제야 남은 나라들이 비밀리에 방위 협약을 맺었다.', '땅속 깊은 곳에, 어떤 기록에도 없는 대응 본부가 세워졌다.'],
    alt: '숲에 가려진 작은 건물 아래로 불을 밝힌 지하 기지의 단면',
    hold: 10,
    enter: { kind: 'fade', sec: 1.2 },
    camera: { from: { x: 0, y: -26, zoom: 1 }, to: { x: 0, y: 20, zoom: 1.07 } },
    pixel: 1,
    layers: [
      { art: 'base-earth', depth: 1 },
      { art: 'base-surface', depth: 1 },
      { art: 'base-rooms', depth: 1 },
      { art: 'base-light', depth: 1, blend: 'add', pulse: { min: 0.7, period: 4 } },
    ],
    sounds: [{ id: 'build_done', at: 1 }],
  },
  {
    id: 'commander',
    text: ['본부에는 요격기 몇 대와 갓 뽑은 신병들뿐이었다.', '협약은 그 지휘권을 한 사람에게 맡겼다. 지휘관, 바로 당신이다.'],
    alt: '푸른 세계 지도가 켜진 어두운 지휘실에서 등을 보이고 선 지휘관',
    hold: 9,
    enter: { kind: 'dissolve', sec: 1.1 },
    camera: { from: { x: 0, y: 0, zoom: 1.1 }, to: { x: 0, y: 0, zoom: 1 } },
    pixel: 2,
    layers: [
      { art: 'post-room', depth: 0.3 },
      { art: 'post-map', depth: 0.3 },
      { art: 'post-blips', depth: 0.3, pulse: { min: 0.3, period: 1.8 } },
      { art: 'post-crew', depth: 0.7 },
      { art: 'post-commander', depth: 1 },
    ],
    sounds: [{ id: 'ui_confirm', at: 1.4 }],
  },
  {
    id: 'first-sortie',
    text: ['본부에 불이 들어온 첫날, 새 신호가 잡혔다.', '도시 외곽에 정체불명의 군집이 모이고 있다.', '첫 작전을 시작할 시간이다.'],
    alt: '수송기의 불빛을 등지고 어둠 속 외계 무리를 향해 걸어가는 대원 네 명',
    hold: 9,
    enter: { kind: 'fade', sec: 1 },
    camera: { from: { x: 0, y: 8, zoom: 1 }, to: { x: 0, y: -6, zoom: 1.08 } },
    pixel: 2,
    layers: [
      { art: 'dawn-sky', depth: 0.1 },
      { art: 'dawn-city', depth: 0.2 },
      { art: 'dawn-ground', depth: 0.6 },
      { art: 'dawn-swarm', depth: 0.45, pulse: { min: 0.45, period: 2.8 } },
      { art: 'dawn-light', depth: 0.8, blend: 'add', pulse: { min: 0.8, period: 3 } },
      { art: 'dawn-squad', depth: 1 },
      { art: 'dawn-ship', depth: 1.5 },
    ],
    sounds: [
      { id: 'dropship_land', at: 0.4 },
      { id: 'alarm_mission', at: 2 },
    ],
  },
];
