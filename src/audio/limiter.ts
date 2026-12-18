// 발음(voice) 제한: 연사·대량 처치로 같은 소리가 한꺼번에 쌓여 클리핑·과부하가 나지 않게 막는다.
// Web Audio 를 모르는 순수 로직이라 단위 테스트로 검증한다.

export interface VoicePolicy {
  /** 같은 소리가 동시에 울릴 수 있는 최대 수 */
  maxVoices: number;
  /** 같은 소리를 다시 시작할 수 있는 최소 간격(초) */
  minInterval: number;
  /**
   * 우선순위. 0 = 반복 소리(사격·피격), 1 = 일반, 2 = 중요(프레임 예산 무시),
   * 3 = 필수(쓰러짐·전사 등, 전체 발음 상한도 무시). 같은 소리 동시 수 제한은 항상 지킨다.
   */
  priority: 0 | 1 | 2 | 3;
}

export interface LimiterOptions {
  /** 한 프레임(update 호출 1회)에 새로 시작할 수 있는 소리 수 */
  frameBudget: number;
  /** 동시에 울리는 전체 발음 상한 */
  totalVoices: number;
}

export const DEFAULT_LIMITER: LimiterOptions = { frameBudget: 10, totalVoices: 40 };

export type RejectReason = 'interval' | 'voices' | 'frame' | 'total';

export class VoiceLimiter {
  /** 소리별로 울리고 있는 발음의 종료 시각 */
  private active = new Map<string, number[]>();
  private lastStart = new Map<string, number>();
  private startedThisFrame = 0;
  private total = 0;
  /** 거부 사유별 누계 (검증·계측용) */
  readonly rejected: Record<RejectReason, number> = { interval: 0, voices: 0, frame: 0, total: 0 };

  constructor(readonly options: LimiterOptions = DEFAULT_LIMITER) {}

  /** 새 프레임 시작. 프레임 예산을 되돌리고 끝난 발음을 정리한다. */
  beginFrame(now: number): void {
    this.startedThisFrame = 0;
    this.prune(now);
  }

  private prune(now: number): void {
    let total = 0;
    for (const [id, ends] of this.active) {
      let w = 0;
      for (const e of ends) if (e > now) ends[w++] = e;
      ends.length = w;
      if (w === 0) this.active.delete(id);
      total += w;
    }
    this.total = total;
  }

  /** 지금 이 소리를 시작해도 되는지 판단하고, 된다면 기록한다. */
  tryStart(id: string, now: number, duration: number, policy: VoicePolicy): RejectReason | null {
    const last = this.lastStart.get(id);
    if (last !== undefined && now - last < policy.minInterval) return this.reject('interval');
    let ends = this.active.get(id);
    if (ends) {
      // 이번 프레임 안에서 끝난 발음은 바로 비운다
      let w = 0;
      for (const e of ends) if (e > now) ends[w++] = e;
      this.total -= ends.length - w;
      ends.length = w;
      if (w >= policy.maxVoices) return this.reject('voices');
    }
    if (policy.priority < 2 && this.startedThisFrame >= this.options.frameBudget) return this.reject('frame');
    if (policy.priority < 3 && this.total >= this.options.totalVoices) return this.reject('total');
    if (!ends) {
      ends = [];
      this.active.set(id, ends);
    }
    ends.push(now + duration);
    this.lastStart.set(id, now);
    this.startedThisFrame++;
    this.total++;
    return null;
  }

  private reject(reason: RejectReason): RejectReason {
    this.rejected[reason]++;
    return reason;
  }

  /** 현재 울리고 있는 발음 수 (마지막 정리 시점 기준) */
  get activeVoices(): number {
    return this.total;
  }

  voicesOf(id: string): number {
    return this.active.get(id)?.length ?? 0;
  }

  reset(): void {
    this.active.clear();
    this.lastStart.clear();
    this.startedThisFrame = 0;
    this.total = 0;
  }
}
