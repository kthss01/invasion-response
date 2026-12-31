// 버튼 장비의 "지금 쓰면 좋다"와 쓴 뒤의 결과 글 (19 문서 6절). 상태를 읽기만 하는 순수 함수라 시험할 수 있다.
// 기준은 [잠정]. 단추가 늘 빛나면 뜻이 없으므로, 듣는 넓이가 자라면 필요한 적의 수도 함께 는다.
import type { GearTally } from '../../simulation/gear';
import { broodTarget } from '../../simulation/gear';
import { cellsOn } from '../../simulation/healthCells';
import { autoThrowPoint, itemBlockReason, itemSlots, medkitPatient, stunTarget, throwRadius } from '../../simulation/items';
import { countFront, shieldUp } from '../../simulation/shield';
import type { Enemy, RunState, Soldier } from '../../simulation/state';
import { distSq } from '../../core/math';

const RULE = {
  /** 폭탄: 처음 반경 안의 적 수. 반경이 커지면 넓이만큼 늘려 센다 */
  blast: 9,
  /** 섬광탄·장갑판: 분대 둘레 r 안의 적 수 */
  flash: { r: 190, n: 14 },
  smoke: { r: 210, n: 26 },
  shooters: { r: 420, n: 3 },
  shots: 5,
  mist: 16,
  thrust: { r: 130, n: 14 },
  haste: { r: 260, n: 22 },
  shove: { r: 95, n: 7 },
  stim: { r: 120, n: 5, hp: 0.4 },
  medkit: 0.5,
  scanBoss: 380,
} as const;

function count(state: RunState, x: number, y: number, r: number, want?: (e: Enemy) => boolean): number {
  let n = 0;
  for (const e of state.hash.query(x, y, r, [], state.balance.boss.radius)) if (e.alive && !e.suppressed && distSq(x, y, e.x, e.y) <= r * r && (!want || want(e))) n++;
  return n;
}

const big = (e: Enemy): boolean => e.kind === 'boss' || e.variant === 'elite' || e.commander === true;

/** 몸이 위험한가: 체력 칸 규칙이면 마지막 한 칸, 수치 규칙이면 비율 */
const hurt = (state: RunState, t: Soldier, frac: number): boolean => (cellsOn(state) ? t.hp <= 1 && t.maxHp > 1 : t.hp <= t.maxHp * frac);

function blastAdvice(state: RunState, s: Soldier, itemId: string): string | null {
  const at = autoThrowPoint(state, s, itemId);
  if (!at) return null;
  const r = throwRadius(state, itemId);
  const n = count(state, at.x, at.y, r);
  if (n >= RULE.blast * (r / state.balance.grenade.radius) ** 2) return `${n}명 몰림`;
  return count(state, at.x, at.y, r, (e) => e.kind === 'boss') > 0 ? '보스' : null;
}

/** 이 칸을 지금 쓰면 좋은 까닭 (단추 위에 뜨는 짧은 글). 쓸 때가 아니거나 쓸 수 없으면 null */
export function itemAdvice(state: RunState, s: Soldier, slot: number): string | null {
  const it = itemSlots(s)[slot];
  if (!it || itemBlockReason(state, s, slot, false)) return null;
  const p = state.player;
  const near = (o: { r: number; n: number }): string | null => {
    const n = count(state, p.x, p.y, o.r);
    return n >= o.n ? `${n}명 몰림` : null;
  };
  switch (it.itemId) {
    case 'grenade':
    case 'alien_grenade':
      return blastAdvice(state, s, it.itemId);
    case 'flashbang':
      return near(RULE.flash);
    case 'stealth_smoke':
      return near(RULE.smoke) ? '포위됨' : null;
    case 'brood_inhibitor': {
      if (broodTarget(state, s)) return '번식체';
      const at = autoThrowPoint(state, s, it.itemId);
      return at && count(state, at.x, at.y, throwRadius(state, it.itemId)) >= RULE.mist ? '무리' : null;
    }
    case 'deploy_plate': {
      let shots = 0;
      for (const b of state.enemyShots) if (b.alive && distSq(p.x, p.y, b.x, b.y) <= RULE.shooters.r ** 2) shots++;
      if (shots >= RULE.shots) return '탄이 많음';
      const n = count(state, p.x, p.y, RULE.shooters.r, (e) => !!e.ranged);
      return n >= RULE.shooters.n ? `사수 ${n}` : null;
    }
    case 'riot_shield':
    case 'carapace_shield': {
      const g = shieldUp(s);
      const n = g ? countFront(state, s, g, RULE.shove.r, state.balance.gear.shield.slam.cos) : 0;
      return n >= RULE.shove.n ? `앞에 ${n}` : null;
    }
    case 'medkit': {
      const t = medkitPatient(state, s);
      if (!t) return null;
      if (t.state !== 'active') return '쓰러짐';
      return hurt(state, t, RULE.medkit) ? '크게 다침' : null;
    }
    case 'thrust_pack':
      return near(RULE.thrust) ? '포위됨' : null;
    case 'reflex_stim':
      return near(RULE.haste) ? '무리' : null;
    case 'combat_stim':
      return hurt(state, s, RULE.stim.hp) && count(state, s.x, s.y, RULE.stim.r) >= RULE.stim.n ? '위험' : null;
    case 'mimic_sensor':
      return count(state, s.x, s.y, RULE.scanBoss, big) > 0 ? '강한 적' : null;
    case 'stun_device':
      return stunTarget(state, s) ? '생포' : null;
    default:
      return null;
  }
}

/** 쓴 뒤의 결과. 한 일이 없으면 빈 글 */
export function resultText(t: GearTally): string {
  const out: string[] = [];
  const add = (n: number | undefined, f: (n: number) => string): void => void (n && n > 0 && out.push(f(n)));
  add(t.kills, (n) => `${n}명 처치`);
  add(t.shots, (n) => `탄 ${n} 막음`);
  add(t.stopped, (n) => `${n}명 멈춤`);
  add(t.lost, (n) => `${n}명 따돌림`);
  add(t.slowed, (n) => `${n}명 느려짐`);
  add(t.marked, (n) => `${n}명 표시`);
  add(t.healed, (n) => `체력 +${n}`);
  add(t.pushed, (n) => `${n}명 밀침`);
  return out.slice(0, 2).join(' · ');
}
