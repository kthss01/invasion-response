// 병과 능력 발동 연출 (결정 54): 반격 충격, 질주, 치고 빠지기, 광란 돌격, 투지, 가속 사격, 급소 사격.
// 아군이 만든 효과라 청록·흰색을 바탕으로 쓰고, 빨강(위험)·노랑(선택)은 쓰지 않는다. 소리는 audio/eventMap.ts 가 맡는다.
import type { GameEvent, RunState, Soldier } from '../../simulation/state';
import type { FxKit } from './kit';
import { fxRange } from './rand';
import { fxLimits } from './settings';

const ALLY = '143, 227, 208';
const TEAL = '#8fe3d0';
const ASSAULT_HEX = '#ff8a5c';
const ASSAULT = '255, 138, 92';
const HEAT = '#ff9a3a';
/** 투지 회복은 자주 온다: 같은 대원은 이 간격(초)마다 한 번만 그린다 */
const GRIT_GAP = 0.3;

export type AbilityEvent = Extract<GameEvent, { type: 'abilityTriggered' }>;

/** 달리는 동안 잔상을 남기는 능력 → 잔상 색 */
// 치고 빠지기는 돌격병의 주황이다 (18 문서 0절 9: 청록은 병과 색이 아니다). 빠른 회복은 회복이라 하늘빛으로 남긴다
const DASH_COLORS: Record<string, string> = { assault_quick_recover: '#bfeaff', assault_hit_and_run: ASSAULT_HEX };

/** 대원의 켜져 있는 질주 능력 색 (순수 함수, 없으면 null) */
export function dashColor(s: Pick<Soldier, 'state' | 'abilityStates'>): string | null {
  if (s.state !== 'active') return null;
  for (const a of s.abilityStates) if (a.activeLeft > 0 && DASH_COLORS[a.id]) return DASH_COLORS[a.id];
  return null;
}

/** 가속 사격이 최대에 닿아 있는가 (순수 함수) */
export function spunUp(s: Pick<Soldier, 'state' | 'abilityStates'>): boolean {
  return s.state === 'active' && s.abilityStates.some((a) => a.id === 'heavy_spin_up' && (a.stacks ?? 0) >= 3);
}

export class AbilityPulse {
  private readonly gritLeft = new Map<number, number>();
  private readonly last = new Map<number, { x: number; y: number }>();
  private trail = 0;
  private steam = 0;
  /** 검증용: 능력별로 그린 횟수 */
  readonly stats: Record<string, number> = {};

  constructor(private readonly kit: FxKit) {}

  clear(): void {
    this.gritLeft.clear();
    this.last.clear();
    this.trail = this.steam = 0;
  }

  triggered(ev: AbilityEvent, state: RunState | null): void {
    const { kit } = this;
    const { x, y } = ev;
    switch (ev.abilityId) {
      case 'assault_counter': {
        // 판정 반경까지 퍼지는 충격 고리와 바깥으로 밀려나는 흙먼지
        const r = state?.balance.abilityFx.counter.radius ?? 110;
        kit.flash(x, y, 22, 0.07, '#ffffff');
        // 돌격병의 것이라 주황과 흰색으로 그린다 (청록은 질주에 남긴다)
        kit.ring(x, y, r, 0.3, '255, 138, 92', 9);
        kit.later(0.05, () => kit.ring(x, y, r * 0.75, 0.24, '255, 255, 255', 3));
        kit.burst(x, y, { n: 16, colors: ['#8c877e', '#c9c4b8', '#ffc9a8'], speed: [170, 320], life: [0.2, 0.36], size: [4, 2], streak: 2, layer: 'ground', important: true });
        break;
      }
      case 'assault_quick_recover':
      case 'assault_hit_and_run':
        kit.ring(x, y, 26, 0.22, ev.abilityId === 'assault_hit_and_run' ? ASSAULT : ALLY, 4);
        kit.burst(x, y, { n: 6, colors: [DASH_COLORS[ev.abilityId], '#ffffff'], speed: [70, 150], life: [0.14, 0.26], streak: 1 });
        break;
      case 'assault_frenzy':
        // 돌입이 이어진다: 두 번 뛰는 고리와 위로 솟는 불똥
        kit.ring(x, y, 34, 0.24, '255, 154, 58', 6);
        kit.later(0.14, () => kit.ring(x, y, 48, 0.28, '255, 226, 196', 5));
        kit.burst(x, y, { n: 12, colors: [HEAT, '#ffffff'], speed: [90, 190], life: [0.25, 0.45], angle: -Math.PI / 2, spread: 1.8, streak: 2, important: true });
        break;
      case 'assault_grit':
        if ((this.gritLeft.get(ev.index) ?? 0) > 0) return;
        this.gritLeft.set(ev.index, GRIT_GAP);
        kit.burst(x, y - 10, { n: 4, colors: ['#6cf08a', '#d8ffe0'], speed: [30, 60], life: [0.35, 0.55], size: [4, 2], angle: -Math.PI / 2, spread: 1.4, drag: 1 });
        break;
      case 'heavy_spin_up':
        kit.ring(x, y, 24, 0.22, '255, 190, 130', 4);
        kit.burst(x, y, { n: 8, colors: [HEAT, '#fff0c2'], speed: [60, 150], life: [0.18, 0.34], streak: 1 });
        kit.smoke(x, y - 8, 9, 0.6, '#c9ced6', 0.35, 0, -36);
        break;
      case 'sniper_execute':
        // 급소를 가르는 십자 섬광 (x, y 는 처치된 적 자리)
        kit.flash(x, y, 12, 0.08, '#ffffff');
        for (const a of [-0.6, -0.6 + Math.PI, 0.97, 0.97 + Math.PI]) {
          kit.burst(x, y, { n: 5, colors: ['#ffffff', TEAL], speed: [150, 380], life: [0.14, 0.26], angle: a, spread: 0.06, streak: 3, important: true });
        }
        kit.ring(x, y, 30, 0.2, ALLY, 3);
        break;
      default:
        return;
    }
    this.stats[ev.abilityId] = (this.stats[ev.abilityId] ?? 0) + 1;
  }

  /** 지속 중 표시: 질주 잔상, 달아오른 총에서 오르는 김 */
  update(dt: number, state: RunState | null): void {
    for (const [k, v] of this.gritLeft) {
      if (v > dt) this.gritLeft.set(k, v - dt);
      else this.gritLeft.delete(k);
    }
    if (!state) return;
    const density = Math.max(0.35, fxLimits().density);
    const trail = (this.trail -= dt) <= 0;
    const steam = (this.steam -= dt) <= 0;
    if (trail) this.trail = 0.035 / density;
    if (steam) this.steam = 0.16 / density;
    if (!trail && !steam) return;
    for (const s of state.squad) {
      if (trail) {
        const color = dashColor(s);
        const p = this.last.get(s.index);
        const dx = p ? s.x - p.x : 0;
        const dy = p ? s.y - p.y : 0;
        const d = Math.hypot(dx, dy);
        this.last.set(s.index, { x: s.x, y: s.y });
        // 제자리에 서 있거나 순간 이동한 경우에는 잔상을 남기지 않는다
        if (color && d > 1 && d < 60) {
          const off = fxRange(-9, 9);
          this.kit.particle({ x: s.x - (dy / d) * off, y: s.y + (dx / d) * off, vx: (-dx / d) * 60, vy: (-dy / d) * 60, life: 0.28, color, size: 4, streak: 3 });
        }
      }
      if (steam && spunUp(s)) this.kit.smoke(s.x + fxRange(-5, 5), s.y - 12, 6, 0.5, '#c9ced6', 0.3, 0, -34);
    }
  }
}
