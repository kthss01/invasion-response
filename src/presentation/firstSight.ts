// 첫 조우 드러내기 (03 적 설계 4.2, 개정 2). 표시 계층 전용 — 시뮬레이션 상태를 바꾸지 않는다.
// 새 외형(또는 새 군중 계통)이 처음 화면에 들어오면 그 첫 무리 둘레에 흰 고리를 두 번 펄스하고,
// 무전 한 줄을 대기열에 넣는다(앱이 takeFirstSights 로 꺼내 무전 배너에 띄운다).
// 0.5초 감속은 앱(시간 진행) 쪽 일이며, 캠페인의 "조우함" 기록은 setKnown 으로 받아 다시 띄우지 않는다.
// 애니메이션은 시뮬레이션 시간 기준(일시정지 중 멈춤).
import { ALIEN_SKIN_NAMES, FIRST_SIGHT, alienDisplayName } from '../content/content';
import type { AlienKind, AlienSkin } from '../content/visuals';

export interface FirstSight {
  /** 조우 키: 외형 ID(chaser·runner·brute·boss·spitter) 또는 계통 군중('@infested'·'@machine') */
  key: string;
  /** 임시 분류명 */
  name: string;
  /** 무전 한 줄 */
  radio: string;
  /** 대응 한 줄 (첫 조우 카드용) */
  counter: string;
  /** 첫 무리 중심 (월드 좌표) */
  x: number;
  y: number;
}

interface Pending {
  key: string;
  sx: number;
  sy: number;
  n: number;
  pts: { x: number; y: number; r: number }[];
}

interface Reveal {
  x: number;
  y: number;
  radius: number;
  t0: number;
}

/** 고리 한 번의 길이(초)와 두 번째 고리 지연 */
export const REVEAL = { pulseSec: 0.55, gapSec: 0.4, pulses: 2, minRadius: 40, pad: 22 };

/** 외형 + 계통 → 조우 키 (선발대·특수 적은 외형 ID, 그 밖 계통 군중은 '@계통') */
export function sightKey(look: AlienKind, skin: AlienSkin): string {
  return skin === 'vanguard' ? look : `@${skin}`;
}

function sightName(key: string): string {
  if (key.startsWith('@')) {
    const skin = key.slice(1) as AlienSkin;
    return ALIEN_SKIN_NAMES[skin]?.chaser ?? key;
  }
  return alienDisplayName(key as AlienKind);
}

export class FirstSightTracker {
  private run: object | null = null;
  private known = new Set<string>();
  private seen = new Set<string>();
  private pending: Pending[] = [];
  private reveals: Reveal[] = [];
  private queue: FirstSight[] = [];

  /** 캠페인에서 이미 조우한 키 (다시 띄우지 않는다). 다음 런부터 적용 */
  setKnown(keys: Iterable<string>): void {
    this.known = new Set(keys);
    for (const k of this.known) this.seen.add(k);
  }

  /** 렌더 프레임 시작: 런이 바뀌면 이번 런의 조우 기록을 비운다 */
  begin(run: object): void {
    if (run === this.run) return;
    this.run = run;
    this.seen = new Set(this.known);
    this.pending = [];
    this.reveals = [];
  }

  /** 화면 안의 적 하나 (키 계산은 호출하는 쪽). 이미 본 키면 즉시 돌아간다 */
  see(key: string, x: number, y: number, r: number): void {
    if (this.seen.has(key)) {
      // 같은 프레임에 처음 본 키라면 무리에 더한다
      for (const p of this.pending) {
        if (p.key === key) {
          p.sx += x;
          p.sy += y;
          p.n += 1;
          p.pts.push({ x, y, r });
        }
      }
      return;
    }
    this.seen.add(key);
    if (!FIRST_SIGHT[key]) return;
    this.pending.push({ key, sx: x, sy: y, n: 1, pts: [{ x, y, r }] });
  }

  /** 프레임 끝: 이번 프레임에 처음 본 무리를 고리·무전으로 확정한다 */
  flush(time: number): void {
    for (const p of this.pending) {
      const cx = p.sx / p.n;
      const cy = p.sy / p.n;
      let far = 0;
      for (const q of p.pts) far = Math.max(far, Math.hypot(q.x - cx, q.y - cy) + q.r);
      this.reveals.push({ x: cx, y: cy, radius: Math.max(REVEAL.minRadius, far + REVEAL.pad), t0: time });
      const text = FIRST_SIGHT[p.key];
      this.queue.push({ key: p.key, name: sightName(p.key), radio: text.radio, counter: text.counter, x: cx, y: cy });
    }
    this.pending.length = 0;
  }

  /** 흰 고리 펄스 (두 번) */
  draw(ctx: CanvasRenderingContext2D, time: number): void {
    if (this.reveals.length === 0) return;
    const total = REVEAL.gapSec * (REVEAL.pulses - 1) + REVEAL.pulseSec;
    for (let i = this.reveals.length - 1; i >= 0; i--) {
      const rv = this.reveals[i];
      const dt = time - rv.t0;
      if (dt > total || dt < 0) {
        this.reveals.splice(i, 1);
        continue;
      }
      for (let k = 0; k < REVEAL.pulses; k++) {
        const t = (dt - k * REVEAL.gapSec) / REVEAL.pulseSec;
        if (t < 0 || t > 1) continue;
        ctx.strokeStyle = `rgba(255, 255, 255, ${(1 - t) * 0.9})`;
        ctx.lineWidth = 4 - t * 2;
        ctx.beginPath();
        ctx.arc(rv.x, rv.y, rv.radius * (0.75 + t * 0.45), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }

  /** 대기 중인 첫 조우를 꺼낸다 (앱: 무전 배너·감속·조우 기록) */
  take(): FirstSight[] {
    if (this.queue.length === 0) return [];
    const out = this.queue;
    this.queue = [];
    return out;
  }

  /** 검증용: 이번 런에서 본 키 */
  seenKeys(): string[] {
    return [...this.seen];
  }
}
