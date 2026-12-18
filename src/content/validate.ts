// 밸런스 데이터 검증기. 잘못된 수치(음수, NaN, 레벨 배열 길이 불일치, 시간표 빈틈 등)를 빌드 전에 잡는다.
import type { Balance } from './balance';

export function validateBalance(b: Balance): string[] {
  const errors: string[] = [];
  const num = (path: string, v: unknown, opts: { min?: number; gt?: number; int?: boolean } = {}) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return errors.push(`${path}: 유한한 숫자가 아님 (${String(v)})`);
    if (opts.min !== undefined && v < opts.min) errors.push(`${path}: ${v} < ${opts.min}`);
    if (opts.gt !== undefined && v <= opts.gt) errors.push(`${path}: ${v} <= ${opts.gt}`);
    if (opts.int && !Number.isInteger(v)) errors.push(`${path}: 정수가 아님 (${v})`);
  };
  const levels = (path: string, arr: readonly number[], maxLevel: number, gt = 0) => {
    if (arr.length !== maxLevel) errors.push(`${path}: 길이 ${arr.length} ≠ maxLevel ${maxLevel}`);
    arr.forEach((v, i) => num(`${path}[${i}]`, v, { gt }));
  };

  num('run.fixedDt', b.run.fixedDt, { gt: 0 });
  num('run.bossTime', b.run.bossTime, { gt: 0 });
  num('run.timeLimit', b.run.timeLimit, { gt: b.run.bossTime });
  for (const k of ['maxHp', 'speed', 'radius', 'invulnTime', 'pickupRadius'] as const) num(`player.${k}`, b.player[k], { gt: 0 });
  num('player.magnetRadius', b.player.magnetRadius, { min: 0 });
  num('player.magnetSpeed', b.player.magnetSpeed, { min: 0 });
  for (const [kind, e] of Object.entries(b.enemies)) {
    for (const k of ['hp', 'speed', 'contactDamage', 'radius'] as const) num(`enemies.${kind}.${k}`, e[k], { gt: 0 });
    num(`enemies.${kind}.xp`, e.xp, { min: 0, int: true });
  }
  for (const [kind, r] of Object.entries(b.ranged)) {
    for (const k of ['hp', 'speed', 'contactDamage', 'radius', 'holdDistance', 'fireRange', 'fireInterval', 'telegraphTime', 'shotSpeed', 'shotDamage', 'shotRadius', 'shotRange'] as const) {
      num(`ranged.${kind}.${k}`, r[k], { gt: 0 });
    }
    num(`ranged.${kind}.xp`, r.xp, { min: 0, int: true });
    if (!(r.baseKind in b.enemies)) errors.push(`ranged.${kind}.baseKind: 없는 적 ID ${r.baseKind}`);
    if (r.radius > b.boss.radius) errors.push(`ranged.${kind}.radius: 보스 반경(공간 해시 질의 여유)보다 큼`);
  }
  num('enemyShots.maxActive', b.enemyShots.maxActive, { min: 0, int: true });
  for (const k of ['hp', 'speed', 'contactDamage', 'radius', 'dashInterval', 'telegraphTime', 'dashSpeed', 'dashDistance'] as const) {
    num(`boss.${k}`, b.boss[k], { gt: 0 });
  }
  num('xp.base', b.xp.base, { gt: 0, int: true });
  num('xp.perLevel', b.xp.perLevel, { min: 0, int: true });
  num('levelUp.choices', b.levelUp.choices, { gt: 0, int: true });
  num('levelUp.fallbackHeal', b.levelUp.fallbackHeal, { min: 0 });
  num('spawn.maxActive', b.spawn.maxActive, { min: 0, int: true });

  const s = b.spawn.schedule;
  if (s.length === 0) errors.push('spawn.schedule: 비어 있음');
  else {
    if (s[0].from !== 0) errors.push('spawn.schedule[0].from ≠ 0');
    if (s[s.length - 1].to < b.run.timeLimit) errors.push('spawn.schedule: 제한 시간까지 이어지지 않음');
  }
  s.forEach((seg, i) => {
    if (i > 0 && seg.from !== s[i - 1].to) errors.push(`spawn.schedule[${i}]: 이전 구간과 이어지지 않음`);
    if (seg.to <= seg.from) errors.push(`spawn.schedule[${i}]: to <= from`);
    num(`spawn.schedule[${i}].rate`, seg.rate, { min: 0 });
    const ws = Object.entries(seg.weights);
    if (ws.length === 0 || ws.every(([, w]) => !w || w <= 0)) errors.push(`spawn.schedule[${i}].weights: 유효한 가중치 없음`);
    for (const [kind, w] of ws) {
      if (!(kind in b.enemies) && !(kind in b.ranged)) errors.push(`spawn.schedule[${i}].weights: 없는 적 ID ${kind}`);
      num(`spawn.schedule[${i}].weights.${kind}`, w, { min: 0 });
    }
  });

  const w = b.weapons;
  num('weapons.projectile.cooldown', w.projectile.cooldown, { gt: 0 });
  num('weapons.projectile.range', w.projectile.range, { gt: 0 });
  num('weapons.projectile.speed', w.projectile.speed, { gt: 0 });
  levels('weapons.projectile.damage', w.projectile.damage, w.projectile.maxLevel);
  num('weapons.orbit.orbitRadius', w.orbit.orbitRadius, { gt: 0 });
  num('weapons.orbit.rehitInterval', w.orbit.rehitInterval, { gt: 0 });
  levels('weapons.orbit.damage', w.orbit.damage, w.orbit.maxLevel);
  levels('weapons.orbit.blades', w.orbit.blades, w.orbit.maxLevel);
  num('weapons.pulse.cooldown', w.pulse.cooldown, { gt: 0 });
  levels('weapons.pulse.damage', w.pulse.damage, w.pulse.maxLevel);
  levels('weapons.pulse.radius', w.pulse.radius, w.pulse.maxLevel);
  for (const [id, p] of Object.entries(b.passives)) {
    num(`passives.${id}.maxLevel`, p.maxLevel, { gt: 0, int: true });
    num(`passives.${id}.perLevel`, p.perLevel, { gt: 0 });
  }
  if (!(b.player.startWeapon in w)) errors.push(`player.startWeapon: 없는 무기 ID ${b.player.startWeapon}`);
  return errors;
}
