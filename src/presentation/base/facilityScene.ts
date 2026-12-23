// 시설 화면 머리의 작은 방 그림 (결정 57). 지하 기지 단면도의 방(basebuild/rooms·surface)을 그대로 다시 쓴다.
// 픽셀 하나를 화면 3px 로 맞춰 정수배만 쓴다. 문서에 붙어 있는 동안만 초당 10번 그리고, 움직임 줄이기면 한 번만 그린다.
import type { FacilityId } from '../../content/facilities';
import type { BaseActivity } from '../basebuild/model';
import { CELL_H, CELL_W, Pen, U, hash } from '../basebuild/pixel';
import { drawFacilityRoom, emptyCave } from '../basebuild/rooms';
import { drawGroundRoom, groundRoomSize, type GroundRoomId } from '../basebuild/surface';
import { el } from './viewParts';

/** 방 하나: 지하 시설(아직 없으면 빈 굴로 보인다) 또는 지상 고정 방 */
export type SceneRoom = { facility: FacilityId; built: boolean; name: string } | { ground: GroundRoomId; name: string };

/** 원본 픽셀 하나의 화면 크기 */
const PX = 3;
const FRAME_MS = 100;
const EPOCH = typeof performance !== 'undefined' ? performance.now() : 0;

function sizeOf(room: SceneRoom): { w: number; h: number } {
  return 'ground' in room ? groundRoomSize(room.ground) : { w: CELL_W, h: CELL_H };
}

function drawRoom(p: Pen, room: SceneRoom, t: number, activity: BaseActivity | undefined): void {
  if ('ground' in room) {
    drawGroundRoom(p, room.ground, t, false);
    return;
  }
  const seed = hash(room.facility.length, 57);
  if (room.built) drawFacilityRoom(p, room.facility, { t, seed, activity, thermal: false });
  else emptyCave(p, t, seed, false);
}

export function facilityScene(rooms: readonly SceneRoom[], activity?: BaseActivity): HTMLElement {
  const wrap = el('div', 'fac-scene');
  const dpr = Math.max(1, Math.ceil(window.devicePixelRatio || 1));
  const paints: ((t: number) => void)[] = [];
  for (const room of rooms) {
    const { w, h } = sizeOf(room);
    const canvas = el('canvas', undefined, undefined, { role: 'img', 'aria-label': 'built' in room && !room.built ? `${room.name} (아직 없음)` : room.name });
    canvas.width = w * PX * dpr;
    canvas.height = h * PX * dpr;
    canvas.style.width = `${w * PX}px`;
    canvas.style.height = `${h * PX}px`;
    const fig = el('figure', 'built' in room && !room.built ? 'unbuilt' : undefined);
    fig.append(canvas);
    if ('built' in room && !room.built) fig.append(el('figcaption', undefined, `${room.name} 없음`));
    wrap.append(fig);
    const g = canvas.getContext('2d');
    if (!g) continue;
    // Pen 은 픽셀 하나를 U(2) 로 그리므로 PX 배율로 맞춘다
    const k = (PX / U) * dpr;
    paints.push((t) => {
      g.setTransform(k, 0, 0, k, 0, 0);
      drawRoom(new Pen(g), room, t, activity);
    });
  }
  const paint = (): void => paints.forEach((f) => f((performance.now() - EPOCH) / 1000));
  paint();
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return wrap;
  let last = 0;
  let waits = 0;
  let attached = false;
  const tick = (now: number): void => {
    if (!wrap.isConnected) {
      if (attached || ++waits > 300) return; // 다시 그려져 떨어졌다
    } else {
      attached = true;
      if (now - last >= FRAME_MS && wrap.getClientRects().length > 0) {
        last = now;
        paint();
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return wrap;
}
