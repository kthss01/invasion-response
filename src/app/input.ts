// 키보드 입력 수집. 이동 키는 누름 상태로, 그 외 동작 키는 keydown 이벤트로 전달한다.

const MOVE_KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1],
  ArrowUp: [0, -1],
  KeyS: [0, 1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  ArrowLeft: [-1, 0],
  KeyD: [1, 0],
  ArrowRight: [1, 0],
};

/** true 를 반환하면 키를 처리한 것으로 보고 브라우저 기본 동작(포커스된 버튼 클릭 등)을 막는다. */
export type ActionHandler = (code: string, e: KeyboardEvent) => boolean;

export class Input {
  private held = new Set<string>();
  private handler: ActionHandler | null = null;
  private release: ((code: string) => void) | null = null;

  constructor(target: Window) {
    target.addEventListener('keydown', (e) => {
      if (e.code in MOVE_KEYS || e.code === 'Space') e.preventDefault();
      if (e.code in MOVE_KEYS) this.held.add(e.code);
      if (e.repeat) {
        // 길게 누른 Enter/Space 가 버튼을 반복 클릭하지 않도록 막는다.
        if (e.code === 'Enter' || e.code === 'Space') e.preventDefault();
        return;
      }
      if (this.handler && this.handler(e.code, e)) e.preventDefault();
    });
    target.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      this.release?.(e.code);
    });
    // 포커스를 잃으면 눌린 키가 계속 눌린 상태로 남지 않도록 초기화한다.
    target.addEventListener('blur', () => this.clear());
  }

  onAction(handler: ActionHandler): void {
    this.handler = handler;
  }

  /** 키를 뗐을 때 (길게 눌러 겨누는 투척) */
  onRelease(handler: (code: string) => void): void {
    this.release = handler;
  }

  clear(): void {
    this.held.clear();
  }

  /** 정규화 전 이동 벡터. 반대 방향 키를 동시에 누르면 상쇄된다. */
  moveVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    for (const code of this.held) {
      const v = MOVE_KEYS[code];
      x += v[0];
      y += v[1];
    }
    return { x: Math.sign(x), y: Math.sign(y) };
  }
}
