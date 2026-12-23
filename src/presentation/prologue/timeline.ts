// 프롤로그 재생 계산: 시각 → 카메라·층의 자리와 밝기, 장면 넘기기, 길게 눌러 건너뛰기. DOM 없이 검사할 수 있다.
import type { CameraKey, PrologueLayer, PrologueScene } from './scenes';

/** 건너뛰기 키를 누르고 있어야 하는 시간(초) [잠정] */
export const SKIP_HOLD_SEC = 0.6;

export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 천천히 출발해 천천히 멈춘다 */
export const ease = (k: number): number => k * k * (3 - 2 * k);

/** 장면 시작 뒤 t 초의 카메라. still(움직임 줄이기)이면 끝 자리에 멈춘 그림 */
export function cameraAt(scene: PrologueScene, t: number, still = false): CameraKey {
  const { from, to } = scene.camera;
  const k = still ? 1 : ease(clamp01(t / scene.hold));
  return { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, zoom: from.zoom + (to.zoom - from.zoom) * k };
}

/** 층의 어긋남(넓은 장면의 아트 픽셀)과 밝기 */
export function layerAt(layer: PrologueLayer, scene: PrologueScene, t: number, still = false): { x: number; y: number; alpha: number } {
  const cam = cameraAt(scene, t, still);
  const depth = layer.depth ?? 1;
  const k = still ? 1 : clamp01(t / scene.hold);
  const [dx, dy] = layer.drift ?? [0, 0];
  let alpha = layer.alpha ?? 1;
  if (layer.pulse && !still) {
    const { min, period, phase = 0 } = layer.pulse;
    alpha *= min + (1 - min) * (0.5 + 0.5 * Math.cos((t / period + phase) * Math.PI * 2));
  }
  return { x: -cam.x * depth + dx * k, y: -cam.y * depth + dy * k, alpha };
}

/** 이 층이 움직이는 동안 원래 자리에서 가장 멀리 벗어나는 거리. 여백(STAGE_MARGIN)보다 작아야 가장자리가 비지 않는다 */
export function layerReach(layer: PrologueLayer, scene: PrologueScene): number {
  let far = 0;
  for (let i = 0; i <= 20; i++) {
    const p = layerAt(layer, scene, (scene.hold * i) / 20);
    far = Math.max(far, Math.abs(p.x), Math.abs(p.y));
  }
  return far;
}

/** 다음 장. 마지막 장에서는 null (프롤로그 끝) */
export function nextIndex(index: number, count: number): number | null {
  return index + 1 < count ? index + 1 : null;
}
