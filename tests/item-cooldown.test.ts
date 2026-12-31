// 장비 쿨타임·밀어내기·섬광탄·연막탄 (결정 94, 분대 설계 12.4)
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { ITEMS, findItem } from '../src/content/items';
import { newCampaign } from '../src/meta/campaign';
import { queueCommand } from '../src/simulation/commands';
import { blastPush, flashBurst, isBlinded, isLost, isShoved, pushWeight, updatePushes } from '../src/simulation/crowdControl';
import { ITEM_USE, itemBlockReason, itemSlots, useItem } from '../src/simulation/items';
import { createRunState, type Enemy, type RunState } from '../src/simulation/state';
import { hitsWall, sees } from '../src/simulation/walls';
import { CHAPTERS } from '../src/content/chapters';
import { INTERIORS } from '../src/content/interiors';
import { defaultSquad, storyLaunch } from '../src/simulation/launch';
import { step } from '../src/simulation/simulation';
import { DT, addEnemy, noFire, quietBalance, run, soldier, squadRun } from './helpers';

const HZ = 60;

const kit = (items: string[]) => ({ weaponTier: 'conventional' as const, armor: 'armor_basic', items });
/** 맞아도 죽지 않는 적 */
const tough = (s: RunState, kind: 'chaser' | 'brute', x: number, y: number): Enemy => {
  const e = addEnemy(s, kind, x, y);
  e.hp = e.maxHp = 1e6;
  return e;
};
const smoke = (s: RunState, x = 0, y = 0): void => {
  queueCommand(s, { type: 'useItem', soldier: 'a', slot: 0, target: { x, y } });
  step(s);
};

describe('장비 쿨타임', () => {
  it('쿨타임이 있는 장비는 모두 사용 방식이 있고, 사용 방식이 있는 장비는 모두 쿨타임이 있다', () => {
    expect(ITEMS.filter((i) => i.effect.cooldown).map((i) => i.id).sort()).toEqual(Object.keys(ITEM_USE).sort());
    for (const i of ITEMS) expect(i.description, i.id).not.toMatch(/작전당 \d회/);
  });

  it('횟수 제한 없이 쿨타임이 찰 때마다 다시 던진다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['grenade']) })]);
    let thrown = 0;
    for (let i = 0; i < 60 * HZ; i++) {
      if (useItem(s, s.squad[0], 0, { x: 200, y: 0 })) thrown++;
      step(s);
    }
    expect(thrown).toBe(Math.ceil(60 / findItem('grenade')!.effect.cooldown!));
  });

  it('두 칸에 같은 장비를 들면 쿨타임 하나를 짧게 함께 쓰고, 다른 대원의 수류탄은 따로 돈다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['grenade', 'grenade']) }), soldier({ id: 'b', loadout: kit(['grenade']) })]);
    const [a, b] = s.squad;
    expect(itemSlots(a)).toHaveLength(2);
    useItem(s, a, 0, { x: 100, y: 0 });
    expect(a.itemCooldowns.grenade.left).toBeCloseTo(14 * BALANCE.items.twinCooldownMul, 6);
    expect(itemBlockReason(s, a, 1)).toBe('cooldown');
    expect(itemBlockReason(s, b, 0)).toBeNull();
  });

  it('섬광탄·연막탄·구급 키트·반응 촉진제는 한 대원이 쓰면 다른 대원의 것도 잠시 기다린다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['flashbang', 'reflex_stim']) }), soldier({ id: 'b', loadout: kit(['flashbang', 'reflex_stim']) })]);
    const [a, b] = s.squad;
    useItem(s, a, 0, { x: 100, y: 0 });
    expect(b.itemCooldowns.flashbang.left).toBe(8);
    run(s, 1);
    useItem(s, a, 1, null);
    expect(s.squadFx.hasteMul).toBe(BALANCE.items.reflexSpeedMul);
    expect(b.itemCooldowns.reflex_stim.left).toBe(25);
  });

  /** 6명이 모두 같은 장비를 두 개씩 들고 준비되는 대로 쓴다 */
  const spam = (item: string, sec: number, each: (s: RunState) => void): void => {
    const s = squadRun(quietBalance(noFire), Array.from({ length: 6 }, (_, i) => soldier({ id: `s${i}`, loadout: kit([item, item]) })));
    for (let i = 0; i < sec * HZ; i++) {
      for (const m of s.squad) if (itemBlockReason(s, m, 0) === null) useItem(s, m, 0, null);
      step(s);
      each(s);
    }
  };

  it('무적은 끊긴다: 자극제를 두 개씩 들고 바로바로 써도 한 대원이 무적인 시간은 15%를 넘지 않는다', () => {
    let on = 0;
    let ticks = 0;
    spam('combat_stim', 160, (s) => {
      ticks++;
      if (s.squad[0].invuln > 0) on++;
    });
    expect(on / ticks).toBeLessThan(0.15);
    expect(on).toBeGreaterThan(0);
  });

  it('회복은 끊긴다: 여섯 명이 구급 키트를 두 개씩 들어도 분대 전체가 30초에 한 번이다', () => {
    let heals = 0;
    spam('medkit', 125, (s) => {
      for (const m of s.squad) m.hp = Math.min(m.hp, 40);
      heals += s.events.filter((e) => e.type === 'itemUsed').length;
      s.events.length = 0;
    });
    expect(heals).toBeGreaterThanOrEqual(3);
    expect(heals).toBeLessThanOrEqual(5);
  });

  it('연막·이동 가속·섬광의 정지도 이어 붙지 않는다', () => {
    const uptime = (item: string, on: (s: RunState) => boolean): number => {
      let n = 0;
      let t = 0;
      const s = squadRun(quietBalance(noFire), Array.from({ length: 6 }, (_, i) => soldier({ id: `s${i}`, loadout: kit([item, item]) })));
      tough(s, 'brute', 120, 0).speed = 0;
      for (let i = 0; i < 90 * HZ; i++) {
        for (const m of s.squad) if (itemBlockReason(s, m, 0) === null) useItem(s, m, 0, { x: 120, y: 0 });
        step(s);
        t++;
        if (on(s)) n++;
      }
      return n / t;
    };
    expect(uptime('stealth_smoke', (s) => s.squadFx.smokes.length > 0)).toBeLessThan(0.5);
    expect(uptime('reflex_stim', (s) => s.squadFx.hasteLeft > 0)).toBeLessThan(0.5);
    expect(uptime('thrust_pack', (s) => s.squad[0].invuln > 0)).toBeLessThan(0.1);
    expect(uptime('flashbang', (s) => isBlinded(s.enemies[0]))).toBeLessThan(0.25);
  });
});

describe('수류탄 밀어내기', () => {
  it('둘러싼 무리를 바깥으로 밀어내고, 분대 쪽으로 밀려오는 적은 없다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['grenade']) })]);
    const ring = Array.from({ length: 24 }, (_, i) => tough(s, 'chaser', Math.cos((i / 24) * 2 * Math.PI) * 80, Math.sin((i / 24) * 2 * Math.PI) * 80));
    for (const e of ring) e.speed = 0;
    const d = (e: Enemy) => Math.hypot(e.x - s.player.x, e.y - s.player.y);
    const before = ring.map(d);
    queueCommand(s, { type: 'useItem', soldier: 'a', slot: 0, target: { x: 90, y: 0 } });
    run(s, 1);
    ring.forEach((e, i) => expect(d(e)).toBeGreaterThan(before[i] - 12));
    expect(d(ring[0])).toBeGreaterThan(before[0] + 80); // 던진 쪽 길이 열린다
  });

  it('무거운 적은 덜 밀리고 보스와 고정된 적은 밀리지 않는다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a' })]);
    const light = tough(s, 'chaser', 400, 0);
    const heavy = tough(s, 'brute', 400, 200);
    const boss = tough(s, 'brute', 400, 400);
    boss.kind = 'boss';
    const fixed = tough(s, 'chaser', 400, 600);
    fixed.fixed = true;
    expect(pushWeight(s, light)).toBe(1);
    expect(pushWeight(s, heavy)).toBe(BALANCE.items.pushWeight.brute);
    expect(pushWeight(s, boss)).toBe(0);
    expect(pushWeight(s, fixed)).toBe(0);
    blastPush(s, light, 390, 0, 135, 150);
    blastPush(s, heavy, 390, 200, 135, 150);
    blastPush(s, boss, 390, 400, 135, 150);
    expect(isShoved(boss)).toBe(false);
    expect(heavy.fx!.pushX!).toBeCloseTo(light.fx!.pushX! * 0.5, 6);
    // 밀리는 거리는 정해진 시간 동안 다 채우고 끝난다
    light.speed = 0;
    const goal = light.x + light.fx!.pushX!;
    run(s, 0.5);
    expect(isShoved(light)).toBe(false);
    expect(light.x).toBeCloseTo(goal, 3);
  });

  it('벽을 뚫고 밀리지 않는다', () => {
    const s = createRunState(11, undefined, { ...storyLaunch(CHAPTERS[1], 11, defaultSquad(4), 4), interior: INTERIORS.ship(11) });
    let stopped = 0;
    for (let k = 0; k < 24; k++) {
      s.enemies.length = 0;
      const a = (k / 24) * Math.PI * 2;
      const from = { x: s.player.x, y: s.player.y };
      const e = tough(s, 'chaser', from.x, from.y);
      blastPush(s, e, from.x - Math.cos(a) * 10, from.y - Math.sin(a) * 10, 135, 600);
      for (let i = 0; i < 30; i++) updatePushes(s, DT);
      expect(hitsWall(s, e.x, e.y)).toBe(false);
      expect(sees(s, from, e)).toBe(true); // 벽 반대편으로 넘어가지 않았다
      if (Math.hypot(e.x - from.x, e.y - from.y) < 450) stopped++;
    }
    expect(stopped).toBeGreaterThan(0); // 벽에 막힌 방향이 있었다
  });

  it('움직이는데 앞이 막혔으면 자동 투척은 가는 길 앞에 던진다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['grenade']) })]);
    for (let i = 0; i < 8; i++) tough(s, 'chaser', 95 + (i % 3) * 10, -20 + i * 5).speed = 0; // 가는 길 앞
    for (let i = 0; i < 20; i++) tough(s, 'chaser', -200 - (i % 5) * 8, (i % 4) * 8).speed = 0; // 뒤쪽의 더 큰 무리
    step(s);
    useItem(s, s.squad[0], 0, null);
    const back = s.events.find((e) => e.type === 'itemUsed');
    if (back?.type === 'itemUsed') expect(back.tx).toBeLessThan(0);
    s.squad[0].itemCooldowns.grenade.left = s.squad[0].itemBusy = 0;
    s.events.length = 0;
    s.moveX = 1;
    useItem(s, s.squad[0], 0, null);
    const ahead = s.events.find((e) => e.type === 'itemUsed');
    if (ahead?.type === 'itemUsed') expect(ahead.tx).toBeGreaterThan(80);
    expect(back && ahead).toBeTruthy();
  });
});

describe('섬광탄', () => {
  it('일반 적은 멈췄다가 느려지고, 무거운 적은 짧게 멈추고, 보스는 멈추지 않는다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a' })]);
    const e = tough(s, 'chaser', 400, 0);
    const heavy = tough(s, 'brute', 420, 40);
    const boss = tough(s, 'brute', 380, -40);
    boss.kind = 'boss';
    const far = tough(s, 'chaser', 900, 0);
    step(s);
    const at = e.x;
    expect(flashBurst(s, 400, 0, BALANCE.items.flashRadius)).toBe(3);
    run(s, 1);
    expect(e.x).toBeCloseTo(at, 6);
    expect(isBlinded(e)).toBe(true);
    expect(isBlinded(heavy)).toBe(false);
    expect(isBlinded(boss)).toBe(false);
    expect(boss.fx!.dazeLeft).toBeGreaterThan(0);
    expect(far.fx?.blindLeft ?? 0).toBe(0);
    run(s, 1);
    expect(e.x).toBeLessThan(at); // 다시 걷는다
  });

  it('준비하던 공격을 끊는다: 사격 조준과 보스 돌진 예고', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a' })]);
    const boss = tough(s, 'brute', 300, 0);
    boss.kind = 'boss';
    boss.brain = { mode: 'telegraph', timer: 0.5, dirX: 1, dirY: 0 } as NonNullable<Enemy['brain']>;
    const gun = tough(s, 'chaser', 320, 0);
    gun.ranged = { mode: 'aim', timer: 0.5 } as NonNullable<Enemy['ranged']>;
    s.hash.clear();
    for (const e of s.enemies) s.hash.insert(e);
    flashBurst(s, 300, 0, BALANCE.items.flashRadius);
    expect(boss.brain.mode).toBe('chase');
    expect(gun.ranged.mode).toBe('move');
  });
});

describe('은폐 연막탄', () => {
  it('연막 안의 무리는 분대를 놓쳐 느리게 맴돌고, 연막이 걷히면 다시 쫓는다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['stealth_smoke']) })]);
    const pack = Array.from({ length: 12 }, (_, i) => tough(s, 'chaser', 260 + (i % 4) * 14, -20 + Math.floor(i / 4) * 14));
    smoke(s, 0, 0);
    run(s, 6);
    expect(pack.every(isLost)).toBe(true);
    // 연막 가장자리를 맴돌 뿐 가운데 선 분대에 붙지 못한다
    for (const e of pack) expect(Math.hypot(e.x, e.y)).toBeGreaterThan(70);
    run(s, 6);
    expect(pack.some(isLost)).toBe(false);
    expect(Math.min(...pack.map((e) => Math.hypot(e.x - s.player.x, e.y - s.player.y)))).toBeLessThan(70);
  });

  it('분대가 연막 밖에 있으면 연막 밖의 적은 속지 않고, 보스와 포획 대상은 연막 안에서도 속지 않는다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['stealth_smoke']) })]);
    const boss = tough(s, 'brute', 300, 0);
    boss.kind = 'boss';
    const target = tough(s, 'chaser', 300, 20);
    target.captureHp = 10;
    const inside = tough(s, 'chaser', 300, 40);
    const outside = tough(s, 'chaser', 300, 320);
    smoke(s, 300, 0);
    step(s);
    expect([boss, target, inside, outside].map(isLost)).toEqual([false, false, true, false]);
  });
});

describe('제압 충격기·시작 장비', () => {
  it('제압 충격기는 체력이 25% 이하인 생포 대상을 바로 제압한다', () => {
    const s = squadRun(quietBalance(noFire), [soldier({ id: 'a', loadout: kit(['stun_device']) })]);
    const e = addEnemy(s, 'brute', 80, 0);
    e.speed = 0;
    e.hp = e.maxHp = 100;
    e.captureHp = 20;
    expect(itemBlockReason(s, s.squad[0], 0)).toBe('noTarget');
    e.hp = 25;
    expect(useItem(s, s.squad[0], 0, null)).toBe(true);
    expect(e.suppressed).toBe(true);
    expect(e.alive).toBe(true);
  });

  it('새 캠페인은 첫 소대의 두 명이 수류탄을, 한 명이 방패를 들고 시작하고, 창고 재고도 그대로다', () => {
    const c = newCampaign(7);
    const first = c.squads[0].memberIds.map((id) => c.roster.find((r) => r.id === id)!);
    expect(first.filter((r) => r.loadout.items.includes('grenade'))).toHaveLength(2);
    expect(first.filter((r) => r.loadout.items.includes('riot_shield'))).toHaveLength(1);
    expect(c.roster.filter((r) => r.loadout.items.length > 0)).toHaveLength(3);
    expect(c.inventory).toEqual({ medkit: 1, grenade: 2, riot_shield: 1 });
  });
});
