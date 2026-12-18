// 자체 제작 탑다운 실루엣(벡터 도형). 외부 에셋·원작 자료를 쓰지 않는다.
// 모든 함수는 원점(0,0)을 중심으로 +x 방향을 바라보는 국소 좌표에 그린다.
// 렌더러가 위치·회전을 적용해 직접 그리거나(폴백), 스프라이트 캐시가 미리 구워 쓴다.
// 충돌 반지름(r)은 시뮬레이션 값 그대로이며, 그림은 그 주변을 약간 넘을 수 있다(판정과 무관).
import { COLORS } from '../content/content';
import { CARTOON, TIER_FX, TIER_PALETTES, type AlienKind, type LootKind, type WeaponKind } from '../content/visuals';
import type { WeaponTier } from '../squad/contract';

/** 카툰 느낌(결정 24): 외계체 눈·머리를 살짝 과장 [잠정] */
const EYE = CARTOON.eyeScale;
const HEAD = CARTOON.headScale;

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

const TAU = Math.PI * 2;

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, TAU);
}

function circle(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

/**
 * 초동 대응 요원. 파란 전투복, 헬멧 바이저와 소총이 바라보는 방향을 나타낸다.
 * @param stride 걸음 위상(-1~1). 0 이면 정지 자세.
 */
export function drawAgent(ctx: Ctx, r: number, stride: number, flash: boolean): void {
  // 발 (걸음에 따라 앞뒤로 교차)
  ctx.fillStyle = '#10161f';
  ellipse(ctx, stride * r * 0.42, r * 0.38, r * 0.3, r * 0.18);
  ctx.fill();
  ellipse(ctx, -stride * r * 0.42, -r * 0.38, r * 0.3, r * 0.18);
  ctx.fill();
  // 배낭(통신 장비)
  ctx.fillStyle = COLORS.playerGear;
  ctx.fillRect(-r * 0.98, -r * 0.5, r * 0.55, r * 1.0);
  ctx.fillStyle = '#5fd3ff';
  ctx.fillRect(-r * 0.9, -r * 0.12, r * 0.14, r * 0.24);
  // 어깨·몸통
  ctx.fillStyle = flash ? '#ffffff' : COLORS.player;
  ellipse(ctx, 0, 0, r * 0.6, r * 0.95);
  ctx.fill();
  ctx.fillStyle = flash ? '#ffffff' : COLORS.playerDark;
  circle(ctx, -r * 0.05, r * 0.72, r * 0.26);
  ctx.fill();
  circle(ctx, -r * 0.05, -r * 0.72, r * 0.26);
  ctx.fill();
  // 소총 (오른손 쪽, +y)
  ctx.fillStyle = '#8b97a8';
  ctx.fillRect(r * 0.15, r * 0.24, r * 1.45, r * 0.24);
  ctx.fillStyle = '#5fd3ff';
  ctx.fillRect(r * 1.45, r * 0.27, r * 0.2, r * 0.18);
  // 팔
  ctx.strokeStyle = COLORS.playerDark;
  ctx.lineWidth = r * 0.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, r * 0.72);
  ctx.lineTo(r * 0.55, r * 0.42);
  ctx.moveTo(0, -r * 0.72);
  ctx.lineTo(r * 0.95, r * 0.3);
  ctx.stroke();
  ctx.lineCap = 'butt';
  // 헬멧과 바이저
  ctx.fillStyle = COLORS.playerDark;
  circle(ctx, r * 0.05, 0, r * 0.48);
  ctx.fill();
  ctx.strokeStyle = COLORS.playerVisor;
  ctx.lineWidth = r * 0.17;
  ctx.beginPath();
  ctx.arc(r * 0.05, 0, r * 0.36, -0.85, 0.85);
  ctx.stroke();
}

/** 소총 총구 위치(국소 좌표) — 섬광 표시용 */
export function agentMuzzle(r: number): { x: number; y: number } {
  return { x: r * 1.7, y: r * 0.36 };
}

/** 다리 하나: 몸 쪽 기점 → 무릎 → 발끝 */
function leg(ctx: Ctx, bx: number, by: number, kx: number, ky: number, fx: number, fy: number): void {
  ctx.moveTo(bx, by);
  ctx.lineTo(kx, ky);
  ctx.lineTo(fx, fy);
}

/** 군집체: 낮고 둥근 몸에 다리 여섯 개. 무리를 이루는 기본 추격형. */
export function drawSwarmer(ctx: Ctx, r: number, phase: number, body: string): void {
  ctx.strokeStyle = '#7a46a8';
  ctx.lineWidth = Math.max(1.5, r * 0.15);
  ctx.beginPath();
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < 3; k++) {
      const sw = Math.sin(phase * TAU + k * 2.1 + (side > 0 ? Math.PI : 0)) * r * 0.28;
      const bx = r * (0.35 - k * 0.42);
      leg(ctx, bx, side * r * 0.4, bx + (1 - k) * r * 0.3 + sw, side * r * 1.0, bx + (1 - k) * r * 0.55 + sw * 1.4, side * r * 1.22);
    }
  }
  ctx.stroke();
  // 몸통과 마디
  ctx.fillStyle = body;
  ellipse(ctx, -r * 0.15, 0, r * 0.82, r * 0.64);
  ctx.fill();
  ctx.strokeStyle = 'rgba(30, 10, 45, 0.55)';
  ctx.lineWidth = Math.max(1, r * 0.1);
  ctx.beginPath();
  for (let k = 0; k < 2; k++) {
    const cx = r * (0.15 - k * 0.45);
    ctx.moveTo(cx, -r * 0.58);
    ctx.quadraticCurveTo(cx + r * 0.18, 0, cx, r * 0.58);
  }
  ctx.stroke();
  // 머리와 눈
  ctx.fillStyle = '#5a2f78';
  ellipse(ctx, r * 0.68, 0, r * 0.36 * HEAD, r * 0.42 * HEAD);
  ctx.fill();
  ctx.fillStyle = COLORS.alienEye;
  circle(ctx, r * 0.86, r * 0.18, r * 0.12 * EYE);
  ctx.fill();
  circle(ctx, r * 0.86, -r * 0.18, r * 0.12 * EYE);
  ctx.fill();
}

/** 도약체: 좁고 긴 다트형 몸, 접힌 뒷다리. 빠른 돌격형. */
export function drawLeaper(ctx: Ctx, r: number, phase: number, body: string): void {
  const kick = Math.sin(phase * TAU) * r * 0.25;
  // 뒷다리(크게 접힌 도약 다리)와 앞발톱
  ctx.strokeStyle = '#b07a20';
  ctx.lineWidth = Math.max(1.5, r * 0.2);
  ctx.beginPath();
  leg(ctx, -r * 0.35, r * 0.25, -r * 0.05 + kick, r * 1.05, -r * 1.15 + kick, r * 0.75);
  leg(ctx, -r * 0.35, -r * 0.25, -r * 0.05 - kick, -r * 1.05, -r * 1.15 - kick, -r * 0.75);
  leg(ctx, r * 0.55, r * 0.2, r * 0.95, r * 0.55, r * 1.3 - kick * 0.5, r * 0.45);
  leg(ctx, r * 0.55, -r * 0.2, r * 0.95, -r * 0.55, r * 1.3 + kick * 0.5, -r * 0.45);
  ctx.stroke();
  // 다트형 몸통과 꼬리 가시
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(r * 1.45, 0);
  ctx.lineTo(r * 0.25, r * 0.45);
  ctx.lineTo(-r * 0.9, r * 0.25);
  ctx.lineTo(-r * 1.75, 0);
  ctx.lineTo(-r * 0.9, -r * 0.25);
  ctx.lineTo(r * 0.25, -r * 0.45);
  ctx.closePath();
  ctx.fill();
  // 등줄기
  ctx.strokeStyle = '#7a4d10';
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.beginPath();
  ctx.moveTo(r * 0.9, 0);
  ctx.lineTo(-r * 1.3, 0);
  ctx.stroke();
  ctx.fillStyle = COLORS.alienEye;
  ellipse(ctx, r * 0.95, r * 0.14, r * 0.16, r * 0.08);
  ctx.fill();
  ellipse(ctx, r * 0.95, -r * 0.14, r * 0.16, r * 0.08);
  ctx.fill();
}

/** 갑각체: 넓은 장갑 껍질과 집게 턱. 느리고 튼튼한 중장형. */
export function drawCarapace(ctx: Ctx, r: number, phase: number, body: string): void {
  // 짧고 굵은 다리
  ctx.strokeStyle = '#94461f';
  ctx.lineWidth = Math.max(2, r * 0.18);
  ctx.beginPath();
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < 2; k++) {
      const sw = Math.sin(phase * TAU + k * Math.PI + (side > 0 ? Math.PI / 2 : 0)) * r * 0.15;
      const bx = r * (0.3 - k * 0.65);
      leg(ctx, bx, side * r * 0.6, bx + sw, side * r * 1.05, bx + r * 0.15 + sw, side * r * 1.15);
    }
  }
  ctx.stroke();
  // 집게 턱
  ctx.fillStyle = '#5a2a12';
  for (let side = -1; side <= 1; side += 2) {
    ctx.beginPath();
    ctx.moveTo(r * 0.75, side * r * 0.25);
    ctx.quadraticCurveTo(r * 1.35, side * r * 0.5, r * 1.3, side * r * 0.08);
    ctx.lineTo(r * 1.05, side * r * 0.22);
    ctx.closePath();
    ctx.fill();
  }
  // 등껍질
  ctx.fillStyle = body;
  ellipse(ctx, -r * 0.05, 0, r * 0.88, r * 0.98);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 210, 170, 0.35)';
  ctx.lineWidth = Math.max(1, r * 0.07);
  ctx.stroke();
  // 겹친 장갑판
  ctx.strokeStyle = 'rgba(60, 20, 5, 0.6)';
  ctx.lineWidth = Math.max(1.5, r * 0.11);
  ctx.beginPath();
  for (let k = 0; k < 3; k++) {
    const cx = r * (0.55 - k * 0.42);
    ctx.moveTo(cx - r * 0.25, -r * 0.82);
    ctx.quadraticCurveTo(cx + r * 0.12, 0, cx - r * 0.25, r * 0.82);
  }
  ctx.stroke();
  // 머리판과 눈
  ctx.fillStyle = '#7a3816';
  ellipse(ctx, r * 0.72, 0, r * 0.3 * HEAD, r * 0.46 * HEAD);
  ctx.fill();
  ctx.fillStyle = COLORS.alienEye;
  circle(ctx, r * 0.86, r * 0.2, r * 0.08 * EYE);
  ctx.fill();
  circle(ctx, r * 0.86, -r * 0.2, r * 0.08 * EYE);
  ctx.fill();
}

/** 침공 지휘체: 촉수와 가시 관, 맥동하는 핵, 다수의 눈을 가진 대형 개체. */
export function drawOverseer(ctx: Ctx, r: number, phase: number, body: string): void {
  // 촉수 (뒤쪽·옆쪽으로 퍼지며 물결친다)
  const bases = [0.75, 1.35, 2.15, 2.75];
  ctx.strokeStyle = '#a3214f';
  ctx.lineCap = 'round';
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < bases.length; k++) {
      const a = side * bases[k];
      let x = Math.cos(a) * r * 0.7;
      let y = Math.sin(a) * r * 0.7;
      const segs = 4;
      for (let s = 1; s <= segs; s++) {
        const wave = Math.sin(phase * TAU + k * 1.3 + s * 0.9) * 0.28 * side;
        const aa = a + wave * (s / segs);
        const nx = x + Math.cos(aa) * r * 0.2;
        const ny = y + Math.sin(aa) * r * 0.2;
        ctx.lineWidth = r * (0.2 - s * 0.035);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(nx, ny);
        ctx.stroke();
        x = nx;
        y = ny;
      }
    }
  }
  ctx.lineCap = 'butt';
  // 가시 관
  ctx.fillStyle = '#8a1638';
  ctx.beginPath();
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * 0.45 + (i / 8) * Math.PI * 1.1;
    const b1 = a - 0.12;
    const b2 = a + 0.12;
    ctx.moveTo(Math.cos(b1) * r * 0.78, Math.sin(b1) * r * 0.78);
    ctx.lineTo(Math.cos(a) * r * 1.12, Math.sin(a) * r * 1.12);
    ctx.lineTo(Math.cos(b2) * r * 0.78, Math.sin(b2) * r * 0.78);
  }
  ctx.fill();
  // 몸통
  ctx.fillStyle = body;
  ellipse(ctx, 0, 0, r * 0.92, r * 0.84);
  ctx.fill();
  ctx.fillStyle = COLORS.bossDark;
  ellipse(ctx, -r * 0.12, 0, r * 0.58, r * 0.52);
  ctx.fill();
  // 늑골 무늬
  ctx.strokeStyle = 'rgba(255, 61, 110, 0.55)';
  ctx.lineWidth = r * 0.05;
  ctx.beginPath();
  for (let k = -2; k <= 2; k++) {
    ctx.moveTo(-r * 0.12 + k * r * 0.18, -r * 0.48);
    ctx.quadraticCurveTo(-r * 0.12 + k * r * 0.18 + r * 0.08, 0, -r * 0.12 + k * r * 0.18, r * 0.48);
  }
  ctx.stroke();
  // 맥동하는 핵
  const pulse = 1 + Math.sin(phase * TAU * 2) * 0.12;
  ctx.fillStyle = 'rgba(228, 255, 106, 0.28)';
  circle(ctx, -r * 0.12, 0, r * 0.32 * pulse);
  ctx.fill();
  ctx.fillStyle = COLORS.alienEye;
  circle(ctx, -r * 0.12, 0, r * 0.16 * pulse);
  ctx.fill();
  // 턱과 눈
  ctx.fillStyle = '#5c1230';
  for (let side = -1; side <= 1; side += 2) {
    ctx.beginPath();
    ctx.moveTo(r * 0.7, side * r * 0.35);
    ctx.quadraticCurveTo(r * 1.25, side * r * 0.45, r * 1.15, side * r * 0.05);
    ctx.lineTo(r * 0.95, side * r * 0.18);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = COLORS.alienEye;
  for (const [ex, ey] of [
    [0.74, 0.16],
    [0.62, 0.42],
  ]) {
    circle(ctx, r * ex, r * ey, r * 0.07 * EYE);
    ctx.fill();
    circle(ctx, r * ex, -r * ey, r * 0.07 * EYE);
    ctx.fill();
  }
}

/**
 * 사격체(원거리): 웅크린 네 다리, 등 뒤의 커다란 산성 주머니, 앞으로 길게 뻗은 분사관.
 * 군집체와 몸 크기는 같지만 실루엣(뒤가 불룩, 앞이 길쭉)과 연두색 주머니로 한눈에 구분된다.
 */
export function drawSpitter(ctx: Ctx, r: number, phase: number, body: string): void {
  const sw = Math.sin(phase * TAU) * r * 0.22;
  // 다리 넷
  ctx.strokeStyle = '#3c5320';
  ctx.lineWidth = Math.max(1.5, r * 0.17);
  ctx.beginPath();
  for (let side = -1; side <= 1; side += 2) {
    leg(ctx, r * 0.25, side * r * 0.35, r * 0.6 + sw * side, side * r * 0.95, r * 0.95 + sw * side, side * r * 1.1);
    leg(ctx, -r * 0.35, side * r * 0.35, -r * 0.45 - sw * side, side * r * 0.95, -r * 0.2 - sw * side, side * r * 1.15);
  }
  ctx.stroke();
  // 몸통
  ctx.fillStyle = body;
  ellipse(ctx, 0, 0, r * 0.72, r * 0.55);
  ctx.fill();
  // 분사관 (앞)
  ctx.fillStyle = '#3c5320';
  ctx.fillRect(r * 0.45, -r * 0.16, r * 0.95, r * 0.32);
  ctx.fillStyle = '#a6ff4d';
  ctx.fillRect(r * 1.25, -r * 0.1, r * 0.2, r * 0.2);
  // 눈
  ctx.fillStyle = COLORS.alienEye;
  circle(ctx, r * 0.5, r * 0.3, r * 0.1 * EYE);
  ctx.fill();
  circle(ctx, r * 0.5, -r * 0.3, r * 0.1 * EYE);
  ctx.fill();
  // 산성 주머니 (뒤, 맥동)
  const pulse = 1 + Math.sin(phase * TAU * 2) * 0.08;
  ctx.fillStyle = '#27361a';
  ellipse(ctx, -r * 0.7, 0, r * 0.66 * pulse, r * 0.62 * pulse);
  ctx.fill();
  ctx.fillStyle = '#a6ff4d';
  ellipse(ctx, -r * 0.74, 0, r * 0.52 * pulse, r * 0.48 * pulse);
  ctx.fill();
  ctx.fillStyle = '#e6ffb8';
  circle(ctx, -r * 0.6, -r * 0.18, r * 0.14);
  ctx.fill();
}

/**
 * 지휘 개체(포획 대상 엘리트): 육각 장갑판을 두른 큰 몸, 금색 표식, 머리의 세 갈래 볏,
 * 양 어깨의 보호막 발생 마디(하늘색). 일반 갑각체보다 각지고 표식이 밝아 멀리서도 구분된다.
 */
export function drawWarden(ctx: Ctx, r: number, phase: number, body: string): void {
  // 다리 여섯
  ctx.strokeStyle = '#2a2044';
  ctx.lineWidth = Math.max(2, r * 0.13);
  ctx.beginPath();
  for (let side = -1; side <= 1; side += 2) {
    for (let k = 0; k < 3; k++) {
      const sw = Math.sin(phase * TAU + k * 2.1 + (side > 0 ? Math.PI : 0)) * r * 0.12;
      const bx = r * (0.4 - k * 0.45);
      leg(ctx, bx, side * r * 0.55, bx + sw, side * r * 1.0, bx + r * 0.12 + sw, side * r * 1.12);
    }
  }
  ctx.stroke();
  // 육각 등껍질
  const hex = (rad: number): void => {
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const x = Math.cos(a) * rad * 1.05;
      const y = Math.sin(a) * rad * 0.92;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  ctx.fillStyle = '#1a1430';
  hex(r * 0.95);
  ctx.fill();
  ctx.fillStyle = body;
  hex(r * 0.82);
  ctx.fill();
  // 금색 표식: 등줄기와 갈비 무늬
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = Math.max(1.5, r * 0.08);
  ctx.beginPath();
  ctx.moveTo(r * 0.55, 0);
  ctx.lineTo(-r * 0.7, 0);
  for (let k = 0; k < 3; k++) {
    const x = r * (0.3 - k * 0.38);
    ctx.moveTo(x, -r * 0.5);
    ctx.lineTo(x - r * 0.12, 0);
    ctx.lineTo(x, r * 0.5);
  }
  ctx.stroke();
  // 보호막 발생 마디
  ctx.fillStyle = '#7fd4ff';
  circle(ctx, -r * 0.1, r * 0.66, r * 0.13);
  ctx.fill();
  circle(ctx, -r * 0.1, -r * 0.66, r * 0.13);
  ctx.fill();
  // 머리와 볏
  ctx.fillStyle = '#2a2044';
  ellipse(ctx, r * 0.85, 0, r * 0.3, r * 0.36);
  ctx.fill();
  ctx.fillStyle = '#a8812e';
  ctx.beginPath();
  for (const y of [-0.28, 0, 0.28]) {
    ctx.moveTo(r * 0.7, (y - 0.08) * r);
    ctx.lineTo(r * (y === 0 ? 1.45 : 1.25), y * r * 1.3);
    ctx.lineTo(r * 0.7, (y + 0.08) * r);
  }
  ctx.fill();
  ctx.fillStyle = COLORS.alienEye;
  circle(ctx, r * 0.92, r * 0.16, r * 0.07);
  ctx.fill();
  circle(ctx, r * 0.92, -r * 0.16, r * 0.07);
  ctx.fill();
}

/** 적 종류(표시 ID)별 실루엣 */
export function drawAlien(ctx: Ctx, kind: AlienKind, r: number, phase: number, body: string): void {
  switch (kind) {
    case 'chaser':
      drawSwarmer(ctx, r, phase, body);
      break;
    case 'runner':
      drawLeaper(ctx, r, phase, body);
      break;
    case 'brute':
      drawCarapace(ctx, r, phase, body);
      break;
    case 'boss':
      drawOverseer(ctx, r, phase, body);
      break;
    case 'spitter':
      drawSpitter(ctx, r, phase, body);
      break;
    case 'warden':
      drawWarden(ctx, r, phase, body);
      break;
  }
}

/** 산성 탄: 꿈틀거리는 연두 덩어리와 밝은 심 (phase 0~1) */
export function drawAcidGlob(ctx: Ctx, r: number, phase: number): void {
  const a = phase * TAU;
  ctx.fillStyle = '#6fbf2a';
  ellipse(ctx, 0, 0, r * (1.15 + Math.sin(a) * 0.12), r * (1.15 - Math.sin(a) * 0.12));
  ctx.fill();
  ctx.fillStyle = '#a6ff4d';
  ellipse(ctx, 0, 0, r * (0.9 - Math.sin(a) * 0.08), r * (0.9 + Math.sin(a) * 0.08));
  ctx.fill();
  ctx.fillStyle = '#6fbf2a';
  circle(ctx, Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2, r * 0.28);
  ctx.fill();
  ctx.fillStyle = '#f4ffe0';
  circle(ctx, -r * 0.2, -r * 0.2, r * 0.38);
  ctx.fill();
}

/** 회수 잔해: 찢긴 외계 선체 판과 금색 회로 줄 (glint 면 반짝임) */
export function drawSalvage(ctx: Ctx, r: number, glint: boolean): void {
  ctx.fillStyle = '#3a3c44';
  ctx.beginPath();
  ctx.moveTo(-r * 1.0, -r * 0.35);
  ctx.lineTo(-r * 0.3, -r * 0.95);
  ctx.lineTo(r * 0.75, -r * 0.7);
  ctx.lineTo(r * 1.05, r * 0.15);
  ctx.lineTo(r * 0.45, r * 0.95);
  ctx.lineTo(-r * 0.6, r * 0.75);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#8c8f99';
  ctx.beginPath();
  ctx.moveTo(-r * 0.75, -r * 0.3);
  ctx.lineTo(-r * 0.25, -r * 0.72);
  ctx.lineTo(r * 0.6, -r * 0.52);
  ctx.lineTo(r * 0.8, r * 0.1);
  ctx.lineTo(r * 0.3, r * 0.7);
  ctx.lineTo(-r * 0.45, r * 0.55);
  ctx.closePath();
  ctx.fill();
  // 리벳 줄과 판 이음매
  ctx.strokeStyle = '#5a5d66';
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.beginPath();
  ctx.moveTo(-r * 0.5, -r * 0.5);
  ctx.lineTo(r * 0.5, r * 0.45);
  ctx.stroke();
  // 금색 회로 줄
  ctx.strokeStyle = '#c9b27a';
  ctx.lineWidth = Math.max(1, r * 0.14);
  ctx.beginPath();
  ctx.moveTo(-r * 0.2, -r * 0.55);
  ctx.lineTo(r * 0.45, -r * 0.3);
  ctx.lineTo(r * 0.55, r * 0.1);
  ctx.stroke();
  ctx.fillStyle = glint ? '#fff3c4' : '#ffd166';
  circle(ctx, r * 0.45, -r * 0.3, r * (glint ? 0.26 : 0.18));
  ctx.fill();
}

/** 후송 신호기: 세 다리 받침과 기둥, 위쪽 표시등 (on 이면 밝게) */
export function drawEvacBeacon(ctx: Ctx, r: number, on: boolean): void {
  ctx.strokeStyle = '#3a3c44';
  ctx.lineWidth = Math.max(1.5, r * 0.16);
  ctx.beginPath();
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 2;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95);
  }
  ctx.stroke();
  ctx.fillStyle = '#5a5d66';
  circle(ctx, 0, 0, r * 0.5);
  ctx.fill();
  ctx.fillStyle = '#8c8f99';
  circle(ctx, 0, 0, r * 0.34);
  ctx.fill();
  if (on) {
    ctx.fillStyle = '#2f6b4a';
    circle(ctx, 0, 0, r * 0.9);
    ctx.globalCompositeOperation = 'destination-over';
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }
  ctx.fillStyle = on ? '#d8ffe0' : '#6cf08a';
  circle(ctx, 0, 0, r * (on ? 0.24 : 0.18));
  ctx.fill();
}

/** 후송 지점 바닥 표식: 어두운 판, 모서리 경고 띠, 가운데 십자 (s = 한 변의 절반) */
export function drawEvacPad(ctx: Ctx, s: number): void {
  ctx.fillStyle = '#20222a';
  ctx.fillRect(-s, -s, s * 2, s * 2);
  ctx.fillStyle = '#2a2d35';
  ctx.fillRect(-s * 0.86, -s * 0.86, s * 1.72, s * 1.72);
  // 모서리 경고 띠 (노랑·검정 교대)
  const seg = s * 0.18;
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#ffd166' : '#141519';
      ctx.fillRect(sx * s - (sx > 0 ? seg : 0) - sx * i * seg, sy * s - (sy > 0 ? seg * 0.6 : 0), seg, seg * 0.6);
      ctx.fillRect(sx * s - (sx > 0 ? seg * 0.6 : 0), sy * s - (sy > 0 ? seg : 0) - sy * i * seg, seg * 0.6, seg);
    }
  }
  // 가운데 십자와 고리
  ctx.strokeStyle = '#3a3d47';
  ctx.lineWidth = s * 0.08;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.55, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#6cf08a';
  ctx.fillRect(-s * 0.32, -s * 0.07, s * 0.64, s * 0.14);
  ctx.fillRect(-s * 0.07, -s * 0.32, s * 0.14, s * 0.64);
}

/** 포획 확보 표식: 대상 둘레를 조여 드는 조임쇠 4개 (phase 0~1 로 안팎 맥동) */
export function drawCaptureLock(ctx: Ctx, r: number, phase: number): void {
  const d = r * (1 + Math.sin(phase * TAU) * 0.08);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    ctx.save();
    ctx.rotate(a);
    ctx.fillStyle = '#a8812e';
    ctx.fillRect(d - r * 0.06, -r * 0.3, r * 0.22, r * 0.6);
    ctx.fillStyle = '#ffd166';
    ctx.fillRect(d - r * 0.02, -r * 0.24, r * 0.14, r * 0.48);
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(d - r * 0.16, -r * 0.06, r * 0.14, r * 0.12);
    ctx.restore();
  }
}

/** 청록색 에너지 시료: 육각 결정과 은은한 빛 */
export function drawSample(ctx: Ctx, s: number): void {
  ctx.fillStyle = 'rgba(63, 240, 210, 0.18)';
  circle(ctx, 0, 0, s * 1.7);
  ctx.fill();
  ctx.fillStyle = COLORS.xp;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const x = Math.cos(a) * s * 0.75;
    const y = Math.sin(a) * s * 1.1;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#d8fff7';
  ctx.lineWidth = Math.max(1, s * 0.22);
  ctx.beginPath();
  ctx.moveTo(-s * 0.2, -s * 0.6);
  ctx.lineTo(-s * 0.2, s * 0.35);
  ctx.stroke();
}

/** 방어 드론: 원형 동체, 로터 넷, 중앙 표시등 */
export function drawDrone(ctx: Ctx, r: number, light: boolean): void {
  ctx.strokeStyle = '#3d5f78';
  ctx.lineWidth = Math.max(1.5, r * 0.16);
  ctx.beginPath();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8);
  }
  ctx.stroke();
  ctx.strokeStyle = COLORS.orbit;
  ctx.lineWidth = Math.max(1, r * 0.1);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    circle(ctx, Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, r * 0.32);
    ctx.stroke();
  }
  ctx.fillStyle = COLORS.orbit;
  circle(ctx, 0, 0, r * 0.45);
  ctx.fill();
  ctx.fillStyle = light ? '#ffffff' : '#2b6f9a';
  circle(ctx, 0, 0, r * 0.18);
  ctx.fill();
}

/** 펄스 탄: 진행 방향(+x)으로 길쭉한 빛줄기 */
export function drawPulseRound(ctx: Ctx, r: number): void {
  ctx.fillStyle = 'rgba(127, 208, 255, 0.35)';
  ellipse(ctx, -r * 1.4, 0, r * 2.6, r * 0.9);
  ctx.fill();
  ctx.fillStyle = COLORS.projectile;
  ellipse(ctx, 0, 0, r * 1.5, r * 0.6);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ellipse(ctx, r * 0.3, 0, r * 0.7, r * 0.35);
  ctx.fill();
}

/**
 * 손에 든 병과 무기 (+x 방향, 원점 = 대원 중심). 오른손 쪽(+y)으로 조금 비켜 든다.
 * 단계 색: [동체, 어두운 부분, 개머리·발광부, 밝은 점] (TIER_PALETTES)
 */
export function drawWeapon(ctx: Ctx, kind: WeaponKind, tier: WeaponTier, r: number): void {
  const [body, dark, accent, hi] = TIER_PALETTES[tier];
  const y = r * 0.3;
  const rect = (x0: number, y0: number, w: number, h: number, c: string): void => {
    ctx.fillStyle = c;
    ctx.fillRect(x0, y0, w, h);
  };
  switch (kind) {
    case 'rifle':
      rect(r * 0.1, y - r * 0.12, r * 0.5, r * 0.26, tier === 'conventional' ? accent : dark); // 개머리
      rect(r * 0.5, y - r * 0.14, r * 0.75, r * 0.28, body); // 기관부
      rect(r * 1.2, y - r * 0.08, r * 0.55, r * 0.16, dark); // 총열
      rect(r * 0.75, y + r * 0.12, r * 0.16, r * 0.26, dark); // 탄창
      if (tier !== 'conventional') rect(r * 0.85, y - r * 0.1, r * 0.3, r * 0.12, accent);
      break;
    case 'shotgun':
      rect(r * 0.1, y - r * 0.13, r * 0.45, r * 0.28, tier === 'conventional' ? accent : dark);
      rect(r * 0.5, y - r * 0.16, r * 0.55, r * 0.32, body);
      rect(r * 1.0, y - r * 0.14, r * 0.55, r * 0.14, dark); // 위 총열
      rect(r * 1.0, y + r * 0.0, r * 0.5, r * 0.14, body); // 아래 펌프
      if (tier !== 'conventional') rect(r * 1.42, y - r * 0.16, r * 0.14, r * 0.32, accent);
      break;
    case 'mg':
      rect(r * 0.0, y - r * 0.16, r * 0.4, r * 0.32, dark);
      rect(r * 0.35, y - r * 0.22, r * 0.85, r * 0.44, body); // 두꺼운 기관부
      rect(r * 0.55, y + r * 0.2, r * 0.4, r * 0.32, tier === 'conventional' ? '#6e5a2e' : dark); // 탄통
      rect(r * 1.15, y - r * 0.1, r * 0.75, r * 0.2, dark); // 굵은 총열
      rect(r * 1.75, y - r * 0.14, r * 0.12, r * 0.28, body); // 소염기
      if (tier !== 'conventional') {
        rect(r * 0.6, y - r * 0.1, r * 0.45, r * 0.16, accent);
        rect(r * 1.3, y - r * 0.04, r * 0.4, r * 0.08, accent);
      }
      break;
    case 'sniper':
      rect(r * 0.05, y - r * 0.1, r * 0.55, r * 0.22, tier === 'conventional' ? accent : dark);
      rect(r * 0.55, y - r * 0.12, r * 0.65, r * 0.24, body);
      rect(r * 0.7, y - r * 0.3, r * 0.45, r * 0.14, dark); // 조준경
      rect(r * 1.15, y - r * 0.06, r * 1.0, r * 0.12, dark); // 긴 총열
      if (tier !== 'conventional') rect(r * 1.6, y - r * 0.06, r * 0.5, r * 0.12, accent);
      break;
  }
  // 총구 쪽 밝은 점 (단계 구분 보조)
  if (tier !== 'conventional') {
    ctx.fillStyle = hi;
    ctx.fillRect(r * 0.9, y - r * 0.06, r * 0.1, r * 0.08);
  }
}

/** 무기 총구 위치 (국소 좌표, drawWeapon 기준) */
export function weaponMuzzle(kind: WeaponKind, r: number): { x: number; y: number } {
  const len = kind === 'sniper' ? 2.15 : kind === 'mg' ? 1.9 : kind === 'shotgun' ? 1.55 : 1.75;
  return { x: r * len, y: r * 0.3 };
}

/** 단계별 탄: 재래식 = 짧은 노란 예광탄, 레이저 = 가늘고 긴 붉은 광선, 펄스 = 청록 빛줄기 */
export function drawTierRound(ctx: Ctx, r: number, tier: WeaponTier): void {
  const fx = TIER_FX[tier];
  if (tier === 'conventional') {
    ctx.fillStyle = fx.glow;
    ellipse(ctx, -r * 1.0, 0, r * 1.8, r * 0.55);
    ctx.fill();
    ctx.fillStyle = fx.round;
    ctx.fillRect(-r * 1.6, -r * 0.3, r * 2.4, r * 0.6);
    ctx.fillStyle = fx.core;
    ctx.fillRect(r * 0.2, -r * 0.3, r * 0.6, r * 0.6);
  } else if (tier === 'laser') {
    ctx.fillStyle = fx.glow;
    ctx.fillRect(-r * 2.6, -r * 0.55, r * 3.6, r * 1.1);
    ctx.fillStyle = fx.round;
    ctx.fillRect(-r * 2.4, -r * 0.3, r * 3.4, r * 0.6);
    ctx.fillStyle = fx.core;
    ctx.fillRect(-r * 1.8, -r * 0.12, r * 2.6, r * 0.24);
  } else {
    drawPulseRound(ctx, r);
  }
}

/** 수류탄 (+x 방향, 원점 중심): 짙은 올리브 몸통, 안전손잡이, 점멸등(blink) */
export function drawGrenade(ctx: Ctx, r: number, blink: boolean): void {
  ctx.fillStyle = '#2f3a1a';
  ellipse(ctx, 0, 0, r * 1.0, r * 0.82);
  ctx.fill();
  ctx.fillStyle = '#5d6b34';
  ellipse(ctx, -r * 0.08, -r * 0.08, r * 0.82, r * 0.64);
  ctx.fill();
  ctx.fillStyle = '#c9d1a0';
  ctx.fillRect(-r * 0.5, -r * 0.42, r * 0.3, r * 0.18);
  ctx.fillStyle = '#1a1a14';
  ctx.fillRect(r * 0.7, -r * 0.22, r * 0.5, r * 0.44); // 뇌관 머리
  ctx.fillStyle = blink ? '#ff4a3a' : '#2f3a1a';
  ctx.fillRect(r * 0.85, -r * 0.12, r * 0.22, r * 0.24);
}

/** 로켓 (+x 방향): 흰 탄체, 날개, 꼬리 불꽃(flicker 로 길이 변화) */
export function drawRocket(ctx: Ctx, r: number, flicker: boolean): void {
  const f = flicker ? 1.35 : 1;
  ctx.fillStyle = '#ff8a3a';
  ctx.beginPath();
  ctx.moveTo(-r * 1.1, -r * 0.34);
  ctx.lineTo(-r * (1.1 + 1.3 * f), 0);
  ctx.lineTo(-r * 1.1, r * 0.34);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffe08a';
  ctx.fillRect(-r * (1.1 + 0.5 * f), -r * 0.14, r * 0.5 * f, r * 0.28);
  ctx.fillStyle = '#7a828c';
  ctx.beginPath();
  ctx.moveTo(-r * 1.1, -r * 0.7);
  ctx.lineTo(-r * 0.5, -r * 0.3);
  ctx.lineTo(-r * 0.5, r * 0.3);
  ctx.lineTo(-r * 1.1, r * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#d8dde4';
  ctx.fillRect(-r * 1.0, -r * 0.3, r * 1.7, r * 0.6);
  ctx.fillStyle = '#3a4048';
  ctx.beginPath();
  ctx.moveTo(r * 0.7, -r * 0.3);
  ctx.lineTo(r * 1.25, 0);
  ctx.lineTo(r * 0.7, r * 0.3);
  ctx.closePath();
  ctx.fill();
}

/**
 * 처치 전리품 6종 (원점 중심, r = 반지름). 모양만으로 구분되도록 실루엣을 서로 다르게:
 * 시료 = 육각 결정, 합금 = 사다리꼴 주괴, 파편 = 들쭉날쭉한 쇳조각 + 주황 전선, 핵심 부품 = 사각 칩 + 녹색 등,
 * 희귀 원료 = 보라 결정 세 갈래, 유해 = 유리 표본통 속 보라 조직. glint 면 반짝임 점.
 */
export function drawLoot(ctx: Ctx, kind: LootKind, r: number, glint: boolean): void {
  const poly = (pts: [number, number][], color: string): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * r, y * r) : ctx.lineTo(x * r, y * r)));
    ctx.closePath();
    ctx.fill();
  };
  switch (kind) {
    case 'sample':
      drawSample(ctx, r * 0.8);
      break;
    case 'alloy':
      poly([[-1, 0.5], [-0.65, -0.45], [0.65, -0.45], [1, 0.5]], '#6f6a96');
      poly([[-0.8, 0.25], [-0.55, -0.45], [0.55, -0.45], [0.8, 0.25]], '#b9b4d6');
      poly([[-0.4, -0.3], [0.2, -0.3], [0.1, -0.12], [-0.45, -0.12]], '#efeaff');
      break;
    case 'fragment':
      poly([[-0.95, 0.2], [-0.5, -0.65], [0.1, -0.35], [0.75, -0.8], [0.95, 0.1], [0.4, 0.55], [-0.3, 0.7]], '#454c55');
      poly([[-0.7, 0.15], [-0.4, -0.45], [0.1, -0.2], [0.6, -0.55], [0.7, 0.05], [0.3, 0.38], [-0.25, 0.45]], '#7d858f');
      ctx.fillStyle = '#ff9a3a';
      ctx.fillRect(-r * 0.15, -r * 0.1, r * 0.9, r * 0.18);
      ctx.fillStyle = '#c9ced6';
      ctx.fillRect(-r * 0.55, -r * 0.3, r * 0.2, r * 0.2);
      break;
    case 'core':
      poly([[-0.85, -0.85], [0.85, -0.85], [0.85, 0.85], [-0.85, 0.85]], '#1a202a');
      poly([[-0.65, -0.65], [0.65, -0.65], [0.65, 0.65], [-0.65, 0.65]], '#2b3442');
      ctx.fillStyle = '#6cf08a';
      circle(ctx, 0, 0, r * 0.32);
      ctx.fill();
      ctx.fillStyle = '#d8ffe0';
      ctx.fillRect(-r * 0.1, -r * 0.1, r * 0.2, r * 0.2);
      // 핀
      ctx.fillStyle = '#6cf08a';
      for (const s of [-0.45, 0, 0.45]) {
        ctx.fillRect(-r * 1.05, s * r - r * 0.06, r * 0.22, r * 0.12);
        ctx.fillRect(r * 0.83, s * r - r * 0.06, r * 0.22, r * 0.12);
      }
      break;
    case 'rare':
      poly([[-0.1, 0.8], [-0.35, -0.2], [0, -1], [0.3, -0.2]], '#8a2fb8');
      poly([[-0.08, 0.6], [-0.22, -0.2], [0, -0.82], [0.16, -0.2]], '#e070ff');
      poly([[-0.2, 0.8], [-0.95, 0.1], [-0.75, -0.35], [-0.35, 0.2]], '#8a2fb8');
      poly([[0.1, 0.8], [0.9, 0.25], [0.8, -0.25], [0.35, 0.25]], '#e070ff');
      ctx.fillStyle = '#ffd8ff';
      ctx.fillRect(-r * 0.05, -r * 0.55, r * 0.12, r * 0.4);
      break;
    case 'specimen':
      // 유리 통 + 뚜껑, 속에 보라 조직
      poly([[-0.6, -0.75], [0.6, -0.75], [0.6, 0.9], [-0.6, 0.9]], '#9fd0e8');
      ctx.fillStyle = '#5a2f78';
      ellipse(ctx, 0, r * 0.25, r * 0.42, r * 0.5);
      ctx.fill();
      ctx.fillStyle = '#b36bdc';
      circle(ctx, -r * 0.12, r * 0.12, r * 0.18);
      ctx.fill();
      ctx.fillStyle = '#2c3a44';
      ctx.fillRect(-r * 0.75, -r * 1.0, r * 1.5, r * 0.32);
      ctx.fillStyle = '#e8f6ff';
      ctx.fillRect(-r * 0.45, -r * 0.55, r * 0.14, r * 0.9);
      break;
  }
  if (glint) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(r * 0.35, -r * 0.75, r * 0.2, r * 0.2);
    ctx.fillRect(r * 0.25, -r * 0.65, r * 0.4, r * 0.06);
  }
}

/** 정수 시드 → 결정적 해시 (배경 장식 배치용) */
export function hash2(a: number, b: number): number {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * 도시 외곽 바닥 타일 한 장 (국소 좌표 0..tile). 아스팔트 바탕 위에 외계 오염 흔적·균열·파편을 seed 로 배치한다.
 * 장식 전용이며 이동·충돌에 영향을 주지 않는다.
 */
export function drawGroundTile(ctx: Ctx, tile: number, seed: number): void {
  const h = hash2(seed, 9173);
  const k = tile / 128; // 장식 좌표는 128 기준으로 설계
  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, tile, tile);
  // 외계 오염 흔적
  if (seed % 5 === 2) {
    const cx = (24 + ((h >>> 4) % 80)) * k;
    const cy = (24 + ((h >>> 11) % 80)) * k;
    ctx.fillStyle = COLORS.stain;
    ctx.beginPath();
    ctx.ellipse(cx, cy, (26 + (h % 14)) * k, (16 + ((h >>> 7) % 10)) * k, ((h >>> 3) % 6) * 0.5, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 22 * k, cy + 12 * k, 7 * k, 0, TAU);
    ctx.arc(cx - 20 * k, cy - 9 * k, 5 * k, 0, TAU);
    ctx.fill();
  }
  // 균열
  if (seed % 4 === 0 || seed % 7 === 5) {
    const cx = (20 + ((h >>> 5) % 88)) * k;
    const cy = (20 + ((h >>> 12) % 88)) * k;
    ctx.strokeStyle = COLORS.debris;
    ctx.lineWidth = 2 * k;
    ctx.beginPath();
    ctx.moveTo(cx - 22 * k, cy - 6 * k);
    ctx.lineTo(cx - 6 * k, cy + 4 * k);
    ctx.lineTo(cx + 8 * k, cy - 3 * k);
    ctx.lineTo(cx + 24 * k, cy + 9 * k);
    ctx.moveTo(cx + 8 * k, cy - 3 * k);
    ctx.lineTo(cx + 12 * k, cy - 16 * k);
    ctx.stroke();
  }
  // 파편
  if (seed % 3 === 1) {
    ctx.fillStyle = COLORS.debris;
    for (let i = 0; i < 3; i++) {
      const px = (10 + ((h >>> (i * 5)) % 104)) * k;
      const py = (10 + ((h >>> (i * 5 + 9)) % 104)) * k;
      const sz = (3 + ((h >>> (i * 3)) % 5)) * k;
      ctx.fillRect(px, py, sz, sz * 0.7);
    }
  }
}
