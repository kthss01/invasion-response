// 런 안 성장: 에너지 수집, 레벨업, 3택 카드 (04 문서 4.8). 런이 끝나면 사라진다.
import { AIR_CARD_VALUES as CV, AIR_CARDS, AIR_MAX_SECONDARIES, AIR_MODULES, type AirCardId } from '../content/aircraft';
import { AIR_RUN } from '../content/airWaves';
import { magnetRadius } from './craft';
import { xpForLevel, type AirState } from './state';

export function updateShards(state: AirState, dt: number): void {
  const c = state.craft[0];
  if (!c.alive) return;
  const mr = magnetRadius(state);
  const pick = c.radius + 10;
  let picked = false;
  for (const g of state.shards) {
    if (!g.alive) continue;
    g.life -= dt;
    if (g.life <= 0) {
      g.alive = false;
      continue;
    }
    const dx = c.x - g.x;
    const dy = c.y - g.y;
    const d = Math.hypot(dx, dy);
    if (d <= pick) {
      g.alive = false;
      state.xp += g.value;
      picked = true;
      continue;
    }
    if (d <= mr) {
      // 끌려오는 속도는 기체 속도보다 빨라야 놓치지 않는다
      const sp = AIR_RUN.gemSpeed + Math.hypot(c.vx, c.vy);
      const m = Math.min(d, sp * dt);
      g.x += (dx / d) * m;
      g.y += (dy / d) * m;
    }
  }
  if (picked) state.events.push({ type: 'shardPicked' });
  while (state.xp >= state.xpToNext) {
    state.xp -= state.xpToNext;
    state.level += 1;
    state.xpToNext = xpForLevel(state.level);
    state.pendingLevelUps += 1;
    state.events.push({ type: 'levelUp', level: state.level });
  }
}

function level(state: AirState, id: AirCardId): number {
  return state.cards[id] ?? 0;
}

/** 지금 고를 수 있는 카드 목록 */
export function availableCards(state: AirState): AirCardId[] {
  const out: AirCardId[] = [];
  const c = state.craft[0];
  const secondaries = (['rearGun', 'orbitDrone', 'chaff'] as const).filter((id) => level(state, id) > 0).length;
  for (const def of Object.values(AIR_CARDS)) {
    const l = level(state, def.id);
    if (l >= def.maxLevel) continue;
    switch (def.group) {
      case 'common':
        if (def.id === 'repair' && (state.repairsUsed >= def.maxLevel || c.hull >= c.hullMax * 0.9)) continue;
        break;
      case 'module': {
        const mod = AIR_MODULES[def.id];
        if (!mod?.card || !state.modules.some((m) => m.id === def.id)) continue;
        break;
      }
      case 'secondary':
        if (l === 0 && secondaries >= AIR_MAX_SECONDARIES) continue;
        break;
    }
    out.push(def.id);
  }
  return out;
}

/** 표시용 카드 이름·설명 (무장·모듈 전용 카드는 부품 데이터 문구) */
export function cardText(state: AirState, id: AirCardId): { name: string; desc: string; level: number; maxLevel: number } {
  const def = AIR_CARDS[id];
  let name = def.name;
  let desc = def.desc;
  if (def.group === 'weapon') {
    name = state.weapon.card.name;
    desc = state.weapon.card.desc;
  } else if (def.group === 'module') {
    const card = AIR_MODULES[id]?.card;
    if (card) {
      name = card.name;
      desc = card.desc;
    }
  }
  return { name, desc, level: level(state, id), maxLevel: def.maxLevel };
}

/** 대기 중인 레벨업이 있으면 선택 단계로 바꾼다. 고를 카드가 없으면 건너뛴다 */
export function openLevelUpIfPending(state: AirState): void {
  if (state.phase !== 'playing' || state.outcome || state.pendingLevelUps <= 0) return;
  const pool = availableCards(state);
  if (pool.length === 0) {
    state.pendingLevelUps = 0;
    return;
  }
  state.levelUpChoices = state.rng.shuffle(pool).slice(0, 3);
  state.phase = 'levelup';
}

/** 카드 선택. 성공하면 true */
export function chooseAirCard(state: AirState, index: number): boolean {
  if (state.phase !== 'levelup') return false;
  const id = state.levelUpChoices[index];
  if (!id) return false;
  state.cards[id] = level(state, id) + 1;
  const c = state.craft[0];
  if (id === 'repair') {
    const amount = Math.round(c.hullMax * CV.repairFrac);
    c.hull = Math.min(c.hullMax, c.hull + amount);
    state.repairsUsed += 1;
    if (c.hull > c.hullMax * AIR_RUN.hullWarningFrac) state.warned = false;
    state.events.push({ type: 'repair', amount });
  } else if (id === 'mod-aim') {
    const m = state.modules.find((x) => x.id === 'mod-aim');
    if (m) m.charges += CV.module.aimCharges;
  }
  state.pendingLevelUps -= 1;
  state.levelUpChoices = [];
  state.phase = 'playing';
  openLevelUpIfPending(state);
  return true;
}
