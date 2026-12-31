// 느린 컴퓨터를 위해 그림 해상도와 효과 양을 저절로 줄이는 단계 (결정 119, 19 문서 11절).
// 실제 프레임 간격만 보고 정한다. 시뮬레이션 규칙과 적의 수, 위험 예고는 어느 단계에서도 바뀌지 않는다.

/** 0 = 그대로, 1 = 조금 줄임, 2 = 많이 줄임 */
export type LoadLevel = 0 | 1 | 2;

export const LOAD = {
  /** 이 시간(ms)마다 평균을 낸다 */
  windowMs: 1000,
  /** 평균 프레임이 이보다 길면 한 단계 줄인다 (초당 50장 아래) */
  slowMs: 20,
  /** 평균 프레임이 이보다 짧은 채로 calmSec 이 지나면 한 단계 되돌린다 (60Hz 화면의 한 장은 16.7ms) */
  fastMs: 17.5,
  /** 되돌리기까지 기다리는 시간(초). 되돌렸다가 다시 느려지면 두 배로 늘려, 단계가 오락가락하지 않게 한다 */
  calmSec: 15,
  calmMaxSec: 240,
  /** 이보다 긴 간격은 창을 옮겼거나 컴퓨터가 멈춘 것이라 세지 않는다 (ms) */
  gapMs: 500,
} as const;

/** 단계마다 캔버스가 넘지 않는 픽셀 수. 2880×1800 화면은 518만 픽셀이다 */
export const PIXEL_BUDGET: Record<LoadLevel, number> = { 0: Infinity, 1: 2_400_000, 2: 1_300_000 };
/** 단계마다 효과 양(입자, 얼룩, 연기, 글자)에 곱하는 값 */
export const LOAD_FX: Record<LoadLevel, number> = { 0: 1, 1: 0.65, 2: 0.4 };

export class FrameLoad {
  level: LoadLevel = 0;
  private sum = 0;
  private frames = 0;
  private calm = 0;
  private wait: number = LOAD.calmSec;
  private lowered = false;
  /** 바꾼 직후의 한 구간은 바꾸는 비용이 섞이므로 보지 않는다 */
  private settle = true;

  /** 전투 중의 프레임 간격(ms)을 알린다. 단계가 바뀌면 true */
  note(ms: number): boolean {
    if (ms > LOAD.gapMs) return false;
    this.sum += ms;
    this.frames++;
    if (this.sum < LOAD.windowMs) return false;
    const mean = this.sum / this.frames;
    const span = this.sum / 1000;
    this.sum = 0;
    this.frames = 0;
    if (this.settle) {
      this.settle = false;
      return false;
    }
    if (mean > LOAD.slowMs) {
      this.calm = 0;
      if (this.level === 2) return false;
      if (this.lowered) this.wait = Math.min(LOAD.calmMaxSec, this.wait * 2);
      this.lowered = false;
      return this.set((this.level + 1) as LoadLevel);
    }
    this.calm = mean < LOAD.fastMs ? this.calm + span : 0;
    if (this.level === 0 || this.calm < this.wait) return false;
    this.lowered = true;
    return this.set((this.level - 1) as LoadLevel);
  }

  /** 자동 조절을 끄면 처음으로 돌아간다. 단계가 바뀌면 true */
  reset(): boolean {
    this.sum = this.frames = this.calm = 0;
    this.wait = LOAD.calmSec;
    this.lowered = false;
    return this.level !== 0 && this.set(0);
  }

  private set(level: LoadLevel): boolean {
    this.level = level;
    this.calm = 0;
    this.settle = true;
    return true;
  }
}

/** 화면 전체가 함께 보는 값 하나 */
export const frameLoad = new FrameLoad();

/** 캔버스 배율: 화면 배율(최대 2)을 쓰되 지금 단계의 픽셀 수를 넘지 않는다 */
export function canvasRatio(width: number, height: number, devicePixelRatio: number, level: LoadLevel): number {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  return Math.min(dpr, Math.sqrt(PIXEL_BUDGET[level] / Math.max(1, width * height)));
}
