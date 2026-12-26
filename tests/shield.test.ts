// 들고 서는 방패, 추진 도약, 폭탄의 성장, 단추의 신호와 결과, 합친 장비 (19 문서 6절)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { GEAR_GUIDE, GEAR_IDS } from '../src/content/gearGuide';
import { ITEMS, MERGED_ITEMS, findItem } from '../src/content/items';
import { newCampaign } from '../src/meta/campaign';
import { validateCampaign } from '../src/meta/save';
import { RuleGuide } from '../src/presentation/guide/ruleGuide';
import { itemAdvice, resultText } from '../src/presentation/tactical/itemAdvice';
import { applyContactDamage } from '../src/simulation/enemies';
import { ITEM_USE, blastGrowth, itemBlockReason, throwRadius, useItem } from '../src/simulation/items';
import { updateEnemyShots } from '../src/simulation/ranged';
import { shieldCooldownMul, shieldUp } from '../src/simulation/shield';
import { step } from '../src/simulation/simulation';
import type { Enemy, EnemyShot, GameEvent, RunState } from '../src/simulation/state';
import { DT, addEnemy, noFire, quietBalance, run, soldier, squadRun } from './helpers';

const C = BALANCE.gear.shield;

/** 적이 움직이지 않고 아무도 피해를 주지 않는 런. 첫 대원이 장비를 든다 */
function gearRun(item: string, more = 1): RunState {
  const b = quietBalance((x) => {
    noFire(x);
    for (const e of Object.values(x.enemies)) e.speed = 0;
  });
  const s = squadRun(b, [soldier({ id: 'a', items: [item] }), ...Array.from({ length: more }, (_, i) => soldier({ id: `b${i}` }))]);
  s.cover = null;
  return s;
}

const tough = (s: RunState, x: number, y: number, kind: 'chaser' | 'brute' = 'chaser'): Enemy => {
  const e = addEnemy(s, kind, x, y);
  e.hp = e.maxHp = 1e6;
  return e;
};

/** 놓은 적을 거리 조회에 넣는다 */
const index = (s: RunState): void => {
  s.hash.clear();
  for (const e of s.enemies) s.hash.insert(e);
};

const of = <T extends GameEvent['type']>(s: RunState, type: T): Extract<GameEvent, { type: T }>[] => s.events.filter((e): e is Extract<GameEvent, { type: T }> => e.type === type);

/** 방패 앞(또는 뒤)에서 대원 쪽으로 날아오는 탄 */
function shoot(s: RunState, from: 1 | -1, heavy = false): EnemyShot {
  const m = s.squad[0];
  const g = m.gear!.guard!;
  const shot = { x: m.x + g.dirX * 60 * from, y: m.y + g.dirY * 60 * from, vx: -g.dirX * 300 * from, vy: -g.dirY * 300 * from, radius: 5, damage: 10, travelLeft: 500, alive: true, heavy } as unknown as EnemyShot;
  s.enemyShots.push(shot);
  for (let i = 0; i < 30 && shot.alive; i++) updateEnemyShots(s, DT);
  return shot;
}

describe('방패', () => {
  it('든 대원이 위협이 오는 쪽 앞에 서고, 든 동안만 발사가 느리다', () => {
    const s = gearRun('riot_shield', 3);
    for (let i = 0; i < 6; i++) tough(s, s.player.x + 250, s.player.y - 30 + i * 12);
    run(s, 1.5);
    const m = s.squad[0];
    expect(m.gear!.guard!.dirX).toBeGreaterThan(0.9);
    expect(m.x - s.player.x).toBeGreaterThan(C.front * 0.8);
    for (const o of s.squad.slice(1)) expect(o.x).toBeLessThan(m.x);
    expect(shieldCooldownMul(s, m)).toBe(C.fireMul);
    m.gear!.guard!.downLeft = 1;
    expect(shieldCooldownMul(s, m)).toBe(1);
    expect(shieldCooldownMul(s, s.squad[1])).toBe(1);
  });

  it('앞에서 오는 탄을 막아 내구가 닳고, 뒤에서 오는 탄은 막지 못한다', () => {
    const s = gearRun('riot_shield', 0);
    const m = s.squad[0];
    shoot(s, 1);
    expect(m.hp).toBe(m.maxHp);
    expect(m.gear!.guard!.hp).toBe(C.kinds.riot_shield.hp - C.cost.shot);
    expect(of(s, 'shieldBlocked')).toHaveLength(1);
    shoot(s, -1);
    expect(m.hp).toBeLessThan(m.maxHp);
    expect(of(s, 'shieldBlocked')).toHaveLength(1);
  });

  it('다 닳으면 깨지고, 정한 시간 뒤 다시 든다', () => {
    const s = gearRun('riot_shield', 0);
    const m = s.squad[0];
    for (let i = 0; i < C.kinds.riot_shield.hp; i++) shoot(s, 1);
    expect(of(s, 'shieldDown')).toHaveLength(1);
    expect(shieldUp(m)).toBeNull();
    expect(itemBlockReason(s, m, 0)).toBe('broken');
    s.events.length = 0;
    run(s, C.kinds.riot_shield.liftSec - 0.2);
    expect(shieldUp(m)).toBeNull();
    run(s, 0.4);
    expect(of(s, 'shieldUp')).toHaveLength(1);
    expect(m.gear!.guard!.hp).toBe(C.kinds.riot_shield.hp);
  });

  it('앞에 붙은 적의 공격을 막는다. 큰 공격은 한 번 막고 깨진다', () => {
    for (const kind of ['chaser', 'boss'] as const) {
      const s = gearRun('riot_shield', 0);
      const m = s.squad[0];
      const g = m.gear!.guard!;
      const e = tough(s, m.x + g.dirX * 20, m.y + g.dirY * 20);
      if (kind === 'boss') e.kind = 'boss';
      index(s);
      m.invuln = 0;
      applyContactDamage(s);
      expect(m.hp, kind).toBe(m.maxHp);
      expect(g.hp, kind).toBe(kind === 'boss' ? 0 : C.kinds.riot_shield.hp - C.cost.melee);
    }
  });

  it('버튼은 앞의 무리를 밀어내고, 뒤의 적은 그대로 둔다. 갑주 방패가 더 멀리 민다', () => {
    const push = (item: 'riot_shield' | 'carapace_shield'): number => {
      const s = gearRun(item, 0);
      const m = s.squad[0];
      const g = m.gear!.guard!;
      const front = tough(s, m.x + g.dirX * 70, m.y + g.dirY * 70);
      const back = tough(s, m.x - g.dirX * 70, m.y - g.dirY * 70);
      index(s);
      const [fx, bx] = [front.x, back.x];
      expect(useItem(s, m, 0, null)).toBe(true);
      expect(of(s, 'itemResult')[0]).toMatchObject({ itemId: item, pushed: 1 });
      run(s, 0.6);
      expect(Math.abs(back.x - bx)).toBeLessThan(1);
      return front.x - fx;
    };
    const riot = push('riot_shield');
    expect(riot).toBeGreaterThan(80);
    expect(push('carapace_shield')).toBeGreaterThan(riot);
  });

  it('무리가 붙으면 누르지 않아도 조금씩 민다', () => {
    const s = gearRun('riot_shield', 0);
    const m = s.squad[0];
    for (let i = 0; i < 6; i++) tough(s, m.x + 40, m.y - 25 + i * 10);
    run(s, 1);
    expect(of(s, 'shieldShove').some((e) => !e.slam && e.pushed >= C.shove.count)).toBe(true);
  });

  it('부상자를 업으면 들지 못한다', () => {
    const s = gearRun('riot_shield');
    s.squad[0].carrying = 1;
    expect(shieldUp(s.squad[0])).toBeNull();
  });
});

describe('추진 보조 장치', () => {
  it('분대를 가는 쪽으로 튀겨 보내고, 길의 무리를 밀며, 그동안 맞지 않는다', () => {
    const s = gearRun('thrust_pack', 2);
    const e = tough(s, s.player.x + 80, s.player.y + 10);
    s.moveX = 1;
    s.moveY = 0;
    const [x, ey] = [s.player.x, e.y];
    useItem(s, s.squad[0], 0, null);
    step(s);
    expect(s.squad.every((m) => m.invuln > 0)).toBe(true);
    run(s, 0.6);
    expect(s.player.x - x).toBeGreaterThan(BALANCE.gear.thrust.speed * BALANCE.gear.thrust.sec * 0.9);
    expect(e.y).toBeGreaterThan(ey + 30);
    expect(of(s, 'itemResult')[0]).toMatchObject({ itemId: 'thrust_pack', pushed: 1 });
  });
});

describe('폭탄의 성장', () => {
  it('분대 레벨 1이면 처음 그대로이고, 레벨이 오르면 넓어지며 상한에서 멈춘다', () => {
    const s = gearRun('grenade');
    expect(blastGrowth(s)).toEqual({ damage: 1, radius: 1, flashRadius: 1, flashStop: 1 });
    expect(throwRadius(s, 'grenade')).toBe(BALANCE.grenade.radius);
    const at = (level: number): number => throwRadius({ ...s, shift: { level } } as unknown as RunState, 'grenade');
    expect(at(10)).toBeGreaterThan(at(1));
    expect(at(99)).toBe(at(BALANCE.items.blast.maxLevel));
  });

  it('터진 뒤 쓰러뜨리고 밀어낸 수를 알린다', () => {
    const s = gearRun('grenade');
    for (let i = 0; i < 6; i++) addEnemy(s, 'chaser', s.player.x + 150 + i * 4, s.player.y).hp = 1;
    useItem(s, s.squad[0], 0, { x: s.player.x + 160, y: s.player.y });
    run(s, 1.5);
    const r = of(s, 'itemResult')[0];
    expect(r).toMatchObject({ itemId: 'grenade', kills: 6 });
    expect(resultText(r)).toBe('6명 처치');
  });
});

describe('단추의 신호', () => {
  const crowd = (s: RunState, n: number, x = 90): void => {
    for (let i = 0; i < n; i++) tough(s, s.player.x + x + (i % 5) * 8, s.player.y - 20 + Math.floor(i / 5) * 10);
    index(s);
  };

  it('버튼 장비는 적이 없으면 빛나지 않는다', () => {
    for (const id of Object.keys(ITEM_USE)) expect(itemAdvice(gearRun(id), gearRun(id).squad[0], 0), id).toBeNull();
  });

  it('무리가 몰리면 빛나고, 쿨타임 동안에는 꺼진다', () => {
    for (const id of ['grenade', 'alien_grenade', 'flashbang', 'stealth_smoke', 'thrust_pack', 'reflex_stim']) {
      const s = gearRun(id);
      crowd(s, 40);
      expect(itemAdvice(s, s.squad[0], 0), id).not.toBeNull();
      s.squad[0].itemCooldowns[id].left = 3;
      expect(itemAdvice(s, s.squad[0], 0), id).toBeNull();
    }
  });

  it('방패는 앞에 붙은 무리, 구급 키트는 쓰러진 대원, 장갑판은 날아오는 탄에 빛난다', () => {
    const a = gearRun('riot_shield', 0);
    const m = a.squad[0];
    for (let i = 0; i < 9; i++) tough(a, m.x + m.gear!.guard!.dirX * 50, m.y + m.gear!.guard!.dirY * 50 - 20 + i * 5);
    index(a);
    expect(itemAdvice(a, m, 0)).toContain('앞에');
    const b = gearRun('medkit');
    b.squad[1].state = 'downed';
    expect(itemAdvice(b, b.squad[0], 0)).toBe('쓰러짐');
    const c = gearRun('deploy_plate');
    for (let i = 0; i < 6; i++) c.enemyShots.push({ x: c.player.x + 100, y: c.player.y, alive: true } as EnemyShot);
    expect(itemAdvice(c, c.squad[0], 0)).toBe('탄이 많음');
  });

  it('결과 글은 한 일만 두 가지까지 적는다', () => {
    expect(resultText({ kills: 12, pushed: 7 })).toBe('12명 처치 · 7명 밀침');
    expect(resultText({ shots: 9, stopped: 3 })).toBe('탄 9 막음 · 3명 멈춤');
    expect(resultText({ kills: 0, pushed: 0 })).toBe('');
  });
});

describe('언제 쓰나 안내', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('소형 장비마다 한 문장이 있고, 쓰는 방식이 규칙과 같다', () => {
    expect(Object.keys(GEAR_GUIDE).sort()).toEqual([...GEAR_IDS].sort());
    for (const id of GEAR_IDS) {
      const use = ITEM_USE[id];
      expect(GEAR_GUIDE[id].how, id).toBe(use === undefined ? 'always' : use === 'throw' ? 'throw' : 'button');
      expect(GEAR_GUIDE[id].when.length, id).toBeLessThanOrEqual(40);
    }
  });

  it('처음 든 장비를 한 번만 알린다', () => {
    const box = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) });
    const s = gearRun('riot_shield');
    const play = (): string[] => {
      const guide = new RuleGuide();
      guide.start({ ...s, launch: { ...s.launch, mission: { ...s.launch.mission, story: false } } } as RunState);
      s.tick = 0;
      return [5, 45, 60, 80].flatMap((t) => {
        s.time = t;
        return guide.lines(s, []);
      });
    };
    const first = play().filter((l) => l.includes('방탄 방패'));
    expect(first).toHaveLength(1);
    expect(first[0]).toContain('1번');
    expect(play().filter((l) => l.includes('방탄 방패'))).toEqual([]);
  });
});

describe('합친 장비', () => {
  it('옛 저장의 재고와 장착이 새 장비로 바뀌고, 격리하지 않는다', () => {
    const c = newCampaign(3);
    const old = structuredClone(c);
    old.inventory = { ...old.inventory, carapace_plate: 2, vest: 1 };
    old.roster[0].loadout.items = ['carapace_plate'];
    const fixed: string[] = [];
    const back = validateCampaign(JSON.parse(JSON.stringify(old)), fixed);
    expect(back.inventory).toMatchObject({ vest: 3 });
    expect(back.inventory.carapace_plate).toBeUndefined();
    expect(back.roster[0].loadout.items).toEqual(['vest']);
    expect(fixed.filter((l) => l.includes('carapace'))).toEqual([]);
  });

  it('합쳐진 장비는 목록에 없고, 대신 받는 장비는 있다', () => {
    for (const [from, to] of Object.entries(MERGED_ITEMS)) {
      expect(ITEMS.some((i) => i.id === from)).toBe(false);
      expect(findItem(from)?.id).toBe(to);
    }
  });
});
