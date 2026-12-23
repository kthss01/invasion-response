// 테스트 모드 런 도구 막대 (결정 40·75): 멈춤·처음부터 다시·무적·게임 속도·적 생성 정지·적 즉시 생성·즉시 탈출·실험 종료.
// 테스트 모드 런에서만 뜬다. 캠페인 런에는 만들지 않는다. 동작은 소유자(src/app/sandboxFlow.ts)가 받는다.
import { alienDisplayName } from '../../content/content';
import { SANDBOX_SPEEDS, type SandboxAssist } from '../../sandbox/config';
import { SANDBOX_SPAWN_KINDS, type SandboxSpawnKind } from '../../sandbox/tools';
import { button, el, toggle } from './dom';

export interface ToolbarActions {
  setAssist(patch: Partial<SandboxAssist>): void;
  /** 지상 전용 */
  spawn?(kind: SandboxSpawnKind, count: number, elite: boolean): void;
  /** 없으면 버튼을 내지 않는다 (기지 방어전에는 수송기가 없다) */
  extract?(): void;
  hurry?(): void;
  /** 실험 종료 (지상: 결과 요약, 공중: 철수) */
  end(): void;
  /** 멈춤·계속 (결정 75) */
  setPaused(paused: boolean): void;
  /** 같은 설정·같은 시드로 처음부터 다시 (결과 화면을 거치지 않는다) */
  restart(): void;
}

const SPAWN_NAMES: Record<SandboxSpawnKind, string> = {
  chaser: alienDisplayName('chaser'),
  runner: alienDisplayName('runner'),
  brute: alienDisplayName('brute'),
  spitter: alienDisplayName('spitter'),
  glider: '강하체',
  controller: '통제체',
  trooper: '강습체',
  breaker: '돌파체',
  commander: '지휘 개체',
  boss: alienDisplayName('boss'),
};

export class SandboxToolbar {
  readonly root: HTMLElement;
  private assist: SandboxAssist;
  private kind: SandboxSpawnKind = 'chaser';
  private elite = false;
  private collapsed = false;
  private paused = false;

  constructor(
    host: HTMLElement,
    private readonly lab: 'ground' | 'air',
    assist: SandboxAssist,
    private readonly actions: ToolbarActions,
  ) {
    this.assist = { ...assist };
    this.root = el('aside', `sbx-toolbar lab-${lab}`, undefined, { 'aria-label': '테스트 모드 도구' });
    host.append(this.root);
    this.render();
  }

  remove(): void {
    this.root.remove();
  }

  private set(patch: Partial<SandboxAssist>): void {
    this.assist = { ...this.assist, ...patch };
    this.actions.setAssist(patch);
    this.render();
  }

  private render(): void {
    const a = this.assist;
    const head = el('div', 'sbx-tb-head');
    head.append(
      el('b', undefined, '■ 테스트 모드'),
      button(this.collapsed ? '펼치기' : '접기', () => {
        this.collapsed = !this.collapsed;
        this.render();
      }, 'sbx-mini', { 'data-action': 'toolbar-collapse' }),
    );
    const parts: HTMLElement[] = [head];
    if (!this.collapsed) {
      parts.push(el('small', 'sbx-tb-note', '결과는 캠페인에 반영되지 않음'));
      const run = el('div', 'sbx-tb-run');
      run.append(
        button(this.paused ? '▶ 계속' : '❚❚ 멈춤', () => {
          this.paused = !this.paused;
          this.actions.setPaused(this.paused);
          this.render();
        }, `sbx-mini${this.paused ? ' on' : ''}`, { 'data-action': 'tb-pause', 'aria-pressed': String(this.paused) }),
        button('↺ 처음부터 다시', () => this.actions.restart(), 'sbx-mini', { 'data-action': 'tb-restart' }),
      );
      parts.push(run);
      parts.push(toggle('무적', a.invincible, (v) => this.set({ invincible: v }), 'tb-invincible'));
      const speeds = el('div', 'sbx-tb-speeds', undefined, { role: 'group', 'aria-label': '게임 속도' });
      for (const n of SANDBOX_SPEEDS) speeds.append(button(`${n}×`, () => this.set({ speed: n }), `sbx-mini${a.speed === n ? ' on' : ''}`, { 'data-speed': String(n), 'aria-pressed': String(a.speed === n) }));
      parts.push(speeds);
      if (this.lab === 'ground') {
        parts.push(toggle('적 생성 정지', a.spawnPaused, (v) => this.set({ spawnPaused: v }), 'tb-spawnPaused'));
        const kinds = el('div', 'sbx-tb-kinds', undefined, { role: 'group', 'aria-label': '생성할 적' });
        for (const k of SANDBOX_SPAWN_KINDS) {
          kinds.append(button(SPAWN_NAMES[k], () => {
            this.kind = k;
            this.render();
          }, `sbx-mini${this.kind === k ? ' on' : ''}`, { 'data-spawn-kind': k, 'aria-pressed': String(this.kind === k) }));
        }
        parts.push(kinds);
        const counts = el('div', 'sbx-tb-counts');
        for (const n of [1, 5, 20]) counts.append(button(`+${n}`, () => this.actions.spawn?.(this.kind, n, this.elite), 'sbx-mini', { 'data-spawn': String(n) }));
        counts.append(
          button(this.elite ? '정예 켬' : '정예 끔', () => {
            this.elite = !this.elite;
            this.render();
          }, `sbx-mini${this.elite ? ' on' : ''}`, { 'data-action': 'tb-elite' }),
        );
        parts.push(counts);
        if (this.actions.extract) parts.push(button('탈출 요청 (수송기 호출)', () => this.actions.extract?.(), 'sbx-mini wide', { 'data-action': 'tb-extract' }));
        if (this.actions.hurry) parts.push(button('수송기 즉시 착륙', () => this.actions.hurry?.(), 'sbx-mini wide', { 'data-action': 'tb-hurry' }));
      }
      parts.push(button(this.lab === 'ground' ? '실험 종료 → 결과' : '철수 → 결과', () => this.actions.end(), 'sbx-mini wide danger', { 'data-action': 'tb-end' }));
    }
    this.root.classList.toggle('collapsed', this.collapsed);
    this.root.classList.toggle('paused', this.paused);
    this.root.replaceChildren(...parts);
  }
}
