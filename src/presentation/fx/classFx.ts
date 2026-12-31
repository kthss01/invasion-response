// 병과 능력이 전장에서 보이는 모습 (18 문서 1절, 19 문서 2.3절) [잠정]. 시뮬레이션의 classFx 이벤트와 대원 상태를 읽기만 한다.
// 병과마다 말씨가 다르다:
//   돌격 = 제자리에서 앞으로 터뜨리는 쐐기 불꽃 (주황)   보병 = 바닥의 선과 포물선 유탄 (풀빛)
//   로켓 = 연기 꼬리와 휘는 미사일 (분홍)                 기관총 = 넓은 면과 도는 쐐기 (모래색)
//   저격 = 가늘고 긴 직선 하나 (연두와 흰색)              의무 = 십자와 드론 (하늘색, 회복은 초록)
//   기술 = 세워 둔 것들 (보라). 포탑·폭약·드론처럼 전장에 남는 것은 kitView.ts 가 그린다.
// 색은 병과 색에 흰색을 더해 쓰고, 빨강(위험)과 노랑(주의·목표)은 적의 예고에 남겨 둔다.
// 그리는 순서: drawGround(적 아래의 옅은 면) → drawMid(적 위, 대원 아래. 바닥 효과의 테두리도 여기서) → drawBursts(대원 바로 아래) → drawOver(대원 위, abilityFxView 가 부른다).
// 새 행동(2·4·6·7계급)이 나가면 번쩍임, 큰 표식, 초상화 카드의 번쩍임이 함께 나온다 (19 문서 10절). 그림은 skillShow.ts, 신호는 act().
import { abilityName } from '../../content/cellText';
import { findAbility } from '../../content/classes';
import { CLASS_COLORS, PIXEL } from '../../content/visuals';
import { isHighValue, sweepAbility, sweepAngle } from '../../simulation/abilities';
import type { GameEvent, Projectile, RunState, Soldier } from '../../simulation/state';
import { drawShell } from '../kitView';
import { visualSettings } from '../visualSettings';
import type { Callouts } from './callout';
import { snapPx, type FxKit } from './kit';
import { fxRand, fxRange } from './rand';
import { fxLimits } from './settings';
import { noteSkillAct } from './skillPulse';
import { drawSkillBurst, type ShowClass } from './skillShow';

const PX = PIXEL.wuPerPx;
const TAU = Math.PI * 2;
const RGB = { assault: '255, 138, 92', infantry: '200, 212, 106', rocketeer: '255, 143, 176', heavy: '217, 195, 106', sniper: '127, 224, 138', support: '127, 212, 255', engineer: '199, 155, 255' } as const;
const HEX = { assault: '#ff8a5c', infantry: '#c8d46a', rocketeer: '#ff8fb0', heavy: '#d9c36a', sniper: '#7fe08a', support: '#7fd4ff', engineer: '#c79bff' } as const;
const WHITE = '#f4f8ff';
const INK = '#0b1016';
const HEAL = '#6cf08a';
const DUST = ['#8c877e', '#c9c4b8', '#6e6a62'] as const;

/** 이름표 등급: 2 = 이름표(드물고 결정적), 1 = 아이콘만, 0 = 그림만 */
export type ShowRank = 0 | 1 | 2;

export interface ClassShow {
  rank: ShowRank;
  /** 전장에서 무엇으로 보이는가 (검토용 한 줄) */
  how: string;
  /** 이름표가 다시 뜨기까지의 간격(초). 없으면 이름표 부품의 기본 간격 */
  gap?: number;
}

const show = (rank: ShowRank, how: string, gap?: number): ClassShow => (gap === undefined ? { rank, how } : { rank, how, gap });

/**
 * 병과 능력 91개가 전장에서 어떻게 보이는가. 늘 도는 것은 이름표를 받지 않고 그림만 난다.
 * 수치만 바꾸는 능력은 총 쏘는 모습이나 분대 카드에서 읽힌다.
 */
export const CLASS_SHOW: Record<string, ClassShow> = {
  // ── 돌격병 ──
  assault_close_quarters: show(1, '제자리에서 앞으로 터뜨리는 큰 쐐기 불꽃 네 번, 밀려 나가는 흰 파면과 발밑의 먼지'),
  assault_slug: show(1, '적 줄을 꿰뚫는 굵은 흰 줄 하나, 줄을 따라 양옆으로 튀는 주황 불티'),
  assault_counter: show(1, '몸에서 터지는 짧은 고리와 밀려나는 먼지'),
  assault_rapid_blast: show(0, '쐐기 불꽃이 일곱 번 이어진다'),
  assault_sweep_blast: show(0, '쐐기 불꽃이 온 둘레를 돌아가며 터진다'),
  assault_dragon_breath: show(2, '앞으로 뿜는 넓은 불 부채와 불티, 그 자리에 남는 불길', 24),
  assault_grit: show(0, '몸에서 솟는 초록 알갱이'),
  assault_buckshot: show(0, '굵고 긴 알 줄기, 좁고 두꺼운 총구 파면'),
  assault_wide_spread: show(0, '잔 알이 넓은 부채로 퍼지고 총구 파면이 두 겹으로 넓다'),
  assault_frenzy: show(1, '두 번 뛰는 주황 고리, 이어지는 동안 발밑의 열기와 오르는 불티'),
  assault_hold_on: show(2, '몸을 죄는 네 꺾쇠와 흰 테, 크게 퍼지는 밀어내기 고리'),
  assault_spearhead: show(0, '근접 제압 때 동료들의 탄 줄기가 같은 곳으로 모인다'),
  assault_guardian: show(1, '맞은 동료에게 긋는 주황 점선과 그 둘레에서 퍼지는 겹고리'),
  // ── 보병 ──
  infantry_focus_fire: show(1, '앞을 훑는 좁은 풀빛 부채와 굵은 예광탄, 튀는 흙'),
  infantry_cover_fire: show(0, '동료가 장전하는 동안 총구 불꽃이 잦아진다'),
  infantry_grenade: show(1, '포물선으로 날아가는 풀빛 유탄과 바닥의 그림자, 떨어질 자리의 꺾쇠'),
  infantry_long_burst: show(0, '훑는 부채가 5초 동안 남는다'),
  infantry_finishing_grenade: show(0, '집중 사격 끝에 날아가는 유탄 한 발'),
  infantry_twin_target: show(0, '탄 줄기가 두 갈래로 나간다'),
  infantry_flash_shell: show(1, '흰 띠를 두른 유탄, 떨어진 자리의 흰 섬광과 고리'),
  infantry_ap_rounds: show(0, '길고 굵은 풀빛 탄 줄기에 흰 심'),
  infantry_cluster_shell: show(0, '터진 자리에서 네 곳으로 번지는 좁혀 드는 점선 테와 작은 폭발'),
  infantry_hold_line: show(2, '바닥에 그어지는 풀빛 점선과 말뚝, 넘어온 적에게 꽂히는 흰 줄과 멈춤 표시'),
  infantry_grenade_volley: show(2, '부채로 날아가는 유탄 네 발과 꺾쇠 넷'),
  infantry_unbroken: show(0, '집중 사격 중 처치 때 발밑에서 한 번 뛰는 풀빛 고리'),
  infantry_thermobaric: show(0, '주황 띠를 두른 유탄, 터진 자리에 남는 불길'),
  // ── 로켓병 ──
  heavy_rocket_launcher: show(0, '굵은 연기 꼬리를 끄는 로켓'),
  heavy_extra_rocket: show(0, '두 번째 로켓이 향하는 곳의 네 꺾쇠, 연기 꼬리 두 줄'),
  rocketeer_guided: show(1, '휘어 날아가는 분홍 머리 미사일과 가는 연기 줄, 쫓기는 적 위의 분홍 마름모'),
  heavy_wide_blast: show(0, '폭발 그림이 커진 반경을 그대로 따른다'),
  heavy_corrode: show(0, '폭발 자리에 남는 녹은 얼룩, 적 몸에서 떨어지는 녹색 방울'),
  rocketeer_swarm: show(1, '잇달아 나가는 작은 로켓 여덟 발, 저마다 휘는 가는 연기 줄'),
  rocketeer_backblast: show(0, '등 뒤로 뿜는 불과 잿빛 연기의 부채'),
  heavy_shockwave: show(0, '폭발에서 퍼지는 밀어내기 파면'),
  rocketeer_tandem: show(0, '터진 자리에 남았다 좁혀 드는 점선 테와 두 번째 폭발'),
  heavy_barrage: show(2, '발밑의 겹고리, 터진 뒤에도 남아 부채로 펼쳐지는 여섯 줄기 연기'),
  rocketeer_top_attack: show(2, '머리 위로 솟는 불줄기, 표적을 따라가는 분홍 꺾쇠, 곧게 내리꽂히는 큰 탄'),
  heavy_firestorm: show(2, '폭발 자리에 남는 불길', 25),
  rocketeer_triple_guided: show(0, '미사일 세 발이 부채로 갈라져 저마다 다른 적을 쫓는다'),
  // ── 기관총병 ──
  heavy_pinning_fire: show(0, '맞은 적 발밑의 파란 사슬 고리'),
  heavy_suppress: show(1, '바닥의 부채꼴, 좌우로 훑는 굵은 예광탄, 튀는 흙'),
  heavy_braced: show(0, '쏘는 동안 발 앞의 양각대 자국'),
  heavy_spin_up: show(0, '달아오른 총에서 오르는 김과 긴 총구 화염'),
  heavy_ammo_belt: show(0, '머리 위로 넘어가는 놋쇠 탄띠와 튀는 탄피'),
  heavy_he_rounds: show(0, '열두 발마다 섞인 굵은 주황 탄, 맞은 자리의 작은 폭발'),
  heavy_gun_shield: show(1, '앞에 펴져 함께 걷는 모래색 띠의 방탄판, 펴는 순간의 짧은 고리'),
  heavy_lockdown: show(0, '멈춘 적을 조여드는 모래색 네 꺾쇠'),
  heavy_long_barrel: show(0, '탄 줄기가 더 멀리 간다'),
  heavy_ring_fire: show(2, '발밑을 도는 밝은 쐐기와 반경의 점선 원, 사방으로 나가는 탄'),
  heavy_ally_cover: show(1, '지키는 동료에게 이어진 모래색 점선과 그 둘레의 점선 원'),
  heavy_twin_sweep: show(0, '탄막의 부채가 등 뒤에도 펴진다'),
  heavy_fortress: show(2, '분대를 두른 방탄판 세 장, 쏘는 대원마다 발 앞의 양각대 자국'),
  // ── 저격병 ──
  sniper_marksman: show(2, '화면을 가로지르는 흰 줄과 표적의 짧은 십자. 정예를 쓰러뜨리면 이름표'),
  sniper_mark: show(1, '저격병에게서 표적으로 긋는 점선, 적을 감싸는 흰 꺾쇠와 머리 위 갈매기'),
  sniper_close_guard: show(1, '저격병 발밑의 짧은 고리와 곧바로 나가는 줄'),
  sniper_pierce: show(0, '줄이 적을 뚫고 끝까지 이어지고 뚫은 자리마다 고리'),
  sniper_stagger: show(0, '맞은 자리에서 퍼지는 얕은 파문 두 겹, 멈춘 적 머리의 별'),
  sniper_finisher: show(1, '약해진 큰 적에게 박히는 흰 줄과 조여드는 십자'),
  sniper_flare: show(1, '포물선으로 날아가는 흰 불씨, 바닥의 환한 빛 원과 점선 테'),
  sniper_execute: show(0, '쓰러진 적마다 남는 작은 십자'),
  sniper_twin_shot: show(0, '나란한 두 줄'),
  sniper_breath: show(2, '발밑의 가는 겹테와 머리 위의 조준 눈금, 잇달아 다섯 번 긋는 흰 줄'),
  sniper_watch_zone: show(2, '분대 둘레를 도는 연두 점선 원과 네 눈금', 20),
  sniper_chain_shot: show(1, '처치 직후 이어지는 줄과 연두 고리'),
  sniper_all_guard: show(0, '엄호 경계의 줄이 세 갈래로 나간다'),
  // ── 의무병 ──
  support_medic_kit: show(0, '드론이 다친 대원 머리 위로 날아가 초록 줄기와 십자를 내린다'),
  support_combat_stim: show(1, '날아가는 흰 십자, 몸을 감싸며 닫히는 얇은 막'),
  support_attack_drone: show(0, '적 둘레를 돌며 하늘색 탄을 쏘는 드론'),
  support_field_care: show(0, '드론이 두 대원을 잇달아 찾아간다'),
  support_drone_dive: show(1, '흰 꼬리를 끌며 내리꽂히는 드론과 하늘색 고리'),
  support_long_smoke: show(2, '분대를 덮는 연막과 경계 점선'),
  support_drone_emp: show(1, '퍼지는 하늘색 겹고리와 사방으로 튀는 전기 줄기'),
  support_combat_care: show(0, '막이 두 겹으로 닫히고, 그 뒤 달리는 대원의 하늘빛 잔상'),
  support_twin_drone: show(0, '드론 두 대. 둘째는 십자 대신 하늘색 눈'),
  support_rally: show(2, '쓰러진 대원에게 내려오는 빛기둥과 십자'),
  support_drone_overdrive: show(2, '의무병 둘레를 빠르게 도는 드론과 밝은 호, 사방으로 나가는 탄'),
  support_lifeline: show(2, '쓰러진 대원에게 내려오는 빛기둥'),
  support_drone_wing: show(0, '드론 세 대가 한 표적에 함께 내리꽂힌다'),
  // ── 기술병 ──
  engineer_turret: show(1, '세 다리 위의 보라 포탑. 적을 따라 도는 포신, 반동과 총구 불꽃, 발밑의 남은 시간 띠'),
  engineer_shoulder_gun: show(0, '어깨 위의 작은 포탑과 가는 보라 탄 줄'),
  engineer_claymore: show(1, '터지는 쪽으로 휜 폭약과 깜박이는 등, 터질 때의 흰 부채꼴과 쇠구슬'),
  engineer_twin_turret: show(0, '포탑이 두 대씩 나란히 선다'),
  engineer_self_destruct: show(0, '포탑이 깜박이다 다하면 폭발이 일어난다'),
  engineer_ammo_crate: show(0, '점선 원을 두른 탄약 상자와 남은 횟수 칸, 장전을 끝낸 대원 머리 위의 탄창'),
  engineer_barricade: show(1, '보라 띠를 두른 높은 방벽과 양 끝의 버팀다리'),
  engineer_turret_rocket: show(0, '포탑 머리 옆의 분홍 발사관, 가는 연기 줄을 끄는 작은 로켓'),
  engineer_shrapnel: show(0, '사방으로 튀는 짧은 보라 파편 여덟 줄'),
  engineer_heavy_turret: show(2, '낮고 큰 포탑과 굵은 포신, 포물선으로 날아가는 포탄과 떨어질 자리의 보라 꺾쇠'),
  engineer_line_charge: show(2, '줄지어 놓인 폭약 다섯 개가 빠르게 깜박이다 차례로 터진다'),
  engineer_walking_turret: show(0, '포탑이 네 다리로 걸어 분대를 따라온다'),
  engineer_minefield: show(0, '지나온 자리에 남는 작은 지뢰와 깜박이는 등'),
};

/** 새 행동이 생기는 계급 (19 문서 2.1절). 3·5계급은 이미 가진 행동의 모양이나 수치를 바꾼다 */
const ACT_RANKS: readonly number[] = [2, 4, 6, 7];

/** 나가는 순간을 크게 알리는 새 행동인가. 늘 켜져 있거나 수치만 바꾸는 능력(CLASS_SHOW 등급 0)은 조용히 둔다 */
export function isNewAct(id: string): boolean {
  const def = findAbility(id);
  return !!def && ACT_RANKS.includes(def.rank) && (CLASS_SHOW[id]?.rank ?? 0) > 0;
}

/** 번쩍임의 길이와, 같은 대원의 같은 행동을 다시 크게 알리기까지의 간격(초) [잠정] */
export const SKILL_SHOW = { burstSec: 0.55, gap: 4 } as const;

/** 총 쏘는 모습을 바꾸는 능력 (weaponFx 가 탄 줄기와 총구 파면에 쓴다) */
export interface ShotStyle {
  /** 대구경 산탄: 굵은 알 */
  buck: boolean;
  /** 넓은 살포: 잔 알의 부채 */
  wide: boolean;
  /** 탄막이나 집중 사격으로 훑는 중: 모든 탄이 예광탄 */
  sweep: boolean;
  /** 쌍발: 나란한 두 줄 */
  twin: boolean;
}

export function shotStyle(s: Pick<Soldier, 'abilities' | 'abilityStates'>): ShotStyle {
  return {
    buck: s.abilities.includes('assault_buckshot'),
    wide: s.abilities.includes('assault_wide_spread'),
    sweep: s.abilityStates.some((a) => (a.id === 'heavy_suppress' || a.id === 'infantry_focus_fire') && a.activeLeft > 0),
    twin: s.abilities.includes('sniper_twin_shot'),
  };
}

/** 병과 능력의 탄 가운데 이 파일이 몸까지 그리는 것 (유도탄, 벌집·포탑 로켓, 유탄). 렌더러는 이 탄의 기본 그림을 건너뛴다 */
export function classDrawsProjectile(pr: Pick<Projectile, 'act'>): boolean {
  return pr.act === 'guided' || pr.act === 'swarm' || pr.act === 'shell';
}

interface Timed {
  life: number;
  max: number;
  /** 시작을 미루는 시간(초) */
  delay?: number;
}
interface Line extends Timed {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 표적 자리와 몸 반지름 (십자). 점선(표적 지정, 수호)이면 십자를 그리지 않는다 */
  tx: number;
  ty: number;
  r: number;
  dashed: boolean;
  /** 점선의 색 (없으면 저격병의 흰 연두) */
  color?: string;
}
interface Spot extends Timed {
  x: number;
  y: number;
  r: number;
}
interface OnSoldier extends Timed {
  index: number;
}
/** 새 행동이 나간 순간의 번쩍임 */
interface Burst extends OnSoldier {
  classId: ShowClass;
}
interface Wrap extends OnSoldier {
  double: boolean;
}
interface Flyer extends OnSoldier {
  x0: number;
  y0: number;
  heal: boolean;
}
/** 대원에게서 앞으로 터지는 부채꼴: 근접 제압의 쐐기 불꽃, 소이 산탄의 불, 후폭풍 */
interface Wedge extends Timed {
  x: number;
  y: number;
  angle: number;
  reach: number;
  half: number;
  look: 'blast' | 'breath' | 'back';
}
/** 한순간 긋는 굵은 줄: 관통 산탄, 저지선의 응사 */
interface Bolt extends Timed {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  width: number;
  rgb: string;
}
/** 사선 엄호: 기관총병과 지키는 동료를 잇는 점선, 동료 둘레의 원 */
interface Link extends Timed {
  index: number;
  ally: number;
  radius: number;
}
/** 감시 구역: 분대 둘레의 원 */
interface Zone extends Timed {
  radius: number;
}
/** 포물선으로 날아가는 불씨 (조명탄) */
interface Arc extends Timed {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
/** 날아가는 로켓·미사일·유탄 */
interface Flight {
  /** 쏜 자리 */
  x: number;
  y: number;
  volley: boolean;
  /** 처음 본 순간의 남은 거리 (유탄의 포물선) */
  total: number;
  /** 지나온 자리 (x, y 가 번갈아). 휘는 미사일의 연기 줄 */
  path: number[];
}

function tick<T extends Timed>(list: T[], dt: number): void {
  let w = 0;
  for (const it of list) {
    if ((it.delay ?? 0) > 0) it.delay! -= dt;
    else it.life -= dt;
    if (it.life > 0) list[w++] = it;
  }
  list.length = w;
}

/** 일제 포격의 로켓이 지나간 줄기 */
interface Wake extends Timed {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** 옆으로 흩어지는 쪽과 세기 (-1 ~ 1). 로켓은 같은 무리를 노려 한 줄로 겹치므로, 남은 연기가 저마다 다른 쪽으로 밀려 여섯 줄기로 갈린다 */
  bow: number;
}

/** 여섯 발이 흩어지는 차례: 가운데 둘부터 바깥으로 */
const WAKE_BOW = [-0.2, 0.2, -0.6, 0.6, -1, 1] as const;

/** 일제 포격 [잠정]: 줄기가 남는 시간(초)과 발동 뒤 로켓을 일제 포격의 것으로 보는 시간(초). 규칙은 1.5초에 여섯 발이다 */
const WAKE_SEC = 1.7;
const VOLLEY_SEC = 2.2;
/** 미사일의 연기 줄: 이 거리(wu)마다 자리를 남기고, 이만큼(자리 수)만 기억한다 */
const PATH_STEP = 9;
const PATH_MAX = { guided: 16, swarm: 9 } as const;
/** 부채꼴이 남는 시간(초) */
const WEDGE_SEC = { blast: 0.16, breath: 0.34, back: 0.24 } as const;

function push<T>(list: T[], it: T, max: number): void {
  if (list.length >= max) list.shift();
  list.push(it);
}

/** 진행 0~1 (미루는 중이면 -1) */
const progress = (it: Timed): number => ((it.delay ?? 0) > 0 ? -1 : 1 - it.life / it.max);

/** 검은 테를 두른 픽셀 십자 */
function pixelCross(ctx: CanvasRenderingContext2D, cx: number, cy: number, arm: number, color: string): void {
  const x = snapPx(cx);
  const y = snapPx(cy);
  ctx.fillStyle = INK;
  ctx.fillRect(x - arm - PX, y - PX * 1.5, arm * 2 + PX * 2, PX * 3);
  ctx.fillRect(x - PX * 1.5, y - arm - PX, PX * 3, arm * 2 + PX * 2);
  ctx.fillStyle = color;
  ctx.fillRect(x - arm, y - PX / 2, arm * 2, PX);
  ctx.fillRect(x - PX / 2, y - arm, PX, arm * 2);
}

/** 검은 테를 두른 네 귀퉁이 꺾쇠. d = 가운데에서 귀퉁이까지, len = 꺾쇠 한 변 */
function corners(ctx: CanvasRenderingContext2D, cx: number, cy: number, dx: number, dy: number, len: number, color: string): void {
  for (const [c, m] of [[INK, PX / 2], [color, 0]] as const) {
    ctx.fillStyle = c;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        const x = snapPx(cx + sx * dx);
        const y = snapPx(cy + sy * dy);
        ctx.fillRect((sx < 0 ? x : x - len + PX) - m, y - m, len + m * 2, PX + m * 2);
        ctx.fillRect(x - m, (sy < 0 ? y : y - len + PX) - m, PX + m * 2, len + m * 2);
      }
    }
  }
}

export class ClassFx {
  private state: RunState | null = null;
  private readonly lines: Line[] = [];
  /** 급소 사격에 쓰러진 자리의 십자 / 저지선에 멈춘 적의 멈춤 표시 / 발 묶기의 조여드는 꺾쇠 */
  private readonly marks: Spot[] = [];
  private readonly stops: Spot[] = [];
  private readonly locks: Spot[] = [];
  private readonly brackets: Spot[] = [];
  private readonly wraps: Wrap[] = [];
  private readonly flyers: Flyer[] = [];
  private readonly lights: OnSoldier[] = [];
  private readonly holds: OnSoldier[] = [];
  private readonly wedges: Wedge[] = [];
  private readonly bolts: Bolt[] = [];
  private readonly links: Link[] = [];
  private readonly zones: Zone[] = [];
  private readonly arcs: Arc[] = [];
  /** 숨 멎기로 겨누는 중인 저격병 / 탄띠를 이어 건 기관총병 / 상공 강습탄을 쏘아 올린 로켓병 */
  private readonly calms: OnSoldier[] = [];
  private readonly belts: OnSoldier[] = [];
  private readonly rises: Spot[] = [];
  private readonly bursts: Burst[] = [];
  /** 탄막과 집중 사격의 사거리 (대원 index → wu) */
  private readonly sweepR = new Map<number, number>();
  /** 날아가는 로켓·미사일·유탄 → 쏜 자리와 지나온 길 */
  private readonly flights = new Map<Projectile, Flight>();
  /** 일제 포격 중인 대원 (index → 남은 초). 이 동안 쏜 로켓은 터진 뒤에도 연기 줄기가 남는다 */
  private readonly volleyLeft = new Map<number, number>();
  /** 일제 포격의 남은 연기 줄기: 쏜 자리 → 터진 자리 */
  private readonly wakes: Wake[] = [];
  private wakeSeq = 0;
  /** 정밀 사격이 겨눈 값진 적 id → 남은 시간과 쏜 대원 */
  private readonly aimed = new Map<number, { left: number; index: number }>();
  /** 이름표의 긴 간격 (능력 ID → 남은 초) */
  private readonly rest = new Map<string, number>();
  /** 한 묶음의 이벤트 안에서: 회복된 대원, 재기가 나갔는가 */
  private readonly healed: number[] = [];
  private rallied = false;
  private fires = 0;
  private heat = 0;
  private dirt = 0;
  private puff = 0;
  private ripple = 0;
  /** 검증용: 그린 횟수 (classFx 의 kind, 능력 ID, 이름표는 'say:능력 ID') */
  readonly stats: Record<string, number> = {};

  constructor(
    private readonly kit: FxKit,
    private readonly callouts: Callouts,
  ) {}

  private lists(): Timed[][] {
    return [this.lines, this.marks, this.stops, this.locks, this.brackets, this.wraps, this.flyers, this.lights, this.holds, this.wedges, this.bolts, this.links, this.zones, this.arcs, this.calms, this.belts, this.rises, this.wakes, this.bursts];
  }

  clear(): void {
    for (const l of this.lists()) l.length = 0;
    this.healed.length = 0;
    this.sweepR.clear();
    this.flights.clear();
    this.volleyLeft.clear();
    this.aimed.clear();
    this.rest.clear();
    this.state = null;
    this.rallied = false;
    this.fires = this.heat = this.dirt = this.puff = this.ripple = 0;
  }

  private count(key: string): void {
    this.stats[key] = (this.stats[key] ?? 0) + 1;
  }

  /** 능력의 이름표나 아이콘을 띄운다 (등급은 CLASS_SHOW) */
  private say(id: string, index: number): void {
    const sh = CLASS_SHOW[id];
    const def = findAbility(id);
    if (!sh || !def || sh.rank === 0 || this.rest.has(id)) return;
    if (isNewAct(id)) {
      this.act(id, index, def.classId as ShowClass, sh);
      return;
    }
    const ok = this.callouts.push({ key: id, rank: sh.rank, text: abilityName(id), icon: def.icon, color: CLASS_COLORS[def.classId].accent, index });
    if (!ok) return;
    if (sh.gap) this.rest.set(id, sh.gap);
    this.count(`say:${id}`);
  }

  /** 새 행동: 대원 둘레의 번쩍임, 큰 표식, 초상화 카드의 번쩍임을 함께 낸다. 자주 나가는 행동(엄호 경계, 수호)은 간격을 두고 알린다 */
  private act(id: string, index: number, classId: ShowClass, sh: ClassShow): void {
    const key = `${id}:${index}`;
    if (this.rest.has(key)) return;
    this.rest.set(key, SKILL_SHOW.gap);
    if (sh.gap) this.rest.set(id, sh.gap);
    for (const b of this.bursts) if (b.index === index) b.life = 0; // 같은 대원의 앞선 번쩍임은 거둔다
    push(this.bursts, { index, classId, life: SKILL_SHOW.burstSec, max: SKILL_SHOW.burstSec }, 8);
    noteSkillAct(index);
    this.count(`act:${id}`);
    const said = this.callouts.push({ key, rank: sh.rank === 2 ? 2 : 1, text: sh.rank === 2 ? abilityName(id) : undefined, icon: findAbility(id)?.icon, color: HEX[classId], index, emblem: classId });
    if (said) this.count(`say:${id}`);
  }

  /** 이벤트 하나. 한 묶음이 끝나면 endBatch 를 부른다 */
  note(ev: GameEvent, state: RunState | null): void {
    const { kit } = this;
    switch (ev.type) {
      case 'cellHealed':
        this.healed.push(ev.index);
        break;
      case 'explosion':
        // 두 번째 로켓이 닿았다: 꺾쇠를 거둔다
        for (const b of this.brackets) if (Math.hypot(b.x - ev.x, b.y - ev.y) < b.r * 0.7) b.life = Math.min(b.life, 0.12);
        break;
      case 'enemyKilled': {
        const a = ev.id === undefined ? undefined : this.aimed.get(ev.id);
        if (a) {
          this.aimed.delete(ev.id!);
          this.say('sniper_marksman', a.index);
        }
        break;
      }
      case 'soldierRevived': {
        const s = state?.squad[ev.index];
        if (!state || !s || s.mech) break; // 기갑병이 일어나는 모습은 enhanced/ 가 그린다
        push(this.lights, { index: ev.index, life: 1, max: 1 }, 8);
        kit.ring(ev.x, ev.y, 38, 0.5, RGB.support, 5);
        this.count('revive');
        if (!this.rallied) {
          const medic = state.squad.find((o) => o.state === 'active' && o.abilities.includes('support_lifeline'));
          if (medic) this.say('support_lifeline', medic.index);
        }
        break;
      }
      case 'abilityTriggered':
        this.triggered(ev.abilityId, ev.index, ev.x, ev.y, state);
        break;
      case 'classFx':
        this.classEvent(ev, state);
        break;
      default:
        break;
    }
  }

  endBatch(): void {
    this.healed.length = 0;
    this.rallied = false;
  }

  private triggered(id: string, index: number, x: number, y: number, state: RunState | null): void {
    const { kit } = this;
    if (!(id in CLASS_SHOW)) return;
    const s = state?.squad[index];
    // 정밀 사수는 정예를 쓰러뜨렸을 때만 이름표를 받는다. 요새는 총 방패가 펴질 때 그 이름으로 뜬다
    if (id === 'heavy_gun_shield' && s?.abilities.includes('heavy_fortress')) this.say('heavy_fortress', index);
    else if (id !== 'sniper_marksman') this.say(id, index);
    switch (id) {
      case 'assault_close_quarters':
        // 발을 디디며 뒤로 차는 먼지
        kit.burst(x, y + 6, { n: 8, colors: DUST, speed: [60, 150], life: [0.25, 0.45], size: [4, 2], layer: 'ground', important: true });
        kit.shake = Math.max(kit.shake, 0.05);
        break;
      case 'assault_hold_on':
        push(this.holds, { index, life: 2.6, max: 2.6 }, 6);
        kit.flash(x, y, 30, 0.1, '#ffffff');
        kit.burst(x, y, { n: 14, colors: [WHITE, HEX.assault], speed: [120, 260], life: [0.2, 0.4], size: [4, 2], streak: 2, important: true });
        kit.shake = Math.max(kit.shake, 0.1);
        break;
      case 'infantry_unbroken':
        kit.ring(x, y, 30, 0.25, RGB.infantry, 4);
        break;
      case 'heavy_barrage':
        this.volleyLeft.set(index, VOLLEY_SEC);
        this.wakeSeq = 0;
        // 발밑을 다지는 겹고리와 뒤로 깔리는 먼지: 여섯 발이 이어진다는 예고
        for (let k = 0; k < 3; k++) kit.later(k * 0.12, () => kit.ring(x, y, 40 + k * 22, 0.4, RGB.rocketeer, 6 - k));
        kit.burst(x, y, { n: 14, colors: DUST, speed: [60, 170], life: [0.3, 0.55], size: [5, 3], layer: 'ground', important: true });
        kit.shake = Math.max(kit.shake, 0.08);
        break;
      case 'sniper_mark': {
        // 방금 표적이 된 적으로 점선을 긋는다
        let t: { x: number; y: number; radius: number } | null = null;
        let best = 0;
        for (const e of state?.enemies ?? []) {
          const left = e.fx?.markLeft ?? 0;
          if (e.alive && left > best) {
            best = left;
            t = e;
          }
        }
        if (t) push(this.lines, { x0: x, y0: y, x1: t.x, y1: t.y, tx: t.x, ty: t.y, r: t.radius, dashed: true, life: 0.45, max: 0.45 }, 10);
        break;
      }
      case 'sniper_close_guard':
        kit.ring(x, y, 24, 0.18, RGB.sniper, 3);
        break;
      case 'sniper_chain_shot':
        kit.ring(x, y, 20, 0.16, RGB.sniper, 3);
        kit.later(0.06, () => kit.ring(x, y, 30, 0.16, '234, 255, 238', 2));
        break;
      case 'support_combat_stim':
        kit.ring(x, y, 46, 0.3, RGB.support, 3);
        break;
      case 'support_rally':
        this.rallied = true;
        break;
      default:
        return;
    }
    this.count(id);
  }

  private classEvent(ev: Extract<GameEvent, { type: 'classFx' }>, state: RunState | null): void {
    const { kit } = this;
    const { x, y, tx, ty } = ev;
    const s = state?.squad[ev.index];
    const toward = Math.atan2(ty - y, tx - x);
    switch (ev.kind) {
      case 'blast': {
        // 근접 제압의 한 발: 제자리에서 앞으로 터뜨리는 큰 쐐기 불꽃
        const half = ev.arc ?? 0.6;
        push(this.wedges, { x, y, angle: toward, reach: ev.radius, half, look: 'blast', life: WEDGE_SEC.blast, max: WEDGE_SEC.blast }, 12);
        kit.burst(x + Math.cos(toward) * 18, y + Math.sin(toward) * 18, { n: 6, colors: ['#ffffff', '#ffd9a0', HEX.assault], speed: [ev.radius * 2.4, ev.radius * 4.6], life: [0.1, 0.2], angle: toward, spread: half * 1.7, streak: 2, drag: 5 });
        kit.shake = Math.max(kit.shake, 0.03);
        break;
      }
      case 'slug': {
        // 관통 산탄: 곧고 굵은 줄 하나와, 줄을 따라 양옆으로 밀려나는 불티
        const d = Math.hypot(tx - x, ty - y) || 1;
        const [ux, uy] = [(tx - x) / d, (ty - y) / d];
        push(this.bolts, { x0: x + ux * 22, y0: y + uy * 22, x1: tx, y1: ty, width: Math.max(8, ev.radius * 1.4), rgb: RGB.assault, life: 0.3, max: 0.3 }, 10);
        kit.flash(x + ux * 24, y + uy * 24, 16, 0.08, '#fff3d0');
        for (let k = 1; k <= 5; k++) {
          const [px, py] = [x + ux * d * (k / 5.5), y + uy * d * (k / 5.5)];
          for (const side of [-1, 1]) kit.burst(px, py, { n: 2, colors: ['#ffd9a0', HEX.assault], speed: [90, 190], life: [0.14, 0.26], angle: toward + (side * Math.PI) / 2, spread: 0.5, streak: 2 });
        }
        kit.shake = Math.max(kit.shake, 0.07);
        break;
      }
      case 'breath': {
        // 소이 산탄: 앞으로 뿜는 넓은 불 부채. 남는 불길은 squadFx.fires 가 그린다
        const half = ev.arc ?? 0.55;
        push(this.wedges, { x, y, angle: toward, reach: ev.radius, half, look: 'breath', life: WEDGE_SEC.breath, max: WEDGE_SEC.breath }, 12);
        kit.burst(x + Math.cos(toward) * 16, y + Math.sin(toward) * 16, { n: 20, colors: ['#ffe07a', '#ff9a3a', '#d8452a'], speed: [ev.radius * 1.6, ev.radius * 3.4], life: [0.2, 0.4], size: [4, 2], angle: toward, spread: half * 2, drag: 4, important: true });
        kit.shake = Math.max(kit.shake, 0.06);
        break;
      }
      case 'guardian':
        // 수호: 지키는 동료에게 긋는 점선과 그 둘레를 떨쳐 내는 겹고리
        push(this.lines, { x0: x, y0: y, x1: tx, y1: ty, tx, ty, r: 0, dashed: true, color: '#ffd9c4', life: 0.4, max: 0.4 }, 10);
        kit.ring(tx, ty, ev.radius, 0.3, RGB.assault, 7);
        kit.later(0.06, () => kit.ring(tx, ty, ev.radius * 0.7, 0.24, '255, 255, 255', 3));
        kit.burst(tx, ty, { n: 10, colors: [...DUST, HEX.assault], speed: [130, 250], life: [0.2, 0.34], size: [4, 2], streak: 2, layer: 'ground', important: true });
        break;
      case 'holdOn':
        // 버티기: 둘레를 크게 밀어내는 굵은 고리 (몸을 죄는 꺾쇠는 abilityTriggered 가 낸다)
        kit.ring(x, y, ev.radius, 0.42, RGB.assault, 11);
        kit.later(0.07, () => kit.ring(x, y, ev.radius * 0.72, 0.34, '255, 255, 255', 4));
        kit.burst(x, y, { n: 16, colors: DUST, speed: [200, 380], life: [0.22, 0.4], size: [5, 3], streak: 2, layer: 'ground', important: true });
        break;
      case 'burst':
        // 돌파 전문: 근접 제압이 끝나는 자리에서 둘레를 밀어낸다
        kit.ring(tx, ty, ev.radius, 0.28, RGB.assault, 7);
        kit.later(0.05, () => kit.ring(tx, ty, ev.radius * 0.7, 0.22, '255, 255, 255', 3));
        kit.burst(tx, ty, { n: 12, colors: [...DUST, HEX.assault], speed: [150, 280], life: [0.2, 0.34], size: [4, 2], streak: 2, important: true });
        break;
      case 'counter':
        break; // 그림은 abilityTriggered(assault_counter)가 abilityPulse 에서 낸다
      case 'nextRocket':
        push(this.brackets, { x: tx, y: ty, r: ev.radius, life: 1.1, max: 1.1 }, 6);
        break;
      case 'sweep':
        this.sweepR.set(ev.index, ev.radius);
        kit.burst(x, y + 6, { n: 6, colors: DUST, speed: [40, 110], life: [0.25, 0.45], size: [4, 2], layer: 'ground' });
        break;
      case 'precision': {
        const d = Math.hypot(tx - x, ty - y) || 1;
        const ux = (tx - x) / d;
        const uy = (ty - y) / d;
        // 화면 끝까지 이어지는 줄
        const far = (kit.view.hw + kit.view.hh) * 2;
        push(this.lines, { x0: x + ux * 24, y0: y + uy * 24, x1: x + ux * far, y1: y + uy * far, tx, ty, r: ev.radius, dashed: false, life: 0.4, max: 0.4 }, 10);
        kit.flash(x + ux * 24, y + uy * 24, 10, 0.07, '#ffffff');
        const e = ev.enemy === undefined ? undefined : state?.enemies.find((o) => o.id === ev.enemy);
        if (e && isHighValue(e)) this.aimed.set(e.id, { left: 0.8, index: ev.index });
        break;
      }
      case 'stagger':
        if (this.ripple > 0) return; // 저격병이 여럿이어도 파문이 쏟아지지 않게
        this.ripple = 0.08;
        kit.ring(tx, ty, ev.radius, 0.36, '214, 255, 224', 2);
        kit.later(0.09, () => kit.ring(tx, ty, ev.radius * 0.62, 0.3, RGB.sniper, 2));
        break;
      case 'execute':
        push(this.marks, { x: tx, y: ty, r: ev.radius, life: 0.55, max: 0.55 }, 14);
        break;
      case 'ward': {
        if (ev.ally === undefined) break;
        const fly = ev.ally === ev.index ? 0 : 0.3;
        if (fly > 0) push(this.flyers, { index: ev.ally, x0: x, y0: y - 8, heal: false, life: fly, max: fly }, 10);
        push(this.wraps, { index: ev.ally, double: s?.abilities.includes('support_combat_care') ?? false, life: 0.5, max: 0.5, delay: fly }, 10);
        break;
      }
      case 'line': {
        // 저지선을 긋는 순간: 양 끝에 박히는 말뚝의 먼지 (선은 kitView 가 상태에서 그린다)
        const a = ev.arc ?? 0;
        for (const side of [-1, 1]) kit.burst(tx - Math.sin(a) * ev.radius * side, ty + Math.cos(a) * ev.radius * side, { n: 6, colors: [...DUST, HEX.infantry], speed: [50, 140], life: [0.2, 0.4], size: [4, 2], layer: 'ground', important: true });
        kit.ring(tx, ty, 40, 0.3, RGB.infantry, 4);
        break;
      }
      case 'lineShot':
        // 넘어온 적을 쏴 멈췄다: 꽂히는 흰 줄과 머리 위의 멈춤 표시
        push(this.bolts, { x0: x, y0: y - 4, x1: tx, y1: ty, width: 3, rgb: RGB.infantry, life: 0.14, max: 0.14 }, 10);
        push(this.stops, { x: tx, y: ty, r: ev.radius, life: 0.5, max: 0.5 }, 12);
        kit.flash(tx, ty, 9, 0.06, '#ffffff');
        break;
      case 'backblast': {
        // 후폭풍: 등 뒤로 뿜는 불과 잿빛 연기
        const half = ev.arc ?? 0.87;
        push(this.wedges, { x, y, angle: toward, reach: ev.radius, half, look: 'back', life: WEDGE_SEC.back, max: WEDGE_SEC.back }, 12);
        for (let k = -1; k <= 1; k++) {
          const a = toward + k * half * 0.6;
          kit.smoke(x + Math.cos(a) * 30, y + Math.sin(a) * 30, 14, 0.6, '#8c877e', 0.4, Math.cos(a) * ev.radius * 1.3, Math.sin(a) * ev.radius * 1.3);
        }
        kit.burst(x + Math.cos(toward) * 14, y + Math.sin(toward) * 14, { n: 10, colors: ['#ffe07a', '#ff9a3a', '#8c877e'], speed: [ev.radius * 2, ev.radius * 4], life: [0.14, 0.28], angle: toward, spread: half * 1.8, streak: 2, drag: 5 });
        break;
      }
      case 'topAttack':
        // 상공 강습탄: 머리 위로 솟는 불줄기. 떨어지는 탄과 표적의 꺾쇠는 kitView 가 상태에서 그린다
        push(this.rises, { x, y: y - 16, r: 0, life: 0.45, max: 0.45 }, 4);
        kit.flash(x, y - 14, 16, 0.08, '#fff3d0');
        for (let k = 0; k < 3; k++) kit.smoke(x + fxRange(-6, 6), y - 6, 11 + k * 3, 0.6, '#8c877e', 0.4, fxRange(-20, 20), 16);
        kit.shake = Math.max(kit.shake, 0.05);
        break;
      case 'ring':
        // 전방위 사격 시작: 반경까지 퍼지는 고리. 도는 쐐기는 쏘는 동안 drawGround 가 그린다
        kit.ring(x, y, ev.radius, 0.4, RGB.heavy, 7);
        kit.burst(x, y + 6, { n: 10, colors: DUST, speed: [60, 160], life: [0.25, 0.45], size: [4, 2], layer: 'ground', important: true });
        break;
      case 'shield':
        // 총 방패를 폈다: 철판이 펴지는 짧은 고리와 불티 (판은 gearView 가 그린다)
        kit.ring(x, y, 46, 0.26, '213, 222, 234', 6);
        kit.burst(x, y, { n: 8, colors: ['#d5deea', HEX.heavy], speed: [90, 220], life: [0.15, 0.3], streak: 1 });
        break;
      case 'cover':
        if (ev.ally === undefined) break;
        this.links.length = this.links.filter((l) => l.index !== ev.index).length; // 한 기관총병은 한 명만 지킨다
        push(this.links, { index: ev.index, ally: ev.ally, radius: ev.radius, life: ev.sec ?? 5, max: ev.sec ?? 5 }, 6);
        kit.ring(tx, ty, ev.radius, 0.35, RGB.heavy, 5);
        break;
      case 'lock':
        push(this.locks, { x: tx, y: ty, r: ev.radius, life: 0.4, max: 0.4 }, 14);
        break;
      case 'belt':
        // 새 탄띠를 이어 걸었다: 머리 위로 넘어가는 놋쇠 고리와 튀는 탄피
        push(this.belts, { index: ev.index, life: 0.5, max: 0.5 }, 6);
        kit.burst(x, y - 6, { n: 6, colors: ['#d9a441', '#fff0c2'], speed: [50, 120], life: [0.4, 0.7], size: [PX * 1.5, PX], angle: -Math.PI / 2, spread: 1.6, hop: 140, layer: 'ground' });
        break;
      case 'breathHold':
        push(this.calms, { index: ev.index, life: (ev.sec ?? 1.5) + 0.2, max: (ev.sec ?? 1.5) + 0.2 }, 6);
        break;
      case 'flare':
        // 조명탄을 쏘아 올렸다: 포물선으로 날아가는 흰 불씨 (빛 원은 kitView 가 상태에서 그린다)
        push(this.arcs, { x0: x, y0: y - 10, x1: tx, y1: ty, life: 0.3, max: 0.3 }, 4);
        kit.later(0.3, () => {
          kit.flash(tx, ty, 26, 0.12, '#f2ffe8');
          kit.ring(tx, ty, ev.radius, 0.45, '214, 255, 224', 4);
        });
        break;
      case 'watch':
        push(this.zones, { radius: ev.radius, life: ev.sec ?? 6, max: ev.sec ?? 6 }, 3);
        kit.ring(tx, ty, ev.radius, 0.4, RGB.sniper, 4);
        break;
      case 'overdrive':
        // 드론 과부하: 궤도까지 퍼지는 겹고리 (도는 드론은 kitView 가 그린다)
        kit.ring(x, y, ev.radius * 1.4, 0.35, RGB.support, 6);
        kit.later(0.1, () => kit.ring(x, y, ev.radius, 0.3, '255, 255, 255', 3));
        break;
    }
    this.count(ev.kind);
  }

  /** 연출 시간 진행: 사라지는 것, 로켓 연기, 훑는 자리의 흙, 몸 둘레의 열기 */
  update(dt: number): void {
    for (const l of this.lists()) tick(l, dt);
    for (const [k, v] of this.volleyLeft) if (v <= dt) this.volleyLeft.delete(k); else this.volleyLeft.set(k, v - dt);
    for (const [k, v] of this.rest) if (v <= dt) this.rest.delete(k); else this.rest.set(k, v - dt);
    for (const [k, v] of this.aimed) if (v.left <= dt) this.aimed.delete(k); else v.left -= dt;
    this.ripple -= dt;
    const state = this.state;
    if (!state) return;
    const { kit } = this;
    const density = Math.max(0.35, fxLimits().density);
    if ((this.puff -= dt) <= 0) {
      this.puff = 0.06 / density;
      for (const pr of this.flights.keys()) {
        if (!pr.alive || pr.act) continue; // 미사일과 유탄은 연기 뭉치 대신 가는 줄을 남긴다
        const sp = Math.hypot(pr.vx, pr.vy) || 1;
        kit.smoke(pr.x - (pr.vx / sp) * 12 + fxRange(-3, 3), pr.y - (pr.vy / sp) * 12 + fxRange(-3, 3), 8, 0.6, '#77726a', 0.34, (-pr.vx / sp) * 26, (-pr.vy / sp) * 26 - 8);
      }
    }
    const dirt = (this.dirt -= dt) <= 0;
    const heat = (this.heat -= dt) <= 0;
    if (dirt) this.dirt = 0.035 / density;
    if (heat) this.heat = 0.09 / density;
    if (!dirt && !heat) return;
    for (const s of state.squad) {
      if (s.state !== 'active' || s.abilityStates.length === 0) continue;
      if (dirt) {
        const a = sweepAngle(state, s);
        if (a !== null) {
          // 훑는 줄을 따라 튀는 흙
          const d = fxRange(70, Math.min(440, this.sweepR.get(s.index) ?? 380) * 0.92);
          const off = a + fxRange(-0.05, 0.05);
          kit.particle({ x: s.x + Math.cos(off) * d, y: s.y + Math.sin(off) * d, vx: fxRange(-30, 30), vy: fxRange(-20, 10), z: 2, vz: fxRange(60, 120), gravity: 420, life: 0.4, size: fxRand() < 0.4 ? PX * 2 : PX, color: DUST[Math.floor(fxRand() * 3)], layer: 'ground' });
        }
      }
      if (heat && hot(s)) {
        // 몸 양옆에서 오르는 불티 둘
        for (const side of [-1, 1]) {
          kit.particle({ x: s.x + side * fxRange(8, 15), y: s.y + fxRange(-6, 8), vx: side * fxRange(0, 10), vy: fxRange(-90, -55), life: fxRange(0.35, 0.55), size: fxRand() < 0.6 ? PX * 2 : PX, color: fxRand() < 0.6 ? HEX.assault : '#ffe2c4', drag: 1, streak: 2 });
        }
      }
    }
  }

  /** 새 로켓·미사일·유탄과 새 불길을 찾는다. 그리기 직전에 부른다 */
  track(state: RunState): void {
    this.state = state;
    for (const pr of state.projectiles) {
      if (!pr.alive || pr.itemId || (pr.kind !== 'rocket' && pr.act !== 'shell')) continue;
      let f = this.flights.get(pr);
      if (!f) {
        const s = pr.act ? undefined : state.squad[pr.owner];
        f = { x: s?.x ?? pr.x, y: s?.y ?? pr.y, volley: !pr.act && this.volleyLeft.has(pr.owner), total: Math.max(1, pr.travelLeft), path: [pr.x, pr.y] };
        this.flights.set(pr, f);
      }
      if (pr.act !== 'guided' && pr.act !== 'swarm') continue;
      const n = f.path.length;
      if (Math.hypot(pr.x - f.path[n - 2], pr.y - f.path[n - 1]) < PATH_STEP) continue;
      f.path.push(pr.x, pr.y);
      if (f.path.length > PATH_MAX[pr.act] * 2) f.path.splice(0, 2);
    }
    for (const [pr, from] of this.flights) {
      if (pr.alive) continue;
      this.flights.delete(pr);
      // 일제 포격: 규칙은 0.25초마다 한 발이라(바꾸지 않는다) 날아가는 로켓은 한둘뿐이다. 터진 뒤에도 줄기를 남겨 여섯 줄기가 부채로 함께 보이게 한다
      if (from.volley) push(this.wakes, { x0: from.x, y0: from.y, x1: pr.x, y1: pr.y, bow: WAKE_BOW[this.wakeSeq++ % WAKE_BOW.length], life: WAKE_SEC, max: WAKE_SEC }, 12);
      if (pr.explode?.rocket?.corrode) {
        // 부식 탄두: 터진 자리에 녹은 얼룩이 남는다
        const r = pr.explode.radius;
        this.kit.decal(pr.x, pr.y, r * 0.55, '#3f8a2a', 0.42, 6);
        for (let k = 0; k < 3; k++) {
          const a = fxRand() * Math.PI * 2;
          this.kit.decal(pr.x + Math.cos(a) * r * 0.45, pr.y + Math.sin(a) * r * 0.45, r * 0.22, '#8ef05a', 0.4, 5);
        }
        this.count('heavy_corrode');
      }
    }
    // 화력 폭풍: 새 불길이 붙었다
    const fires = state.squadFx.fires;
    if (fires.length > this.fires) {
      const z = fires[fires.length - 1];
      const owner = z.owner >= 0 ? state.squad[z.owner] : undefined;
      if (owner?.abilities.includes('heavy_firestorm')) this.say('heavy_firestorm', z.owner);
    }
    this.fires = fires.length;
  }

  /** 적 아래: 훑는 부채꼴과 전방위 사격의 옅은 면, 거치 자국. 테두리는 drawEdges 가 무리 위에 그린다 */
  drawGround(ctx: CanvasRenderingContext2D, state: RunState): void {
    this.drawFloor(ctx, state, false);
  }

  /** 적 위: 바닥 효과의 테두리와 지금 향하는 줄, 광란 사격의 열기, 숨 멎기의 발밑 테, 감시 구역과 사선 엄호의 원 */
  private drawEdges(ctx: CanvasRenderingContext2D, state: RunState): void {
    const at = state.time;
    const still = visualSettings().reduceMotion;
    for (const z of this.zones) drawWatch(ctx, state.player.x, state.player.y, z, still ? 0 : at);
    for (const l of this.links) {
      const o = state.squad[l.ally];
      if (o?.state === 'active' && this.kit.visible(o.x, o.y, l.radius)) drawCoverRing(ctx, o, l, still ? 0 : at);
    }
    this.drawFloor(ctx, state, true);
  }

  private drawFloor(ctx: CanvasRenderingContext2D, state: RunState, edge: boolean): void {
    const at = state.time;
    const fort = (state.acts?.fortLeft ?? 0) > 0;
    for (const s of state.squad) {
      if (s.state !== 'active' || !this.kit.visible(s.x, s.y, 0)) continue;
      const fired = state.tick - s.firedTick < 14;
      // 요새: 모두가 거치한 듯 쏜다
      if (!edge && fired && !s.mech && (fort || (s.weapon === 'mg' && s.abilities.includes('heavy_braced')))) drawBipod(ctx, s);
      if (s.abilityStates.length === 0) continue;
      if (edge && hot(s)) drawHeat(ctx, s, at);
      const a = sweepAngle(state, s);
      if (a !== null && s.fx.sweep !== undefined) {
        const focus = sweepAbility(s) === 'infantry_focus_fire';
        const arc = focus ? state.balance.acts.focus.arc : state.balance.abilityFx.suppress.arc;
        const rgb = focus ? RGB.infantry : RGB.heavy;
        this.drawFan(ctx, s, s.fx.sweep, a, arc, rgb, edge);
        if (!focus && s.abilities.includes('heavy_twin_sweep')) this.drawFan(ctx, s, s.fx.sweep + Math.PI, a + Math.PI, arc, rgb, edge); // 겹탄막: 등 뒤로도
      }
      const ring = s.fx.volleys?.find((v) => v.id === 'heavy_ring_fire');
      if (ring) drawRingFire(ctx, s, state.balance.acts.ringFire, ring.angle + (1 - ring.left / ring.total) * TAU * state.balance.acts.ringFire.turns, edge);
      if (edge && this.calms.some((c) => c.index === s.index)) drawCalmFeet(ctx, s);
    }
  }

  /** 탄막·집중 사격: 훑는 부채꼴의 옅은 바닥과 가장자리 점선, 지금 총구가 향하는 줄 */
  private drawFan(ctx: CanvasRenderingContext2D, s: Soldier, mid: number, now: number, arc: number, rgb: string, edge: boolean): void {
    const R = Math.min(440, this.sweepR.get(s.index) ?? 380);
    if (!edge) {
      ctx.fillStyle = `rgba(${rgb}, 0.1)`;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.arc(s.x, s.y, R, mid - arc, mid + arc);
      ctx.closePath();
      ctx.fill();
      return;
    }
    // 지금 훑는 줄: 좁고 밝은 쐐기
    ctx.fillStyle = 'rgba(255, 244, 214, 0.16)';
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.arc(s.x, s.y, R, now - 0.05, now + 0.05);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = `rgba(${rgb}, 0.9)`;
    for (const side of [mid - arc, mid + arc]) {
      const cx = Math.cos(side);
      const cy = Math.sin(side);
      for (let d = 40; d < R; d += 18) ctx.fillRect(snapPx(s.x + cx * d), snapPx(s.y + cy * d), PX * 2, PX);
    }
    const n = Math.max(4, Math.round((arc * 2 * R) / 18));
    for (let k = 0; k <= n; k++) {
      const a = mid - arc + (k / n) * arc * 2;
      ctx.fillRect(snapPx(s.x + Math.cos(a) * R), snapPx(s.y + Math.sin(a) * R), PX * 2, PX);
    }
  }

  /** 적 위, 대원 아래: 쐐기 불꽃, 로켓 연기 꼬리와 미사일·유탄, 굵은 줄, 정밀 사격의 줄과 십자, 급소 십자, 꺾쇠 */
  drawMid(ctx: CanvasRenderingContext2D): void {
    const { kit } = this;
    const state = this.state;
    const still = visualSettings().reduceMotion;
    if (state) this.drawEdges(ctx, state);
    ctx.lineCap = 'butt';
    if (this.wakes.length > 0) drawWakes(ctx, this.wakes);
    for (const w of this.wedges) if (kit.visible(w.x, w.y, w.reach)) drawWedge(ctx, w);
    for (const [pr, from] of this.flights) {
      if (!pr.alive || !kit.visible(pr.x, pr.y, 120)) continue;
      if (pr.act === 'shell') drawLob(ctx, pr, from);
      else if (pr.act) drawMissile(ctx, pr, from, state, still);
      else drawRocketTail(ctx, pr, from);
    }
    for (const b of this.brackets) if (kit.visible(b.x, b.y, b.r)) drawBracket(ctx, b);
    for (const b of this.bolts) drawBolt(ctx, b);
    if (state) {
      for (const l of this.links) {
        const [s, o] = [state.squad[l.index], state.squad[l.ally]];
        if (s?.state === 'active' && o?.state === 'active' && s !== o) drawCoverLink(ctx, s, o, still ? 0 : state.time);
      }
    }
    for (const l of this.lines) drawLine(ctx, l);
    for (const m of this.marks) {
      if (!kit.visible(m.x, m.y, 0)) continue;
      const k = progress(m);
      ctx.globalAlpha = Math.min(1, (1 - k) * 2.5);
      pixelCross(ctx, m.x, m.y - m.r - 6 - k * 6, PX * 3, k < 0.25 ? '#ffffff' : HEX.sniper);
    }
    for (const m of this.stops) {
      if (!kit.visible(m.x, m.y, 0)) continue;
      // 멈춤 표시: 머리 위의 두 세로 막대
      const k = progress(m);
      const [x, y] = [snapPx(m.x), snapPx(m.y - m.r - 12 - Math.min(1, k * 4) * 4)];
      ctx.globalAlpha = Math.min(1, (1 - k) * 2.5);
      ctx.fillStyle = INK;
      ctx.fillRect(x - PX * 4, y - PX * 4, PX * 8, PX * 8);
      ctx.fillStyle = k < 0.2 ? '#ffffff' : HEX.infantry;
      ctx.fillRect(x - PX * 3, y - PX * 3, PX * 2, PX * 6);
      ctx.fillRect(x + PX, y - PX * 3, PX * 2, PX * 6);
    }
    for (const m of this.locks) {
      if (!kit.visible(m.x, m.y, 0)) continue;
      // 발 묶기: 바깥에서 조여드는 모래색 네 꺾쇠
      const k = progress(m);
      const d = m.r + 4 + Math.max(0, 1 - k * 3) * 14;
      ctx.globalAlpha = Math.min(1, (1 - k) * 3);
      corners(ctx, m.x, m.y, d, d, PX * 3, k < 0.3 ? '#ffffff' : HEX.heavy);
    }
    ctx.globalAlpha = 1;
  }

  /** 무리 위, 대원 몸 바로 아래: 새 행동이 나간 대원 둘레의 번쩍임 */
  drawBursts(ctx: CanvasRenderingContext2D, state: RunState): void {
    if (this.bursts.length === 0) return;
    const still = visualSettings().reduceMotion;
    for (const b of this.bursts) {
      const s = state.squad[b.index];
      if (s?.state === 'active' && this.kit.visible(s.x, s.y, 80)) drawSkillBurst(ctx, s.x, s.y, s.mech ? 40 : s.radius, b.classId, progress(b), still);
    }
  }

  /** 대원 위: 보호막의 막, 버티기의 꺾쇠, 날아가는 십자, 빛기둥, 조준 눈금, 탄띠, 솟는 불줄기 */
  drawOver(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
    const { kit } = this;
    const still = visualSettings().reduceMotion;
    for (const s of state.squad) {
      if (s.state !== 'active' || !kit.visible(s.x, s.y, 0)) continue;
      const big = s.mech ? 1.7 : 1;
      // 의무병이 건 보호막: 몸을 감싼 얇은 막과 도는 반짝임
      if (s.cells && s.cells.shield > 0 && s.cells.warded && !this.wraps.some((w) => w.index === s.index)) {
        ctx.strokeStyle = 'rgba(214, 236, 255, 0.5)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(s.x, s.y - 2, (s.radius + 7) * big, (s.radius + 10) * big, 0, 0, Math.PI * 2);
        ctx.stroke();
        const g = still ? -0.9 : at * 2.2 + s.index;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(snapPx(s.x + Math.cos(g) * (s.radius + 7) * big), snapPx(s.y - 2 + Math.sin(g) * (s.radius + 10) * big), PX * 2, PX);
      }
    }
    for (const h of this.holds) {
      const s = state.squad[h.index];
      if (!s || s.state !== 'active') continue;
      drawBrace(ctx, s, progress(h), at, still);
    }
    for (const w of this.wraps) {
      const s = state.squad[w.index];
      const k = progress(w);
      if (!s || k < 0) continue;
      drawWrap(ctx, s, k, 0);
      if (w.double) drawWrap(ctx, s, Math.max(0, k * 1.25 - 0.25), 5);
    }
    for (const f of this.flyers) {
      const s = state.squad[f.index];
      const k = progress(f);
      if (!s || k < 0) continue;
      const e = k * k * (3 - 2 * k);
      const x = f.x0 + (s.x - f.x0) * e;
      const y = f.y0 + (s.y - 6 - f.y0) * e - Math.sin(k * Math.PI) * 16;
      // 지나온 길의 점 셋과 큰 십자
      ctx.fillStyle = f.heal ? 'rgba(108, 240, 138, 0.6)' : 'rgba(127, 212, 255, 0.7)';
      for (let t = 1; t <= 3; t++) {
        const b = Math.max(0, e - t * 0.09);
        const kb = Math.max(0, k - t * 0.07);
        ctx.fillRect(snapPx(f.x0 + (s.x - f.x0) * b), snapPx(f.y0 + (s.y - 6 - f.y0) * b - Math.sin(kb * Math.PI) * 16), PX * (t < 3 ? 2 : 1), PX * (t < 3 ? 2 : 1));
      }
      pixelCross(ctx, x, y, PX * 5, f.heal ? HEAL : WHITE);
    }
    for (const l of this.lights) {
      const s = state.squad[l.index];
      const k = progress(l);
      if (!s || k < 0) continue;
      drawLight(ctx, s, k);
    }
    for (const c of this.calms) {
      const s = state.squad[c.index];
      if (s?.state === 'active') drawScope(ctx, s, progress(c));
    }
    for (const b of this.belts) {
      const s = state.squad[b.index];
      if (s?.state === 'active') drawBelt(ctx, s, progress(b));
    }
    for (const r of this.rises) drawRise(ctx, r);
    for (const a of this.arcs) drawArc(ctx, a);
    ctx.globalAlpha = 1;
  }

  /** 이 탄의 몸을 여기서 그리는가 (렌더러가 기본 그림을 건너뛴다) */
  draws(pr: Projectile): boolean {
    return classDrawsProjectile(pr);
  }

  counts() {
    return {
      lines: this.lines.length, marks: this.marks.length + this.stops.length + this.locks.length, brackets: this.brackets.length, wraps: this.wraps.length, flyers: this.flyers.length,
      bursts: this.bursts.length, lights: this.lights.length, holds: this.holds.length, wedges: this.wedges.length, bolts: this.bolts.length, links: this.links.length, zones: this.zones.length, rockets: this.flights.size,
    };
  }
}

/** 몸 둘레에 열기가 오르는가: 광란 사격 중 */
export function hot(s: Pick<Soldier, 'abilityStates'>): boolean {
  return s.abilityStates.some((a) => a.id === 'assault_frenzy' && a.activeLeft > 0);
}

/** 몸 둘레의 열기: 발밑에서 뛰는 주황 겹테 (광란 사격 중) */
function drawHeat(ctx: CanvasRenderingContext2D, s: Soldier, at: number): void {
  const beat = visualSettings().reduceMotion ? 0 : Math.round(Math.sin(at * 9 + s.index) * 1.5);
  const y = s.y + s.radius * 0.6;
  ctx.lineWidth = 3;
  ctx.strokeStyle = `rgba(${RGB.assault}, 0.85)`;
  ctx.beginPath();
  ctx.ellipse(s.x, y, s.radius + 9 + beat, (s.radius + 9 + beat) * 0.55, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 226, 196, 0.7)';
  ctx.beginPath();
  ctx.ellipse(s.x, y, s.radius + 14 - beat, (s.radius + 14 - beat) * 0.55, 0, 0, Math.PI * 2);
  ctx.stroke();
}

/** 부채꼴의 겹: 색, 길이 배율, 폭 배율, 투명도 (바깥 겹부터) */
const WEDGE_LAYERS: Record<Wedge['look'], readonly (readonly [string, number, number, number])[]> = {
  blast: [[HEX.assault, 1, 1, 0.85], ['#fff3d0', 0.68, 0.55, 1]],
  breath: [['#d8452a', 1, 1, 0.7], ['#ff9a3a', 0.82, 0.78, 0.85], ['#ffe07a', 0.55, 0.45, 1]],
  back: [['#8c877e', 1, 1, 0.45], ['#ff9a3a', 0.6, 0.6, 0.8], ['#fff3d0', 0.36, 0.3, 1]],
};

/**
 * 대원 앞에서 터지는 쐐기: 총구에서 좁게 시작해 가운데가 가장 넓고 끝이 뾰족하다 (그라데이션 없이 겹으로).
 * 근접 제압은 끝에 밀려 나가는 흰 파면이 붙는다
 */
function drawWedge(ctx: CanvasRenderingContext2D, w: Wedge): void {
  const k = progress(w);
  const [ux, uy] = [Math.cos(w.angle), Math.sin(w.angle)];
  const grow = 0.55 + 0.45 * Math.min(1, k * 3);
  const fade = k < 0.5 ? 1 : (1 - k) * 2;
  const mx = w.x + ux * 16;
  const my = w.y + 2 + uy * 16;
  const reach = (w.reach - 16) * (w.look === 'blast' ? 0.9 : 1) * grow;
  const wide = Math.min(reach * 0.75, Math.tan(Math.min(1.2, w.half)) * reach * 0.6);
  for (const [color, len, half, alpha] of WEDGE_LAYERS[w.look]) {
    const [L, H] = [reach * len, wide * half];
    ctx.globalAlpha = alpha * fade;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(mx - uy * H * 0.2, my + ux * H * 0.2);
    ctx.lineTo(mx + ux * L * 0.6 - uy * H, my + uy * L * 0.6 + ux * H);
    ctx.lineTo(mx + ux * L, my + uy * L);
    ctx.lineTo(mx + ux * L * 0.6 + uy * H, my + uy * L * 0.6 - ux * H);
    ctx.lineTo(mx + uy * H * 0.2, my - ux * H * 0.2);
    ctx.closePath();
    ctx.fill();
  }
  if (w.look === 'blast') {
    // 밀어내는 파면: 닿는 거리까지 나가는 흰 호
    ctx.globalAlpha = 0.9 * (1 - k);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4 * (1 - k) + 1;
    ctx.beginPath();
    ctx.arc(w.x, w.y, w.reach * (0.5 + 0.5 * k), w.angle - w.half, w.angle + w.half);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** 한순간 긋는 굵은 줄: 병과 색 바깥과 흰 심. 꼬리부터 가늘어지며 사라진다 */
function drawBolt(ctx: CanvasRenderingContext2D, b: Bolt): void {
  const f = 1 - progress(b);
  ctx.beginPath();
  ctx.moveTo(b.x0, b.y0);
  ctx.lineTo(b.x1, b.y1);
  ctx.strokeStyle = `rgba(5, 8, 12, ${(0.5 * f).toFixed(2)})`;
  ctx.lineWidth = b.width * f + 4;
  ctx.stroke();
  ctx.strokeStyle = `rgba(${b.rgb}, ${Math.min(1, f * 1.4).toFixed(2)})`;
  ctx.lineWidth = b.width * f + 1;
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, f * 1.8).toFixed(2)})`;
  ctx.lineWidth = Math.max(1.5, b.width * 0.35 * f);
  ctx.stroke();
}

/** 로켓의 굵은 연기 꼬리: 머리 쪽이 굵고 짙다 (그라데이션 없이 세 토막) */
function drawRocketTail(ctx: CanvasRenderingContext2D, pr: Projectile, from: Flight): void {
  // 일제 포격의 로켓은 쏜 자리까지 꼬리가 이어진다
  const len = Math.min(from.volley ? 520 : 170, Math.hypot(pr.x - from.x, pr.y - from.y));
  if (len < 8) return;
  const sp = Math.hypot(pr.vx, pr.vy) || 1;
  const ux = pr.vx / sp;
  const uy = pr.vy / sp;
  for (const [a, b, w, alpha] of [[1, 0.6, 6, 0.24], [0.6, 0.28, 10, 0.4], [0.28, 0.06, 13, 0.58]] as const) {
    ctx.strokeStyle = `rgba(176, 170, 158, ${alpha})`;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(pr.x - ux * len * a, pr.y - uy * len * a);
    ctx.lineTo(pr.x - ux * len * b, pr.y - uy * len * b);
    ctx.stroke();
  }
  ctx.strokeStyle = '#ffd9a0';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(pr.x - ux * 16, pr.y - uy * 16);
  ctx.lineTo(pr.x - ux * 4, pr.y - uy * 4);
  ctx.stroke();
}

/**
 * 유도탄과 벌집·포탑 로켓: 지나온 길을 따라 휘는 가는 연기 줄과 픽셀 몸.
 * 유도탄은 길고 굵은 흰 몸에 분홍 머리이고 쫓는 적 위에 마름모가 뜬다. 작은 로켓은 짧은 분홍 몸뿐이다
 */
function drawMissile(ctx: CanvasRenderingContext2D, pr: Projectile, from: Flight, state: RunState | null, still: boolean): void {
  const big = pr.act === 'guided';
  const p = from.path;
  if (p.length >= 2) {
    for (const [w, color] of big ? ([[6, 'rgba(176, 170, 158, 0.4)'], [2, 'rgba(255, 255, 255, 0.85)']] as const) : ([[3, 'rgba(176, 170, 158, 0.4)'], [1.5, `rgba(${RGB.rocketeer}, 0.8)`]] as const)) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
      ctx.lineTo(pr.x, pr.y);
      ctx.stroke();
    }
  }
  const sp = Math.hypot(pr.vx, pr.vy) || 1;
  const [ux, uy] = [pr.vx / sp, pr.vy / sp];
  const len = big ? 6 : 3;
  const thick = big ? PX * 2 : PX;
  for (const [pad, fill] of [[PX, INK], [0, big ? '#eef3f8' : HEX.rocketeer]] as const) {
    ctx.fillStyle = fill;
    for (let i = -len; i <= 0; i++) ctx.fillRect(snapPx(pr.x + ux * i * PX - thick / 2) - pad, snapPx(pr.y + uy * i * PX - thick / 2) - pad, thick + pad * 2, thick + pad * 2);
  }
  // 머리와 불꽃
  ctx.fillStyle = big ? HEX.rocketeer : '#ffffff';
  ctx.fillRect(snapPx(pr.x + ux * PX - thick / 2), snapPx(pr.y + uy * PX - thick / 2), thick, thick);
  const flick = still || !state ? 0 : Math.floor(state.time * 30) % 2;
  ctx.fillStyle = '#ffe7b0';
  ctx.fillRect(snapPx(pr.x - ux * (len + 2 + flick) * PX - thick / 2), snapPx(pr.y - uy * (len + 2 + flick) * PX - thick / 2), thick, thick);
  if (!big || !pr.homing || !state) return;
  const e = state.enemies.find((o) => o.id === pr.homing!.id && o.alive);
  if (!e) return;
  // 쫓기는 적 머리 위의 분홍 마름모
  const [x, y] = [snapPx(e.x), snapPx(e.y - e.radius - 12)];
  ctx.fillStyle = INK;
  ctx.fillRect(x - PX * 3, y - PX, PX * 6, PX * 2);
  ctx.fillRect(x - PX, y - PX * 3, PX * 2, PX * 6);
  ctx.fillRect(x - PX * 2, y - PX * 2, PX * 4, PX * 4);
  ctx.fillStyle = HEX.rocketeer;
  ctx.fillRect(x - PX * 2, y - PX / 2, PX * 4, PX);
  ctx.fillRect(x - PX / 2, y - PX * 2, PX, PX * 4);
  ctx.fillRect(x - PX, y - PX, PX * 2, PX * 2);
}

/** 유탄: 바닥의 그림자, 포물선으로 솟은 몸, 떨어질 자리의 풀빛 꺾쇠. 섬광 유탄은 흰 띠, 열압력탄은 주황 띠 */
function drawLob(ctx: CanvasRenderingContext2D, pr: Projectile, from: Flight): void {
  const k = Math.min(1, Math.max(0, 1 - pr.travelLeft / from.total));
  const h = Math.sin(k * Math.PI) * Math.min(64, from.total * 0.28);
  const sp = Math.hypot(pr.vx, pr.vy) || 1;
  const [tx, ty] = [pr.x + (pr.vx / sp) * pr.travelLeft, pr.y + (pr.vy / sp) * pr.travelLeft];
  const r = Math.max(14, (pr.explode?.radius ?? 40) * 0.5);
  ctx.globalAlpha = 0.45 + 0.5 * k;
  corners(ctx, tx, ty, r * (1.25 - 0.25 * k), r * (1.25 - 0.25 * k) * 0.8, PX * 3, pr.explode?.flash ? '#ffffff' : HEX.infantry);
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = '#05080c';
  ctx.fillRect(snapPx(pr.x) - PX * 2, snapPx(pr.y) - PX, PX * 4, PX * 2);
  ctx.globalAlpha = 1;
  // 지나온 길의 점 둘
  ctx.fillStyle = 'rgba(200, 212, 106, 0.6)';
  for (let j = 1; j <= 2; j++) {
    const q = Math.max(0, k - j * 0.06);
    const back = (k - q) * from.total;
    ctx.fillRect(snapPx(pr.x - (pr.vx / sp) * back), snapPx(pr.y - (pr.vy / sp) * back - Math.sin(q * Math.PI) * Math.min(64, from.total * 0.28)), PX, PX);
  }
  drawShell(ctx, pr.x, pr.y - h);
  const band = pr.explode?.flash ? '#ffffff' : pr.explode?.rocket?.fire ? '#ff9a3a' : null;
  if (band) {
    ctx.fillStyle = band;
    ctx.fillRect(snapPx(pr.x) - PX, snapPx(pr.y - h), PX * 2, PX);
  }
}

/** 정밀 사격: 화면을 가로지르는 가는 흰 줄과 표적으로 조여드는 십자. 표적 지정과 수호는 점선 */
function drawLine(ctx: CanvasRenderingContext2D, l: Line): void {
  const k = progress(l);
  const f = 1 - k;
  if (l.dashed) {
    const len = Math.hypot(l.x1 - l.x0, l.y1 - l.y0) || 1;
    const ux = (l.x1 - l.x0) / len;
    const uy = (l.y1 - l.y0) / len;
    const reach = Math.min(1, k * 3) * len;
    ctx.globalAlpha = Math.min(1, f * 2);
    for (let d = 26; d < reach - l.r; d += 14) {
      const x = snapPx(l.x0 + ux * d);
      const y = snapPx(l.y0 + uy * d);
      ctx.fillStyle = INK;
      ctx.fillRect(x - PX, y - PX, PX * 3, PX * 3);
      ctx.fillStyle = l.color ?? '#eaffee';
      ctx.fillRect(x - PX / 2, y - PX / 2, PX * 2, PX * 2);
    }
    ctx.globalAlpha = 1;
    return;
  }
  ctx.strokeStyle = `rgba(${RGB.sniper}, ${(0.45 * f).toFixed(2)})`;
  ctx.lineWidth = 11 * f + 1;
  ctx.beginPath();
  ctx.moveTo(l.x0, l.y0);
  ctx.lineTo(l.x1, l.y1);
  ctx.stroke();
  ctx.strokeStyle = `rgba(255, 255, 255, ${Math.min(1, f * 1.6).toFixed(2)})`;
  ctx.lineWidth = 3 * f + 1;
  ctx.stroke();
  // 표적의 짧은 십자: 네 토막이 바깥에서 조여든다
  const gap = l.r + 5 + f * 12;
  const arm = 9;
  const x = snapPx(l.tx);
  const y = snapPx(l.ty);
  ctx.globalAlpha = Math.min(1, f * 2.2);
  for (const [c, m] of [[INK, PX], ['#ffffff', 0]] as const) {
    ctx.fillStyle = c;
    ctx.fillRect(x - gap - arm - m, y - PX / 2 - m, arm + m * 2, PX + m * 2);
    ctx.fillRect(x + gap - m, y - PX / 2 - m, arm + m * 2, PX + m * 2);
    ctx.fillRect(x - PX / 2 - m, y - gap - arm - m, PX + m * 2, arm + m * 2);
    ctx.fillRect(x - PX / 2 - m, y + gap - m, PX + m * 2, arm + m * 2);
  }
  ctx.globalAlpha = 1;
}

/** 두 번째 로켓이 향하는 곳: 네 모서리 꺾쇠가 조여들고 가운데에 점 둘 (적의 둥근 예고와 모양이 다르다) */
function drawBracket(ctx: CanvasRenderingContext2D, b: Spot): void {
  const k = progress(b);
  const d = b.r * (0.62 + Math.max(0, 0.3 - k) * 0.8);
  ctx.globalAlpha = Math.min(1, (1 - k) * 4) * 0.95;
  corners(ctx, b.x, b.y, d, d * 0.8, Math.max(PX * 4, b.r * 0.28), WHITE);
  ctx.fillStyle = HEX.rocketeer;
  ctx.fillRect(snapPx(b.x) - PX * 3, snapPx(b.y) - PX, PX * 2, PX * 2);
  ctx.fillRect(snapPx(b.x) + PX, snapPx(b.y) - PX, PX * 2, PX * 2);
  ctx.globalAlpha = 1;
}

/** 거치 사격과 요새: 발 앞에 벌린 양각대 두 다리와 눌린 자국 */
function drawBipod(ctx: CanvasRenderingContext2D, s: Soldier): void {
  const f = Math.hypot(s.faceX, s.faceY) || 1;
  const ux = s.faceX / f;
  const uy = s.faceY / f;
  const bx = s.x + ux * (s.radius + 6);
  const by = s.y + s.radius * 0.6 + uy * (s.radius + 6) * 0.7;
  // 눌린 자국: 발 앞의 모래색 판
  ctx.fillStyle = `rgba(${RGB.heavy}, 0.28)`;
  ctx.beginPath();
  ctx.ellipse(bx + ux * 6, by + uy * 4, 17, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  for (const [color, w] of [[INK, 6], ['#e3e7ee', 3]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    for (const side of [-1, 1]) {
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + ux * 11 - uy * side * 14, by + uy * 8 + ux * side * 11);
    }
    ctx.stroke();
  }
  ctx.fillStyle = HEX.heavy;
  for (const side of [-1, 1]) ctx.fillRect(snapPx(bx + ux * 11 - uy * side * 14) - PX * 1.5, snapPx(by + uy * 8 + ux * side * 11) - PX, PX * 3, PX * 2);
}

/** 전방위 사격: 바닥의 옅은 면(edge = false), 그리고 무리 위의 점선 원과 지금 총구가 향하는 쪽으로 도는 밝은 쐐기 */
function drawRingFire(ctx: CanvasRenderingContext2D, s: Soldier, c: { radius: number }, now: number, edge: boolean): void {
  if (!edge) {
    ctx.fillStyle = `rgba(${RGB.heavy}, 0.1)`;
    ctx.beginPath();
    ctx.arc(s.x, s.y, c.radius, 0, TAU);
    ctx.fill();
    return;
  }
  // 지나온 쪽은 옅게, 지금 쏘는 쪽은 밝게
  for (const [back, alpha] of [[0.9, 0.1], [0.45, 0.16], [0.14, 0.3]] as const) {
    ctx.fillStyle = `rgba(255, 244, 214, ${alpha})`;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.arc(s.x, s.y, c.radius, now - back, now + 0.05);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = `rgba(${RGB.heavy}, 0.7)`;
  const n = Math.round(c.radius / 4);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU;
    ctx.fillRect(snapPx(s.x + Math.cos(a) * c.radius), snapPx(s.y + Math.sin(a) * c.radius), PX * 2, PX);
  }
}

/** 감시 구역: 분대 둘레를 천천히 도는 연두 점선 원과 네 눈금. 끝나기 전에 깜박인다 */
function drawWatch(ctx: CanvasRenderingContext2D, x: number, y: number, z: Zone, at: number): void {
  if (z.life < 1 && Math.floor(z.life * 8) % 2 === 0) return;
  const grow = Math.min(1, (z.max - z.life) / 0.25);
  const r = z.radius * (0.6 + 0.4 * grow);
  ctx.fillStyle = `rgba(${RGB.sniper}, 0.75)`;
  const n = Math.round(r / 5);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU + at * 0.2;
    ctx.fillRect(snapPx(x + Math.cos(a) * r), snapPx(y + Math.sin(a) * r), PX * 2, PX);
  }
  for (let k = 0; k < 4; k++) {
    const [cx, cy] = [Math.cos((k / 4) * TAU), Math.sin((k / 4) * TAU)];
    const [px, py] = [snapPx(x + cx * (r - 9)), snapPx(y + cy * (r - 9))];
    ctx.fillStyle = INK;
    ctx.fillRect(px - (cx ? 9 : PX * 1.5), py - (cy ? 9 : PX * 1.5), cx ? 18 : PX * 3, cy ? 18 : PX * 3);
    ctx.fillStyle = '#eaffee';
    ctx.fillRect(px - (cx ? 8 : PX / 2), py - (cy ? 8 : PX / 2), cx ? 16 : PX, cy ? 16 : PX);
  }
}

/** 사선 엄호: 지키는 동료 둘레의 모래색 점선 원 */
function drawCoverRing(ctx: CanvasRenderingContext2D, o: Soldier, l: Link, at: number): void {
  if (l.life < 1 && Math.floor(l.life * 8) % 2 === 0) return;
  ctx.fillStyle = `rgba(${RGB.heavy}, 0.7)`;
  const n = Math.round(l.radius / 5);
  for (let k = 0; k < n; k++) {
    const a = (k / n) * TAU - at * 0.25;
    ctx.fillRect(snapPx(o.x + Math.cos(a) * l.radius), snapPx(o.y + Math.sin(a) * l.radius), PX * 2, PX);
  }
}

/** 사선 엄호: 기관총병에게서 동료 쪽으로 흘러가는 모래색 점선 */
function drawCoverLink(ctx: CanvasRenderingContext2D, s: Soldier, o: Soldier, at: number): void {
  const [dx, dy] = [o.x - s.x, o.y - s.y];
  const len = Math.hypot(dx, dy) || 1;
  for (let d = 22 + ((at * 60) % 14); d < len - o.radius - 4; d += 14) {
    const [x, y] = [snapPx(s.x + (dx / len) * d), snapPx(s.y + (dy / len) * d)];
    ctx.fillStyle = INK;
    ctx.fillRect(x - PX, y - PX, PX * 3, PX * 3);
    ctx.fillStyle = HEX.heavy;
    ctx.fillRect(x - PX / 2, y - PX / 2, PX * 2, PX * 2);
  }
}

/** 숨 멎기: 발밑의 가는 겹테 (움직이지 않는다) */
function drawCalmFeet(ctx: CanvasRenderingContext2D, s: Soldier): void {
  const y = s.y + s.radius * 0.6;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(234, 255, 238, 0.85)';
  ctx.beginPath();
  ctx.ellipse(s.x, y, s.radius + 8, (s.radius + 8) * 0.55, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = `rgba(${RGB.sniper}, 0.6)`;
  ctx.beginPath();
  ctx.ellipse(s.x, y, s.radius + 13, (s.radius + 13) * 0.55, 0, 0, TAU);
  ctx.stroke();
}

/** 숨 멎기: 머리 위의 조준 눈금. 처음에 바깥에서 조여들고 끝날 때 옅어진다 */
function drawScope(ctx: CanvasRenderingContext2D, s: Soldier, k: number): void {
  const [x, y] = [snapPx(s.x), snapPx(s.y - s.radius - 22)];
  const gap = PX * 2 + Math.max(0, 1 - k * 6) * 10;
  ctx.globalAlpha = k > 0.85 ? (1 - k) / 0.15 : 1;
  for (const [c, m] of [[INK, PX / 2], ['#eaffee', 0]] as const) {
    ctx.fillStyle = c;
    ctx.fillRect(x - gap - PX * 4 - m, y - PX / 2 - m, PX * 4 + m * 2, PX + m * 2);
    ctx.fillRect(x + gap - m, y - PX / 2 - m, PX * 4 + m * 2, PX + m * 2);
    ctx.fillRect(x - PX / 2 - m, y - gap - PX * 4 - m, PX + m * 2, PX * 4 + m * 2);
    ctx.fillRect(x - PX / 2 - m, y + gap - m, PX + m * 2, PX * 4 + m * 2);
  }
  ctx.fillStyle = HEX.sniper;
  ctx.fillRect(x - PX / 2, y - PX / 2, PX, PX);
  ctx.globalAlpha = 1;
}

/** 탄띠 급탄: 어깨에서 머리 위로 넘어가는 놋쇠 고리 다섯 */
function drawBelt(ctx: CanvasRenderingContext2D, s: Soldier, k: number): void {
  ctx.globalAlpha = Math.min(1, (1 - k) * 3);
  for (let i = 0; i < 5; i++) {
    const q = Math.min(1, Math.max(0, k * 1.6 - i * 0.08));
    const a = Math.PI * (1 - q);
    const [x, y] = [snapPx(s.x + Math.cos(a) * (s.radius + 4)), snapPx(s.y - s.radius - 4 - Math.sin(a) * 12)];
    ctx.fillStyle = INK;
    ctx.fillRect(x - PX, y - PX, PX * 3, PX * 3);
    ctx.fillStyle = i % 2 ? '#fff0c2' : '#d9a441';
    ctx.fillRect(x - PX / 2, y - PX / 2, PX * 2, PX * 2);
  }
  ctx.globalAlpha = 1;
}

/** 상공 강습탄을 쏘아 올렸다: 머리 위로 솟아 화면 밖으로 나가는 불줄기 */
function drawRise(ctx: CanvasRenderingContext2D, r: Spot): void {
  const k = progress(r);
  const head = r.y - k * k * 520;
  const tail = r.y - Math.max(0, k - 0.35) * 420;
  ctx.lineCap = 'butt';
  for (const [w, color] of [[8, 'rgba(176, 170, 158, 0.4)'], [4, `rgba(${RGB.rocketeer}, 0.85)`], [1.5, '#ffffff']] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.globalAlpha = Math.min(1, (1 - k) * 3);
    ctx.beginPath();
    ctx.moveTo(r.x, tail);
    ctx.lineTo(r.x, head);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** 조명탄: 포물선으로 날아가는 흰 불씨와 뒤따르는 점 셋 */
function drawArc(ctx: CanvasRenderingContext2D, a: Arc): void {
  const k = progress(a);
  for (let j = 3; j >= 0; j--) {
    const q = Math.max(0, k - j * 0.07);
    const [x, y] = [snapPx(a.x0 + (a.x1 - a.x0) * q), snapPx(a.y0 + (a.y1 - a.y0) * q - Math.sin(q * Math.PI) * 70)];
    if (j === 0) {
      ctx.fillStyle = INK;
      ctx.fillRect(x - PX * 2, y - PX * 2, PX * 4, PX * 4);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - PX, y - PX, PX * 2, PX * 2);
    } else {
      ctx.fillStyle = `rgba(214, 255, 224, ${(0.8 - j * 0.2).toFixed(2)})`;
      ctx.fillRect(x - PX / 2, y - PX / 2, PX, PX);
    }
  }
}

/** 버티기: 몸을 죄는 네 꺾쇠와 흰 테. 무적이 끝날 때까지 남고, 끝나기 전에 깜박인다 */
function drawBrace(ctx: CanvasRenderingContext2D, s: Soldier, k: number, at: number, still: boolean): void {
  if (k > 0.8 && Math.floor(at * 10) % 2 === 0) return;
  const grip = Math.max(0, 1 - k * 8); // 처음에 바깥에서 조여든다
  const rx = s.radius + 8 + grip * 16;
  const ry = s.radius + 11 + grip * 16;
  const pulse = still ? 0 : Math.round(Math.sin(at * 14) * 1);
  ctx.strokeStyle = k < 0.12 ? '#ffffff' : `rgba(${RGB.assault}, 0.9)`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(s.x, s.y - 2, rx - 3 + pulse, ry - 3 + pulse, 0, 0, Math.PI * 2);
  ctx.stroke();
  corners(ctx, s.x, s.y - 2, rx, ry, PX * 4, '#ffffff');
}

/** 보호막이 걸리는 순간: 발밑에서 양옆으로 올라가 머리 위에서 닫히는 막. grow = 겹의 바깥 여유 */
function drawWrap(ctx: CanvasRenderingContext2D, s: Soldier, k: number, grow: number): void {
  if (k <= 0) return;
  const big = s.mech ? 1.7 : 1;
  const rx = (s.radius + 7) * big + grow;
  const ry = (s.radius + 10) * big + grow;
  const sweep = Math.min(1, k * 1.8) * Math.PI;
  const fade = k < 0.75 ? 1 : (1 - k) * 4;
  for (const [color, w] of [[`rgba(${RGB.support}, ${(0.45 * fade).toFixed(2)})`, 5], [`rgba(255, 255, 255, ${(0.95 * fade).toFixed(2)})`, 2]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.ellipse(s.x, s.y - 2, rx, ry, 0, Math.PI / 2, Math.PI / 2 + sweep);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(s.x, s.y - 2, rx, ry, 0, Math.PI / 2 - sweep, Math.PI / 2);
    ctx.stroke();
  }
}

/** 쓰러진 대원에게 내려오는 빛: 위에서 내려온 기둥이 닿으면 십자가 솟는다 */
function drawLight(ctx: CanvasRenderingContext2D, s: Soldier, k: number): void {
  const fall = Math.min(1, k * 3.5);
  const fade = k < 0.45 ? 1 : Math.max(0, 1 - (k - 0.45) / 0.55);
  const top = s.y - 170;
  const bottom = top + (s.y + 4 - top) * fall;
  for (const [w, alpha] of [[30, 0.1], [16, 0.2], [4, 0.75]] as const) {
    ctx.fillStyle = `rgba(214, 236, 255, ${(alpha * fade).toFixed(2)})`;
    ctx.fillRect(snapPx(s.x - w / 2), top, w, bottom - top);
  }
  if (fall < 1) return;
  ctx.globalAlpha = fade;
  pixelCross(ctx, s.x, s.y - s.radius - 14 - k * 14, PX * 4, WHITE);
  ctx.globalAlpha = 1;
}

let active: ClassFx | null = null;

/** 지금 그리는 전장의 병과 효과 (CombatFx 가 프레임마다 알린다) */
export function setActiveClassFx(fx: ClassFx | null): void {
  active = fx;
}

/** 대원 위에 그리는 병과 효과. abilityFxView 가 연막·장막과 같은 층에서 부른다 */
export function drawClassFxOver(ctx: CanvasRenderingContext2D, state: RunState, at: number): void {
  active?.drawOver(ctx, state, at);
}

/**
 * 일제 포격이 지나간 줄기: 쏜 자리에서 터진 자리까지 남는 연기와, 처음 잠깐 달아오른 심지.
 * 색마다 한 경로로 모아 긋는다 (그라데이션 없이 굵기와 투명도 두 단)
 */
function drawWakes(ctx: CanvasRenderingContext2D, wakes: readonly Wake[]): void {
  ctx.lineCap = 'butt';
  for (const [w, alpha, hot] of [[11, 0.3, false], [5, 0.5, false], [2, 0.95, true]] as const) {
    for (const k of wakes) {
      const f = k.life / k.max;
      // 심지는 처음 0.35초만 밝고, 연기는 천천히 옅어진다
      const a = hot ? Math.max(0, (f - 0.8) / 0.2) : Math.min(1, f * 1.6);
      if (a <= 0.02) continue;
      // 쏜 대원의 몸은 가리지 않게 조금 떨어진 데서 시작한다
      const dx = k.x1 - k.x0;
      const dy = k.y1 - k.y0;
      const d = Math.hypot(dx, dy) || 1;
      const s = Math.min(0.5, 22 / d);
      // 연기는 시간이 갈수록 옆으로 밀려 휜다 (심지는 곧다)
      const side = hot ? 0 : k.bow * (0.25 + 0.75 * (1 - f)) * Math.min(70, d * 0.22);
      ctx.strokeStyle = hot ? `rgba(255, 233, 184, ${(alpha * a).toFixed(2)})` : `rgba(176, 170, 158, ${(alpha * a).toFixed(2)})`;
      ctx.lineWidth = hot ? w : w + (1 - f) * 5;
      ctx.beginPath();
      ctx.moveTo(k.x0 + dx * s, k.y0 + dy * s);
      ctx.quadraticCurveTo(k.x0 + dx * 0.5 - (dy / d) * side * 2, k.y0 + dy * 0.5 + (dx / d) * side * 2, k.x1, k.y1);
      ctx.stroke();
    }
  }
}
