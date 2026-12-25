// 강화 병사 그림 진입점. 렌더러는 이 클래스만 부른다: note(이벤트) → drawGround(적 아래) → drawOver(대원 위) → drawLabels(글).
// 상태와 이벤트를 읽기만 하며 강화 병사가 없는 작전에서는 거의 아무 일도 하지 않는다.
import { abilityName } from '../../content/cellText';
import { findPsiAbility, psiCastText } from '../../content/psi';
import type { GameEvent, RunState } from '../../simulation/state';
import type { Callouts } from '../fx/callout';
import type { FxKit } from '../fx/kit';
import { drawCoilArc, drawMechAir, drawMechGround, punchHit, shockWave } from './mechFx';
import type { MechLook } from './mechBody';
import { MECH_INK, MechMoves } from './mechMoves';
import { drawMechDown, noteMechAct } from './mechView';
import { PSI_INK, PsiFx } from './psiFx';
import { asEnhanced, inSuit, mechLookOf, mechOf } from './sources';

type InView = (x: number, y: number, m: number) => boolean;
const MAX_WRECKS = 4;

export class EnhancedView {
  readonly psi: PsiFx;
  readonly mech: MechMoves;
  private wrecks: { id: string; x: number; y: number; look: MechLook }[] = [];
  /** 마지막으로 본 슈트 모습 (빼낸 뒤 잔해를 그릴 때 쓴다) */
  private looks = new Map<number, MechLook>();
  private coils: { index: number; left: number }[] = [];
  private lastTime = 0;
  private state: RunState | null = null;

  constructor(
    private readonly kit: FxKit,
    /** 능력 이름표를 띄우는 곳. 없으면(미리보기) 띄우지 않는다 */
    readonly callouts?: Callouts,
  ) {
    this.psi = new PsiFx(kit);
    this.mech = new MechMoves(kit);
  }

  reset(): void {
    this.psi.clear();
    this.mech.clear();
    this.wrecks.length = this.coils.length = 0;
    this.looks.clear();
    this.state = null;
  }

  /** 큰 능력의 이름표: 기갑은 주황, 감응은 보라. 막는 순간처럼 잦은 것은 띄우지 않는다 */
  private call(index: number, id: string, text: string, icon: string, color: string): void {
    this.callouts?.push({ key: `${id}:${index}`, rank: 2, text, icon, color, index });
  }

  /** 이 대원이 쏜 유탄은 포물선으로 따로 그리는가 (기갑병). 렌더러가 땅을 구르는 유탄 그림을 건너뛴다 */
  lobs(owner: number): boolean {
    const s = this.state?.squad[owner];
    return !!s && inSuit(s);
  }

  note(events: readonly GameEvent[]): void {
    const { kit } = this;
    for (const raw of events) {
      this.mech.note(raw, this.state);
      const ev = asEnhanced(raw);
      const s = 'index' in ev ? this.state?.squad[ev.index] : undefined;
      switch (ev.type) {
        case 'mechSlam':
          if (s) noteMechAct(s.id, 'slam');
          this.call(ev.index, 'mech_guard', abilityName('mech_guard'), 'counter', MECH_INK.hot);
          break;
        case 'mechPunch': {
          if (s) noteMechAct(s.id, 'punch');
          punchHit(kit, ev.x + ev.dirX * 22, ev.y + ev.dirY * 14, ev.radius, Math.atan2(ev.dirY, ev.dirX));
          break;
        }
        case 'mechGrenade':
          if (s) noteMechAct(s.id, 'launch');
          break;
        case 'mechMineLaid':
          if (s) noteMechAct(s.id, 'slam');
          break;
        case 'mechMist':
          if (s) noteMechAct(s.id, 'launch');
          kit.ring(ev.x, ev.y, ev.radius, 0.4, '127, 217, 232', 5);
          break;
        case 'mechShock':
          if (s) noteMechAct(s.id, 'slam');
          this.coils.push({ index: ev.index, left: 0.35 });
          shockWave(kit, ev.x, ev.y, ev.radius);
          break;
        case 'mechRepaired':
          if (s) noteMechAct(s.id, 'raise');
          kit.ring(ev.x, ev.y, 40, 0.4, '90, 168, 255', 6);
          break;
        case 'mechEjected': {
          const look = this.looks.get(ev.index);
          if (look && s) {
            if (this.wrecks.length >= MAX_WRECKS) this.wrecks.shift();
            this.wrecks.push({ id: s.id, x: ev.x, y: ev.y, look });
          }
          break;
        }
        case 'abilityTriggered':
          // 기갑 무장의 이름표 (막아서기는 내리칠 때 띄운다)
          if (ev.abilityId.startsWith('mech_') && ev.abilityId !== 'mech_guard' && s && inSuit(s)) this.call(ev.index, ev.abilityId, abilityName(ev.abilityId), ev.abilityId.replace(/_/g, '-'), MECH_INK.hot);
          break;
        case 'psiCast':
          // 능력 이름과 쓴 까닭: "공포의 파동 · 무리 접근"
          this.call(ev.index, ev.abilityId, psiCastText(ev.abilityId, ev.reason), findPsiAbility(ev.abilityId)?.icon ?? '', PSI_INK.pale);
          this.psi.note(ev);
          break;
        default:
          this.psi.note(ev);
      }
    }
  }

  /** 바닥: 버려진 슈트, 발밑 고리, 금과 자국, 기뢰, 안개 고리, 방어 구역 테 */
  drawGround(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: InView): void {
    this.state = state; // 런이 바뀔 때 비우는 일은 렌더러의 reset 이 한다 (여기서 비우면 첫 프레임의 이벤트를 잃는다)
    for (const s of state.squad) {
      if (!mechOf(s)) continue;
      const look = mechLookOf(s);
      if (look) this.looks.set(s.index, look);
    }
    for (const w of this.wrecks) if (inView(w.x, w.y, 70)) drawMechDown(ctx, { id: w.id, x: w.x, y: w.y, hitFlash: false }, w.look, time, true);
    this.mech.drawGround(ctx, state, time, inView, (i) => this.looks.get(i) ?? null);
    drawMechGround(ctx, state, time, inView);
    this.psi.drawGround(ctx, state, time, inView);
  }

  /** 글은 분대 표지보다 위에 */
  drawLabels(ctx: CanvasRenderingContext2D, _state: RunState, time: number): void {
    this.psi.drawLabels(ctx, time);
  }

  drawOver(ctx: CanvasRenderingContext2D, state: RunState, time: number, inView: InView): void {
    const dt = Math.max(0, time - this.lastTime);
    this.lastTime = time;
    drawMechAir(ctx, state, time, inView, (i) => this.looks.get(i) ?? null);
    this.mech.drawOver(ctx, state, time, inView);
    if (this.coils.length > 0) {
      for (const c of this.coils) {
        c.left -= dt;
        const s = state.squad[c.index];
        if (s?.state === 'active') drawCoilArc(ctx, s.x, s.y);
      }
      this.coils = this.coils.filter((c) => c.left > 0);
    }
    this.psi.drawOver(ctx, state, time, inView);
  }
}
