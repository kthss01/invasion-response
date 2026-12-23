// 사주경계 자세 그리기 (결정 30, 02-squad-system.md 11.2). squadView 가 대원을 그릴 때 이 모듈의 자세를 쓴다.
// 자세 계산은 squadPose.ts(순수 함수), 런 상태 읽기는 squadPoseInput.ts. 여기서는 추적기를 들고
// 몸 방향·걸음·무릎 쏴·총 자세 보정값을 내고, 경계 부채꼴·"접촉!" 말풍선·분대장 수신호를 그린다.
// 모든 표시는 장식이며 판정과 무관하다.
import { headRise } from './enhanced/mechView';
import { AGENT_SHEET, CLASS_COLORS, PIXEL } from '../content/visuals';
import type { RunState } from '../simulation/state';
import { SquadPoseTracker, wrapAngle, POSE, type SoldierPose } from './squadPose';
import { buildPoseInputs, moveAngleOf } from './squadPoseInput';
import type { Grid } from './sprites';
import type { SoldierDrawState } from './squadView';

const PX = PIXEL.wuPerPx;
const FONT = "'Cascadia Mono', 'D2Coding', Consolas, monospace";
const GUARD_FAN_KEY = 'survivors-lab.guardFan';

/** 분대 자세 추적기 (화면에 하나) */
export const squadPoses = new SquadPoseTracker();

// 검증용 노출 (개발·E2E 빌드에서만): window.__slPoses.get(id), setGuardFan(on)
if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
  (globalThis as unknown as { __slPoses: unknown }).__slPoses = { get: (id: string) => squadPoses.get(id), setGuardFan: (on: boolean) => setGuardFan(on) };
}

let guardFan = readGuardFan();

function readGuardFan(): boolean {
  try {
    return globalThis.localStorage?.getItem(GUARD_FAN_KEY) !== 'off';
  } catch {
    return true;
  }
}

/** 경계 부채꼴 표시 켜기/끄기 (설정). 기본 켬 */
export function setGuardFan(on: boolean): void {
  guardFan = on;
  try {
    globalThis.localStorage?.setItem(GUARD_FAN_KEY, on ? 'on' : 'off');
  } catch {
    // 저장소를 쓸 수 없으면 이번 실행에만 적용
  }
}

export function guardFanEnabled(): boolean {
  return guardFan;
}

/** 프레임마다 한 번: 표시 상태와 런 상태로 자세를 갱신한다. time = 애니메이션 시간(시뮬레이션 시간) */
export function updateSquadPoses(members: readonly SoldierDrawState[], state: RunState | null, time: number): void {
  squadPoses.update(buildPoseInputs(members, state), time, moveAngleOf(members, state));
}

export function poseOf(s: SoldierDrawState): SoldierPose | undefined {
  return s.life === 'active' ? squadPoses.get(s.id) : undefined;
}

/** 서 있는 대원 그리기 보정값 */
export interface StandingAdjust {
  /** 몸(머리) 방향 */
  faceX: number;
  faceY: number;
  /** 총 방향 (라디안) */
  weaponAngle: number;
  /** 총 위치 보정 (wu): 낮춰 들면 아래로, 견착하면 앞으로 */
  weaponDX: number;
  weaponDY: number;
  /** 걸음 프레임 속도 배율 (0 = 정지 프레임) */
  walkRate: number;
  kneel: boolean;
}

/** 총을 낮춰 들 때 총구를 땅 쪽으로 기울이는 각도 */
const LOW_TILT = 0.35;
/** 정지 경계에서 위쪽을 볼 때 총의 최대 올림 각 */
const READY_RISE = 0.75;

export function standingAdjust(s: SoldierDrawState, pose: SoldierPose | undefined): StandingAdjust | null {
  if (!pose) return null;
  const a = pose.lookAngle;
  let weaponAngle = a;
  let dx = 0;
  let dy = 0;
  if (pose.hold === 'low') {
    // 화면 아래(π/2) 쪽으로 기울인다: 총구가 땅을 향한 경계 자세
    // 위쪽을 볼 때는 총을 치켜들지 않고 가슴 앞에 비스듬히 낮춰 든다(포트 암스)
    if (Math.sin(a) < -0.3) weaponAngle = Math.cos(a) >= 0 ? LOW_TILT : Math.PI - LOW_TILT;
    else {
      const toDown = wrapAngle(Math.PI / 2 - a);
      weaponAngle = a + Math.sign(toDown) * Math.min(Math.abs(toDown), LOW_TILT);
    }
    dy = PX;
  } else if (pose.hold === 'ready' && Math.sin(a) < -0.6) {
    // 정지 경계 중 위쪽: 총을 수직으로 세우지 않고 대각선 위로 겨눈다
    weaponAngle = Math.cos(a) >= 0 ? -READY_RISE : Math.PI + READY_RISE;
  } else if (pose.hold === 'aim') {
    // 견착: 총을 앞으로 내민다 (쏠 때는 반동으로 살짝 당긴다)
    const push = s.firing ? 0 : PX;
    dx = Math.cos(a) * push;
    dy = Math.sin(a) * push;
  }
  if (pose.stance === 'kneel') dy += PX * 2;
  return {
    faceX: Math.cos(a),
    faceY: Math.sin(a),
    weaponAngle,
    weaponDX: dx,
    weaponDY: dy,
    walkRate: pose.walkRate,
    kneel: pose.stance === 'kneel',
  };
}

function snap(v: number): number {
  return Math.round(v / PX) * PX;
}

/** 무릎 쏴 몸: 다리(아래 4px)를 잘라 몸을 내리고, 앞쪽에 접은 무릎 한 칸을 그린다 */
export function drawKneelingCell(
  ctx: CanvasRenderingContext2D,
  g: Grid,
  col: number,
  row: number,
  x: number,
  y: number,
  scale: number,
  shade: string,
  faceX: number,
): void {
  const cut = 4;
  const p = g.wu * scale;
  const size = g.cell * p;
  const left = snap(x) - size / 2;
  const top = snap(y) - size / 2 + cut * p * 0.75;
  const h = g.cell - cut;
  ctx.drawImage(g.canvas, col * g.cell, row * g.cell, g.cell, h, left, top, size, h * p);
  // 접은 무릎: 바라보는 쪽 발치에 외곽선 있는 짧은 블록
  const kx = snap(x + (faceX >= 0 ? 1 : -1) * p * 2.5);
  const ky = snap(top + h * p - p);
  ctx.fillStyle = '#000000';
  ctx.fillRect(kx - p * 1.5, ky - p * 0.5, p * 3, p * 2);
  ctx.fillStyle = shade;
  ctx.fillRect(kx - p, ky, p * 2, p);
}

/** 바닥 층: 아주 옅은 경계 부채꼴 (조준 중이 아닌 활동 대원만) */
export function drawGuardFans(ctx: CanvasRenderingContext2D, members: readonly SoldierDrawState[]): void {
  if (!guardFan) return;
  const half = POSE.scanAmplitude + 10 * (Math.PI / 180);
  const r = 74;
  for (const s of members) {
    const pose = poseOf(s);
    if (!pose || pose.hold === 'aim' || s.carrying) continue;
    const c = CLASS_COLORS[s.classId].accent;
    const g = ctx.createRadialGradient(s.x, s.y, 8, s.x, s.y, r);
    g.addColorStop(0, hexAlpha(c, 0.13));
    g.addColorStop(1, hexAlpha(c, 0));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.arc(s.x, s.y, r, pose.zoneAngle - half, pose.zoneAngle + half);
    ctx.closePath();
    ctx.fill();
  }
}

function hexAlpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** 위 층: "접촉!" 말풍선, 분대장 수신호 */
export function drawPoseOverlay(ctx: CanvasRenderingContext2D, members: readonly SoldierDrawState[]): void {
  for (const s of members) {
    const pose = poseOf(s);
    if (!pose) continue;
    if (pose.handSignal && !s.mech) drawHandSignal(ctx, s, pose);
    if (pose.contact > 0) drawContactBubble(ctx, s, pose.contact);
  }
}

/** 분대장 수신호: 총을 들지 않은 쪽 팔을 머리 위로 든다 (주먹 = 정지/집결) */
function drawHandSignal(ctx: CanvasRenderingContext2D, s: SoldierDrawState, pose: SoldierPose): void {
  const c = CLASS_COLORS[s.classId];
  const side = Math.cos(pose.lookAngle) >= 0 ? -1 : 1; // 총 반대쪽
  const p = PX;
  const x = snap(s.x + side * s.radius * 0.55);
  const top = snap(s.y - s.radius - p * 5);
  const bottom = snap(s.y - s.radius * 0.35);
  ctx.fillStyle = '#000000';
  ctx.fillRect(x - p * 1.5, top - p * 1.5, p * 3, bottom - top + p * 2);
  ctx.fillStyle = c.main;
  ctx.fillRect(x - p / 2, top + p, p, bottom - top - p);
  // 주먹
  ctx.fillStyle = '#f2c9a0';
  ctx.fillRect(x - p, top - p, p * 2, p * 2);
}

/** "접촉!" 말풍선: 튀어 올랐다가 위로 떠오르며 사라진다 (장전 말풍선과 같은 흰 바탕, 빨간 글자) */
function drawContactBubble(ctx: CanvasRenderingContext2D, s: SoldierDrawState, left: number): void {
  const age = 1 - left; // 0 → 1
  const pop = age < 0.12 ? 0.6 + (age / 0.12) * 0.5 : age < 0.2 ? 1.1 - ((age - 0.12) / 0.08) * 0.1 : 1;
  const alpha = left < 0.25 ? left / 0.25 : 1;
  // 외친 대원 머리 위 (HP 막대·분대장 표식보다 위), 떠오르며 사라진다
  const bx = s.x;
  // 장전 중이면 장전 외침(tactical/reloadShout.ts, 같은 높이)과 겹치지 않게 한 칸 위로
  const lift = s.reload !== null && s.reload !== undefined ? 20 : 0;
  const by = s.y - headRise(s) - 26 - lift - age * 6;
  const text = '접촉!';
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(snap(bx), snap(by));
  ctx.scale(pop, pop);
  ctx.font = `bold 11px ${FONT}`;
  const tw = Math.ceil(ctx.measureText(text).width);
  const w = tw + 10;
  const h = 16;
  ctx.fillStyle = '#000000';
  ctx.fillRect(-w / 2 - 2, -h / 2 - 2, w + 4, h + 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  // 꼬리 (아래 가운데, 대원 쪽)
  ctx.fillStyle = '#000000';
  ctx.fillRect(-PX * 2, h / 2, PX * 4, PX * 3);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-PX, h / 2, PX * 2, PX * 2);
  ctx.fillStyle = '#e0303f';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

/** 걸음 프레임: 경계 걸음은 보폭이 짧아 프레임이 느리다 */
export function walkFrame(time: number, rate: number, seed: number): number {
  if (rate <= 0) return 0;
  return Math.floor(time * AGENT_SHEET.framesPerSecond * rate + seed * 0.13) % AGENT_SHEET.frames;
}
