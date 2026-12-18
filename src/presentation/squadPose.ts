// 사주경계 이동 애니메이션 (결정 30, docs/design/02-squad-system.md 11.2) — 표현층 전용 계산.
// 대형 칸마다 경계 구역을 주고, 조준하지 않는 대원은 이동 중에도 자기 구역을 천천히 훑는다(게걸음).
// 시뮬레이션 상태를 바꾸지 않으며, 시뮬레이션의 실제 조준·사격과 별개다(결정성 유지).
// 조준 중에는 시뮬레이션이 정한 방향(대원 face)을 그대로 쓴다.
// 수치는 모두 [제안 기본값]이며 사용자 확인 후 다듬는다.

/** 경계 구역 (분대 진행 방향 기준). 오른쪽 = 진행 방향에서 시계 방향(화면 y 아래 기준) */
export type GuardZone = 'front' | 'frontLeft' | 'frontRight' | 'left' | 'right' | 'rear';

/** 몸 자세: 이동(경계 걸음), 서 있음, 무릎 쏴 */
export type Stance = 'walk' | 'stand' | 'kneel';
/** 총 자세: 낮춰 듦(이동 경계), 준비(정지 경계), 견착 조준 */
export type WeaponHold = 'low' | 'ready' | 'aim';

const DEG = Math.PI / 180;

/** 애니메이션 수치 [제안 기본값] */
export const POSE = {
  /** 구역 중심 기준 훑기 폭 (±) */
  scanAmplitude: 25 * DEG,
  /** 훑기 한 번 왕복 시간(초) */
  scanPeriod: 3.4,
  /** 정지 후 무릎 쏴까지(초) */
  kneelDelay: 0.4,
  /** 시선이 목표 방향으로 도는 최대 속도(rad/s). 조준은 스냅 */
  turnRate: 7,
  /** 마지막 발사 뒤 견착 자세를 유지하는 시간(초) */
  aimHold: 0.6,
  /** "접촉!" 말풍선 표시 시간(초) */
  contactShow: 1.2,
  /** 사거리 안 적이 이 시간 이상 없었다가 다시 들어와야 새 접촉으로 본다(초) */
  contactRearm: 3,
  /** 후미 대원 뒤돌아보기 주기(초)와 지속(초) */
  lookBackPeriod: 2.6,
  lookBackDuration: 0.8,
  /** 후미 대원이 뒤돌아보지 않을 때 보는 측후방 각도(진행 방향 기준) */
  rearFlank: 125 * DEG,
  /** 분대장 수신호 지속(초)과, 수신호를 부르는 방향 전환 각도 */
  signalDuration: 0.7,
  signalTurn: 60 * DEG,
  /** 경계 걸음은 보폭이 짧다: 걸음 프레임 속도 배율 */
  walkRate: 0.75,
} as const;

/** 구역 중심 각도 (진행 방향 기준, 라디안) */
export const ZONE_CENTER: Readonly<Record<GuardZone, number>> = {
  front: 0,
  frontRight: 40 * DEG,
  frontLeft: -40 * DEG,
  right: 90 * DEG,
  left: -90 * DEG,
  rear: Math.PI,
};

/** 각도를 (-π, π] 로 */
export function wrapAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r <= -Math.PI) r += Math.PI * 2;
  else if (r > Math.PI) r -= Math.PI * 2;
  return r;
}

/** b - a 의 최단 차이 (-π, π] */
export function angleDiff(a: number, b: number): number {
  return wrapAngle(b - a);
}

/** cur 에서 target 으로 최대 maxStep 만큼 돈다 */
export function approachAngle(cur: number, target: number, maxStep: number): number {
  const d = angleDiff(cur, target);
  if (Math.abs(d) <= maxStep) return wrapAngle(target);
  return wrapAngle(cur + Math.sign(d) * maxStep);
}

/** 대형 칸의 바깥 방향 (시뮬레이션 formationOffset 과 같은 배치: 위쪽부터 시계 방향). 1명이면 null */
export function slotAngle(slot: number, count: number): number | null {
  if (count <= 1) return null;
  return wrapAngle(-Math.PI / 2 + (slot * Math.PI * 2) / count);
}

/** 진행 방향 기준 상대 각도 → 구역 */
export function classifyZone(rel: number): GuardZone {
  const r = wrapAngle(rel);
  const a = Math.abs(r);
  if (a <= 20 * DEG) return 'front';
  if (a <= 70 * DEG) return r > 0 ? 'frontRight' : 'frontLeft';
  if (a <= 135 * DEG) return r > 0 ? 'right' : 'left';
  return 'rear';
}

/**
 * 대형 칸별 경계 구역. 칸의 바깥 방향을 진행 방향 기준으로 나눈다.
 * 6명(육각, 위로 진행): 전방·전방 우·우·후미·좌·전방 좌. 4명(마름모): 전방·우·후미·좌.
 * 3명 이상인데 후미가 없으면 진행 반대쪽에 가장 가까운 대원을 후미로 둔다.
 */
export function assignGuardZones(count: number, heading: number): GuardZone[] {
  if (count <= 0) return [];
  if (count === 1) return ['front'];
  const rels: number[] = [];
  for (let i = 0; i < count; i++) rels.push(angleDiff(heading, slotAngle(i, count) ?? heading));
  const zones = rels.map(classifyZone);
  if (count >= 3 && !zones.includes('rear')) {
    let best = 0;
    for (let i = 1; i < count; i++) if (Math.abs(rels[i]) > Math.abs(rels[best])) best = i;
    zones[best] = 'rear';
  }
  return zones;
}

/** 대원 id → 위상 (0~2π). 대원마다 훑기·걸음 위상을 달리해 기계적으로 보이지 않게 한다 */
export function phaseOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0;
  return ((h >>> 0) % 1000) / 1000 * Math.PI * 2;
}

/** 훑기 오프셋: 구역 중심 ±scanAmplitude 를 사인으로 오간다 */
export function scanOffset(time: number, phase: number): number {
  return Math.sin((time / POSE.scanPeriod) * Math.PI * 2 + phase) * POSE.scanAmplitude;
}

/** 후미 대원 뒤돌아보기: 주기 앞부분 lookBackDuration 동안 true */
export function isLookingBack(time: number, phase: number): boolean {
  const t = time + (phase / (Math.PI * 2)) * POSE.lookBackPeriod;
  const m = ((t % POSE.lookBackPeriod) + POSE.lookBackPeriod) % POSE.lookBackPeriod;
  return m < POSE.lookBackDuration;
}

/** 대원 1명의 자세 입력 (표시 상태 + 런 상태에서 만든다) */
export interface PoseInput {
  id: string;
  /** 활동 대원 사이의 대형 칸 순서와 칸 수 */
  slot: number;
  slotCount: number;
  /** 업고 있으면 총을 들지 않는다 */
  carrying: boolean;
  leader: boolean;
  /** 최근(aimHold 안)에 쏜 방향. 없으면 null */
  aimAngle: number | null;
  /** 무기 사거리 안 가장 가까운 적의 방향과 거리. 없으면 null */
  threatAngle: number | null;
  threatDist: number;
}

/** 분대 단위 프레임 입력 */
export interface SquadFrame {
  /** 애니메이션 시간(초, 시뮬레이션 시간) */
  time: number;
  /** 지난 프레임 이후 시간(초). 일시정지 중이면 0 */
  dt: number;
  /** 이동 입력 방향. 정지면 null */
  moveAngle: number | null;
}

/** 대원별 기억 (프레임 사이에 이어지는 표현 상태) */
export interface PoseMemory {
  lookAngle: number;
  stillTime: number;
  contactLeft: number;
}

/** 분대 기억 */
export interface SquadMemory {
  /** 마지막 진행 방향 (정지 중에도 유지) */
  heading: number;
  moving: boolean;
  /** 사거리 안 적이 없던 시간 (접촉 재무장) */
  calmTime: number;
  signalLeft: number;
}

export interface SoldierPose {
  stance: Stance;
  hold: WeaponHold;
  /** 머리·총구 방향 (절대 각도) */
  lookAngle: number;
  zone: GuardZone;
  /** 구역 중심 (절대 각도). 경계 부채꼴 표시용 */
  zoneAngle: number;
  /** 걸음 프레임 속도 배율 (0 = 정지) */
  walkRate: number;
  /** "접촉!" 말풍선: 남은 비율 1→0, 없으면 0 */
  contact: number;
  /** 분대장 수신호 중 */
  handSignal: boolean;
  /** 후미 대원이 뒤돌아보는 중 */
  lookingBack: boolean;
}

export function initialSquadMemory(): SquadMemory {
  return { heading: -Math.PI / 2, moving: false, calmTime: POSE.contactRearm, signalLeft: 0 };
}

/**
 * 분대 기억 갱신: 진행 방향, 정지·큰 방향 전환 시 분대장 수신호, 접촉 재무장.
 * 반환 contactBy: 이번 프레임에 새 접촉이 생기면 가장 가까운 대원 id
 */
export function stepSquad(prev: SquadMemory, frame: SquadFrame, inputs: readonly PoseInput[]): { mem: SquadMemory; contactBy: string | null } {
  const mem: SquadMemory = { ...prev };
  const moving = frame.moveAngle !== null;
  let signal = false;
  if (moving) {
    if (prev.moving && Math.abs(angleDiff(prev.heading, frame.moveAngle as number)) >= POSE.signalTurn) signal = true;
    mem.heading = frame.moveAngle as number;
  } else if (prev.moving) {
    signal = true; // 멈춤 신호
  }
  mem.moving = moving;
  mem.signalLeft = signal ? POSE.signalDuration : Math.max(0, prev.signalLeft - frame.dt);

  let nearest: PoseInput | null = null;
  for (const p of inputs) {
    if (p.threatAngle === null || p.carrying) continue;
    if (!nearest || p.threatDist < nearest.threatDist) nearest = p;
  }
  let contactBy: string | null = null;
  if (nearest) {
    if (prev.calmTime >= POSE.contactRearm) contactBy = nearest.id;
    mem.calmTime = 0;
  } else {
    mem.calmTime = prev.calmTime + frame.dt;
  }
  return { mem, contactBy };
}

/** 대원 1명의 자세 계산 (순수 함수). prev 가 없으면 첫 프레임 */
export function stepSoldier(
  prev: PoseMemory | undefined,
  input: PoseInput,
  frame: SquadFrame,
  squad: SquadMemory,
  contact: boolean,
): { mem: PoseMemory; pose: SoldierPose } {
  const moving = frame.moveAngle !== null;
  const heading = squad.heading;
  const zones = assignGuardZones(input.slotCount, heading);
  const zone = zones[input.slot] ?? 'front';
  const zoneAngle = wrapAngle(heading + ZONE_CENTER[zone]);
  const phase = phaseOf(input.id);

  // 경계 목표 방향: 구역 중심 + 훑기. 후미는 이동 중 측후방을 보다가 주기적으로 뒤돌아본다.
  let guard = zoneAngle + scanOffset(frame.time, phase);
  let lookingBack = false;
  if (zone === 'rear' && moving) {
    lookingBack = isLookingBack(frame.time, phase);
    if (lookingBack) guard = wrapAngle(heading + Math.PI);
    else {
      const side = Math.floor((frame.time + phase) / POSE.lookBackPeriod) % 2 === 0 ? 1 : -1;
      guard = heading + side * POSE.rearFlank + scanOffset(frame.time, phase) * 0.6;
    }
  }
  // 업은 대원은 경계하지 않고 진행 방향을 본다
  if (input.carrying) guard = heading;

  const stillTime = moving ? 0 : (prev?.stillTime ?? POSE.kneelDelay) + frame.dt;
  const contactLeft = contact ? POSE.contactShow : Math.max(0, (prev?.contactLeft ?? 0) - frame.dt);

  let hold: WeaponHold;
  let lookAngle: number;
  if (!input.carrying && input.aimAngle !== null) {
    hold = 'aim';
    lookAngle = wrapAngle(input.aimAngle); // 시뮬레이션 조준 방향 그대로 (스냅)
  } else if (!input.carrying && input.threatAngle !== null) {
    hold = 'aim';
    lookAngle = wrapAngle(input.threatAngle); // 사거리 진입: 즉시 견착 (스냅)
  } else {
    hold = moving ? 'low' : 'ready';
    const from = prev?.lookAngle ?? guard;
    lookAngle = approachAngle(from, guard, POSE.turnRate * frame.dt);
  }

  let stance: Stance;
  if (moving) stance = 'walk';
  else if (stillTime >= POSE.kneelDelay && !input.carrying) stance = 'kneel';
  else stance = 'stand';

  return {
    mem: { lookAngle, stillTime, contactLeft },
    pose: {
      stance,
      hold,
      lookAngle,
      zone,
      zoneAngle,
      walkRate: moving ? POSE.walkRate : 0,
      contact: contactLeft > 0 ? contactLeft / POSE.contactShow : 0,
      handSignal: input.leader && squad.signalLeft > 0 && !input.carrying,
      lookingBack,
    },
  };
}

/** 분대 자세 추적기: 프레임마다 입력을 받아 대원별 자세를 낸다. 기억만 들고 있고 계산은 위 순수 함수가 한다 */
export class SquadPoseTracker {
  private squad: SquadMemory = initialSquadMemory();
  private soldiers = new Map<string, PoseMemory>();
  private poses = new Map<string, SoldierPose>();
  private lastTime: number | null = null;

  /** time 은 애니메이션 시간. 시간이 되돌아가면(새 런) 기억을 지운다 */
  update(inputs: readonly PoseInput[], time: number, moveAngle: number | null): void {
    if (this.lastTime === null || time < this.lastTime) this.reset();
    const dt = this.lastTime === null ? 0 : Math.min(0.1, time - this.lastTime);
    this.lastTime = time;
    const frame: SquadFrame = { time, dt, moveAngle };
    const { mem, contactBy } = stepSquad(this.squad, frame, inputs);
    this.squad = mem;
    this.poses.clear();
    for (const input of inputs) {
      const r = stepSoldier(this.soldiers.get(input.id), input, frame, this.squad, contactBy === input.id);
      this.soldiers.set(input.id, r.mem);
      this.poses.set(input.id, r.pose);
    }
  }

  get(id: string): SoldierPose | undefined {
    return this.poses.get(id);
  }

  reset(): void {
    this.squad = initialSquadMemory();
    this.soldiers.clear();
    this.poses.clear();
    this.lastTime = null;
  }
}
