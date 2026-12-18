// 균일 격자 공간 해시. 매 스텝 재구성하고 범위 근처 셀의 후보만 조회한다.
// 셀 배열은 재사용해 매 프레임 할당을 줄인다.
export interface Positioned {
  x: number;
  y: number;
  radius: number;
}

export class SpatialHash<T extends Positioned> {
  private cells = new Map<number, T[]>();
  private used: T[][] = [];

  constructor(private readonly cellSize: number) {}

  private key(cx: number, cy: number): number {
    // 좌표 범위 ±2^15 셀 안에서 충돌 없는 정수 키
    return (cx + 32768) * 65536 + (cy + 32768);
  }

  clear(): void {
    for (const arr of this.used) arr.length = 0;
    this.used.length = 0;
    // 빈 셀이 너무 많이 쌓이면 정리
    if (this.cells.size > 4096) this.cells.clear();
  }

  insert(item: T): void {
    const cx = Math.floor(item.x / this.cellSize);
    const cy = Math.floor(item.y / this.cellSize);
    const k = this.key(cx, cy);
    let arr = this.cells.get(k);
    if (!arr) {
      arr = [];
      this.cells.set(k, arr);
    }
    if (arr.length === 0) this.used.push(arr);
    arr.push(item);
  }

  /**
   * (x, y) 중심 반경 r 범위와 셀이 겹치는 모든 항목을 out 에 담는다.
   * 정밀 거리 검사는 호출 측에서 한다. 항목 반지름은 maxItemRadius 로 보정한다.
   */
  query(x: number, y: number, r: number, out: T[], maxItemRadius = 0): T[] {
    out.length = 0;
    const rr = r + maxItemRadius;
    const minX = Math.floor((x - rr) / this.cellSize);
    const maxX = Math.floor((x + rr) / this.cellSize);
    const minY = Math.floor((y - rr) / this.cellSize);
    const maxY = Math.floor((y + rr) / this.cellSize);
    for (let cx = minX; cx <= maxX; cx++) {
      for (let cy = minY; cy <= maxY; cy++) {
        const arr = this.cells.get(this.key(cx, cy));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) out.push(arr[i]);
      }
    }
    return out;
  }
}
