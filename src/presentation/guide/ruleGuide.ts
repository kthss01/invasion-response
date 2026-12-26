// 새 전투 규칙 안내 (결정 91): 체력 칸(설계 17)과 분대 레벨·전술(설계 15)을 본부 무전으로 짧게 알린다. 문구는 [잠정].
// 표시 계층에만 있다. 시뮬레이션·저장 파일은 건드리지 않고, 본 안내는 localStorage 'sl-rule-guide' 에 적는다.
// 규칙이 켜진 뒤 처음 하는 캠페인 작전에서 한 번씩 나온다 (진행 중이던 캠페인도). 첫 스토리 작전은 새 캠페인이므로 다시 알린다.
import { TACTIC_MAX_RANK } from '../../content/survivorShift';
import { distSq } from '../../core/math';
import { eased } from '../../simulation/healthCells';
import type { GameEvent, RunState } from '../../simulation/state';

export type GuideId = 'level' | 'tactic' | 'cell' | 'shield' | 'last' | 'grenade';

const KEY = 'sl-rule-guide';
/** 분대 레벨 안내는 본부의 첫 무전(0초)이 지나간 뒤에 한다 */
const LEVEL_GUIDE_SEC = 4;
/** 수류탄 안내 (결정 94): 이만큼 둘러싸였을 때 처음 알린다 */
const GRENADE_GUIDE = { sec: 12, radius: 160, enemies: 8 };
const IDS: readonly GuideId[] = ['level', 'tactic', 'cell', 'shield', 'last', 'grenade'];

function guideText(id: GuideId, state: RunState): string {
  const c = state.balance.hpCells;
  const rest = eased(state) ? c.ease : c.breather;
  switch (id) {
    case 'level':
      return `본부: 놈들이 떨어뜨린 조각을 주워라. 분대 레벨이 오르면 지원 화기나 강화를 하나 고른다.`;
    case 'tactic':
      return `본부: 고른 것은 이번 작전에서만 쓴다. ${TACTIC_MAX_RANK}단계 지원 화기는 짝 강화를 갖추면 진화한다.`;
    case 'cell':
      return '본부: 대원은 한 번 맞을 때마다 체력 칸을 잃는다. 맞은 직후에는 잠깐 무적이니 그 틈에 빠져나와라.';
    case 'shield':
      return '본부: 흰 보호막이 대신 막았다. 보호막이 있는 동안에는 칸을 잃지 않는다.';
    case 'last':
      return `본부: 마지막 ${c.wound.hurtAt}칸까지 몰린 대원은 다쳐서 ${c.wound.hurt}작전을 쉰다. ${rest.calmSec}초 동안 맞지 않으면 1칸씩, ${rest.upTo}칸까지 스스로 회복한다.`;
    case 'grenade':
      return '본부: 둘러싸이면 Q로 수류탄을 던져라. 놈들이 밀려나 길이 열린다. 잠시 뒤에 또 던질 수 있다.';
  }
}

/** 던질 수 있는 수류탄을 들었고 분대 둘레에 무리가 몰렸는가 */
function wantsGrenade(state: RunState): boolean {
  if (state.time < GRENADE_GUIDE.sec || !state.squad.some((s) => s.state === 'active' && s.itemCooldowns.grenade?.left === 0)) return false;
  let n = 0;
  for (const e of state.enemies) if (e.alive && distSq(e.x, e.y, state.player.x, state.player.y) <= GRENADE_GUIDE.radius ** 2) n++;
  return n >= GRENADE_GUIDE.enemies;
}

function load(): Set<GuideId> {
  try {
    const raw = (globalThis.localStorage?.getItem(KEY) ?? '').split(',');
    return new Set(IDS.filter((id) => raw.includes(id)));
  } catch {
    return new Set();
  }
}

function save(seen: ReadonlySet<GuideId>): void {
  try {
    globalThis.localStorage?.setItem(KEY, [...seen].join(','));
  } catch {
    // 저장할 수 없으면 다음 작전에 다시 알린다
  }
}

export class RuleGuide {
  private seen: Set<GuideId> | null = null;

  /** 캠페인 출격마다 부른다. null 이면 안내하지 않는다 (테스트 모드 등) */
  start(state: RunState | null): void {
    if (!state) {
      this.seen = null;
      return;
    }
    this.seen = state.launch.mission.story && state.chapter.number === 1 ? new Set() : load();
  }

  /** 이번 프레임의 이벤트 → 띄울 무전 */
  lines(state: RunState, events: readonly GameEvent[]): string[] {
    if (!this.seen) return [];
    const out: string[] = [];
    const say = (id: GuideId): void => {
      if (this.seen!.has(id)) return;
      this.seen!.add(id);
      out.push(guideText(id, state));
    };
    if (state.shift?.levels && state.time >= LEVEL_GUIDE_SEC) say('level');
    if (!this.seen.has('grenade') && wantsGrenade(state)) say('grenade');
    for (const ev of events) {
      if (ev.type === 'tacticOffered') say('tactic');
      else if (ev.type === 'cellBlocked' && ev.by === 'shield') say('shield');
      else if (ev.type === 'cellLost') {
        say('cell');
        if (ev.left <= state.balance.hpCells.wound.hurtAt) say('last');
      }
    }
    if (out.length > 0) save(this.seen);
    return out;
  }
}
