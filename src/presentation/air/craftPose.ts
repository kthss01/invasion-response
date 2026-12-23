// 표시 전용 자세: 기수가 도는 빠르기로 기울기를 정하고, 회피 기동 때는 한 바퀴 구른다.
// 시뮬레이션 값을 읽기만 한다. 같은 입력을 순서대로 넣으면 같은 기울기가 나온다.
import { AIR_CONTROL } from '../../content/aircraft';

export interface PoseInput {
  id: string;
  heading: number;
  dashLeft: number;
  /** 회피 방향 (월드) */
  dashX: number;
  dashY: number;
}

const MAX_BANK = 1.05;
/** 선회 1rad/s 당 기울기(rad) */
const BANK_PER_TURN = 0.17;

interface Track {
  heading: number;
  time: number;
  bank: number;
}

export class CraftPoser {
  private tracks = new Map<string, Track>();

  /** 기울기(rad). time 은 전투 시각(초)이며 멈춰 있으면 마지막 기울기를 유지한다 */
  roll(c: PoseInput, time: number): number {
    let t = this.tracks.get(c.id);
    if (!t || time < t.time) {
      t = { heading: c.heading, time, bank: 0 };
      this.tracks.set(c.id, t);
    }
    const dt = time - t.time;
    if (dt > 0) {
      let d = c.heading - t.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      // 오른쪽(시계 방향)으로 돌면 오른 날개가 내려간다
      const want = Math.max(-MAX_BANK, Math.min(MAX_BANK, (-d / dt) * BANK_PER_TURN));
      t.bank += (want - t.bank) * Math.min(1, dt * 9);
      t.heading = c.heading;
      t.time = time;
    }
    if (c.dashLeft > 0) {
      const side = Math.cos(c.heading) * c.dashY - Math.sin(c.heading) * c.dashX;
      const k = 1 - c.dashLeft / AIR_CONTROL.rollTime;
      return t.bank + (side > 0 ? -1 : 1) * k * Math.PI * 2;
    }
    return t.bank;
  }
}
