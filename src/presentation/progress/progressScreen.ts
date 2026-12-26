// 진행 상황 화면 (결정 118, 19 문서 9절). 지구본 위에 전체 화면으로 뜬다.
import './progress.css';
import type { ProgressGo, ProgressPic, ProgressRushTarget, ProgressView } from './model';

export interface ProgressScreenActions {
  /** 그 일을 하는 화면으로 간다 (화면은 스스로 닫힌다) */
  go(go: ProgressGo): void;
  /** 서둘러 끝낸다. 소유자가 규칙을 적용한 뒤 update 한다 */
  rush(target: ProgressRushTarget): void;
  /** 대원·파일럿·기체 그림. 다른 그림은 art/artView 가 그린다 */
  person?(pic: ProgressPic): HTMLElement | null;
  closed(): void;
}

export class ProgressScreen {
  private readonly root = document.createElement('div');
  view: ProgressView | null = null;

  constructor(
    private readonly host: HTMLElement,
    private readonly actions: ProgressScreenActions,
  ) {}

  get visible(): boolean {
    return this.root.isConnected;
  }

  open(view: ProgressView): void {
    this.view = view;
    if (!this.visible) this.host.append(this.root);
  }

  update(view: ProgressView): void {
    this.view = view;
  }

  /** notify 가 false 면 closed 를 부르지 않는다 (다른 화면으로 넘어갈 때) */
  close(notify = true): void {
    if (!this.visible) return;
    this.root.remove();
    if (notify) this.actions.closed();
  }
}
