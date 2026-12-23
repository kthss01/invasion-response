// 지구본 연출 그리기 (결정 88): 스캔 레이더, 신호 포착 고리, 움직이는 비행체, 조준 고정.
// 그림만 그린다. 규칙(탐지 여부·위치)은 바꾸지 않는다 — 비행체가 도는 고리는 표시용이고 지역은 그대로다.
import { destination, headingToBearing, projectVec, toVec, type GlobeFrame, type ViewBasis } from './globe';

export interface LonLat {
  lon: number;
  lat: number;
}

/** 레이더 한 곳: 본부 또는 위성 (반지름은 도) */
export interface RadarSource extends LonLat {
  radiusDeg: number;
  kind: 'hq' | 'satellite';
}

/** 신호 고리: 새 상황이 벌어진 자리 (age 초, 0부터 커진다) */
export interface Ping extends LonLat {
  age: number;
  rgb: string;
  label?: string;
  sub?: string;
}

/** 조준 고정: 꺾쇠가 k(0~1)에 따라 좁혀진다 */
export interface LockView extends LonLat {
  k: number;
  label: string;
}

/** 탐지선: 레이더에서 비행체까지 (k 0~1 로 뻗어 간다) */
export interface DetectLine {
  from: LonLat;
  to: LonLat;
  k: number;
}

/** 비행체가 지역 위를 맴도는 고리 반지름(도) [잠정] */
export const CONTACT_LOOP_DEG = 2.2;
/** 한 바퀴 시간(초) [잠정] */
const CONTACT_LOOP_SEC = 70;
/** 레이더 빔 한 바퀴(초) [잠정] */
export const RADAR_TURN_SEC = 2.4;
/** 본부 레이더 반지름(도), 표시용 [잠정] */
export const HQ_RADAR_DEG = 20;

/**
 * 비행체의 지금 자리와 진행 방향: 지역 기준점 둘레를 천천히 돈다 (표시 전용).
 * t 는 실시간 초. 같은 비행체는 heading 에서 출발해 같은 고리를 돈다.
 */
export function contactPosition(at: LonLat, heading: number, t: number): LonLat & { bearing: number } {
  const base = headingToBearing(heading);
  const theta = base - 90 + (t / CONTACT_LOOP_SEC) * 360;
  const p = destination(at, theta, CONTACT_LOOP_DEG);
  return { ...p, bearing: theta + 90 };
}

function proj(ll: LonLat, b: ViewBasis, f: GlobeFrame, lift = 1): { x: number; y: number; z: number } {
  const [x, y, z] = toVec(ll.lon, ll.lat);
  return projectVec(x * lift, y * lift, z * lift, b, f);
}

/** 지구 표면의 원(중심·반지름 도) 둘레 점들 */
function circle(c: LonLat, radiusDeg: number, b: ViewBasis, f: GlobeFrame, step = 10): { x: number; y: number; z: number }[] {
  const out: { x: number; y: number; z: number }[] = [];
  for (let a = 0; a <= 360; a += step) out.push(proj(destination(c, a, radiusDeg), b, f));
  return out;
}

/**
 * 스캔 레이더: 레이더마다 범위 테두리와 도는 빔(부채꼴). turn 은 빔 각도(도).
 * still 이면 빔 없이 범위만.
 */
export function drawRadar(g: CanvasRenderingContext2D, sources: readonly RadarSource[], b: ViewBasis, f: GlobeFrame, t: number, still: boolean): void {
  const turn = ((t / RADAR_TURN_SEC) * 360) % 360;
  for (const s of sources) {
    const c = proj(s, b, f);
    if (c.z <= 0.05) continue;
    const rgb = s.kind === 'hq' ? '255, 209, 102' : '127, 224, 255';
    // 범위 테두리 (점선)
    const ring = circle(s, s.radiusDeg, b, f);
    g.strokeStyle = `rgba(${rgb}, 0.5)`;
    g.lineWidth = 1.5;
    g.setLineDash([3, 4]);
    g.beginPath();
    let pen = false;
    for (const p of ring) {
      if (p.z <= 0) {
        pen = false;
        continue;
      }
      if (pen) g.lineTo(p.x, p.y);
      else g.moveTo(p.x, p.y);
      pen = true;
    }
    g.stroke();
    g.setLineDash([]);
    if (still) continue;
    // 빔: 앞선 모서리는 밝고 뒤로 옅어지는 부채꼴 (조각 6개)
    const head = turn + (s.kind === 'hq' ? 0 : (s.lon * 7) % 360);
    for (let i = 0; i < 6; i++) {
      const a0 = head - (i + 1) * 9;
      const a1 = head - i * 9;
      const p0 = proj(destination(s, a0, s.radiusDeg), b, f);
      const pm = proj(destination(s, (a0 + a1) / 2, s.radiusDeg), b, f);
      const p1 = proj(destination(s, a1, s.radiusDeg), b, f);
      if (p0.z <= 0 && p1.z <= 0) continue;
      g.fillStyle = `rgba(${rgb}, ${(0.5 * (1 - i / 6)).toFixed(3)})`;
      g.beginPath();
      g.moveTo(c.x, c.y);
      g.lineTo(p0.x, p0.y);
      g.lineTo(pm.x, pm.y);
      g.lineTo(p1.x, p1.y);
      g.closePath();
      g.fill();
    }
    const edge = proj(destination(s, head, s.radiusDeg), b, f);
    if (edge.z > 0) {
      g.strokeStyle = `rgba(${rgb}, 0.9)`;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(c.x, c.y);
      g.lineTo(edge.x, edge.y);
      g.stroke();
    }
    // 레이더 자리
    g.fillStyle = `rgba(${rgb}, 1)`;
    g.fillRect(Math.round(c.x) - 2, Math.round(c.y) - 2, 4, 4);
  }
}

/** 신호 고리: 퍼져 나가는 고리 세 겹 (2.2초 동안 진하고 그 뒤 옅게 남는다). 이름표는 화면(DOM)이 붙인다 */
export function drawPings(g: CanvasRenderingContext2D, pings: readonly Ping[], b: ViewBasis, f: GlobeFrame, still: boolean): void {
  for (const p of pings) {
    // 차례로 생기는 고리는 아직 시작 전일 수 있다
    if (p.age < 0) continue;
    const c = proj(p, b, f);
    if (c.z <= 0.05) continue;
    const scale = f.r / 200;
    for (let k = 0; k < 3; k++) {
      const a = still ? 0.6 - k * 0.2 : ((p.age * 0.9 + k / 3) % 1);
      const rad = Math.max(1, (8 + a * 46) * scale);
      const alpha = still ? 0.8 - k * 0.2 : (1 - a) * (p.age < 2.2 ? 0.95 : 0.4);
      g.strokeStyle = `rgba(${p.rgb}, ${alpha.toFixed(3)})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(c.x, c.y, rad, 0, Math.PI * 2);
      g.stroke();
    }
    // 가운데 점 (깜박임)
    if (still || Math.floor(p.age * 6) % 2 === 0) {
      g.fillStyle = `rgba(${p.rgb}, 1)`;
      g.fillRect(Math.round(c.x) - 3, Math.round(c.y) - 3, 6, 6);
    }
  }
}

/** 탐지선: 레이더 → 비행체로 뻗는 점선 */
export function drawDetectLine(g: CanvasRenderingContext2D, d: DetectLine, b: ViewBasis, f: GlobeFrame): void {
  const a = proj(d.from, b, f);
  const c = proj(d.to, b, f);
  if (a.z <= 0 || c.z <= 0) return;
  const k = Math.min(1, Math.max(0, d.k));
  const ex = a.x + (c.x - a.x) * k;
  const ey = a.y + (c.y - a.y) * k;
  // 경보 배색(붉은 지구본) 위에서도 보이게 어두운 밑줄 + 밝은 점선
  for (const [w, color, dash] of [
    [5, 'rgba(3, 6, 7, 0.75)', [] as number[]],
    [2, 'rgba(255, 242, 176, 0.95)', [6, 4]],
  ] as const) {
    g.strokeStyle = color;
    g.lineWidth = w;
    g.setLineDash(dash);
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(ex, ey);
    g.stroke();
  }
  g.setLineDash([]);
  // 빔 끝 (신호를 따라가는 점)
  g.fillStyle = '#fff2b0';
  g.fillRect(Math.round(ex) - 3, Math.round(ey) - 3, 6, 6);
}

/** 비행체 점: 움직이는 자리에 붉은 마름모 (지도 핀과 별개로 실제 위치를 보여 준다) */
export function drawContactBlip(g: CanvasRenderingContext2D, at: LonLat, b: ViewBasis, f: GlobeFrame, t: number): void {
  const c = proj(at, b, f, 1.01);
  if (c.z <= 0.05) return;
  const s = 5 + (Math.floor(t * 4) % 2);
  g.fillStyle = 'rgba(3, 6, 7, 0.85)';
  g.beginPath();
  g.moveTo(c.x, c.y - s - 2);
  g.lineTo(c.x + s + 2, c.y);
  g.lineTo(c.x, c.y + s + 2);
  g.lineTo(c.x - s - 2, c.y);
  g.closePath();
  g.fill();
  g.fillStyle = '#ff5d6c';
  g.beginPath();
  g.moveTo(c.x, c.y - s);
  g.lineTo(c.x + s, c.y);
  g.lineTo(c.x, c.y + s);
  g.lineTo(c.x - s, c.y);
  g.closePath();
  g.fill();
}

/** 조준 고정: 네 꺾쇠가 좁혀지고 다 좁혀지면 깜박인다. 이름표는 화면(DOM)이 붙인다 */
export function drawLock(g: CanvasRenderingContext2D, lock: LockView, b: ViewBasis, f: GlobeFrame, t: number): void {
  const c = proj(lock, b, f, 1.01);
  if (c.z <= 0.05) return;
  const k = Math.min(1, Math.max(0, lock.k));
  const half = 30 + (1 - k) * 80;
  const arm = 10;
  const locked = k >= 1;
  g.strokeStyle = locked ? (Math.floor(t * 8) % 2 === 0 ? '#ff5d6c' : '#ffd166') : 'rgba(255, 209, 102, 0.95)';
  g.lineWidth = 3;
  g.beginPath();
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    const x = c.x + sx * half;
    const y = c.y + sy * half;
    g.moveTo(x, y - sy * arm);
    g.lineTo(x, y);
    g.lineTo(x - sx * arm, y);
  }
  g.stroke();
}
