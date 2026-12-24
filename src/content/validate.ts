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
  // 강습체 (03 3.6.4)
  const br = b.breaker;
  for (const k of ['hp', 'speed', 'radius', 'damageMul', 'interval', 'dashRange', 'aimTime', 'dashSpeed', 'dashDistance'] as const) num(`breaker.${k}`, br[k], { gt: 0 });
  for (const k of ['dashDamage', 'knockback', 'stagger'] as const) num(`breaker.${k}`, br[k], { min: 0 });
  const tr = b.trooper;
  for (const k of ['hp', 'speed', 'radius', 'throwInterval', 'throwRange', 'clumpRadius', 'fuse', 'blastRadius', 'poseTime', 'roarRadius', 'roarTime', 'roarMul'] as const) num(`trooper.${k}`, tr[k], { gt: 0 });
  num('trooper.blastDamage', tr.blastDamage, { min: 0 });
  num('trooper.roarCooldown', tr.roarCooldown, { min: 0 });
  if (!Number.isInteger(tr.clumpMin) || tr.clumpMin < 1) errors.push('trooper.clumpMin: 1 이상 정수가 아님');
  // 통제체 (03 3.6.4)
  const ct = b.controller;
  for (const k of ['hp', 'speed', 'radius', 'interval', 'range', 'aimTime', 'failTime', 'resistTime', 'moveMul', 'cancelDamage'] as const) num(`controller.${k}`, ct[k], { gt: 0 });
  num('controller.strength', ct.strength, { min: 0 });
  num('controller.squadRest', ct.squadRest, { min: 0 });
  if (ct.moveMul > 1) errors.push('controller.moveMul: 1 보다 큼');
  // 강하체 (03 3.6.4)
  const gl = b.glider;
  for (const k of ['hp', 'speed', 'radius', 'interval', 'jumpRange', 'riseTime', 'landTime', 'landMin', 'landMax', 'landRadius', 'stallTime'] as const) num(`glider.${k}`, gl[k], { gt: 0 });
  num('glider.landDamage', gl.landDamage, { min: 0 });
  if (gl.landMax < gl.landMin) errors.push('glider.landMax: landMin 보다 작음');
  // 보수 드론 (03 3.6.4 E)
  const rd = b.repairDrone;
  for (const k of ['hp', 'speed', 'radius', 'range', 'repairFrac', 'orbit', 'armReach', 'armTime', 'blastRadius'] as const) num(`repairDrone.${k}`, rd[k], { gt: 0 });
  num('repairDrone.blastDamage', rd.blastDamage, { min: 0 });
  // 번식체·숙주 (03 3.6.4 D)
  const inf = b.infestation;
  num('infestation.seekRadius', inf.seekRadius, { min: 0 });
  num('infestation.grabTime', inf.grabTime, { min: 0 });
  num('infestation.infectReach', inf.infectReach, { min: 0 });
  for (const k of ['hp', 'speed', 'radius', 'hatchTime'] as const) num(`infestation.host.${k}`, inf.host[k], { gt: 0 });
  num('infestation.host.contactDamage', inf.host.contactDamage, { min: 0 });
  num('infestation.host.warnTime', inf.host.warnTime, { min: 0 });
  num('infestation.host.larvae', inf.host.larvae, { min: 0, int: true });
  if (!(inf.host.larvaKind in b.enemies)) errors.push(`infestation.host.larvaKind: 없는 적 ID ${inf.host.larvaKind}`);
  if (inf.host.radius > b.boss.radius) errors.push('infestation.host.radius: 보스 반경(공간 해시 질의 여유)보다 큼');
  // 군중 역할 (03 3.6.4)
  const fl = b.crowdRoles.flank;
  num('crowdRoles.flank.angleDeg', fl.angleDeg, { min: 0 });
  if (fl.angleDeg >= 90) errors.push('crowdRoles.flank.angleDeg: 90 미만이어야 표적에 다가간다');
  num('crowdRoles.flank.straightDistance', fl.straightDistance, { min: 0 });
  const ar = b.crowdRoles.armor;
  num('crowdRoles.armor.threshold', ar.threshold, { gt: 0 });
  if (ar.threshold >= 1) errors.push('crowdRoles.armor.threshold: 1 미만이어야 한다');
  num('crowdRoles.armor.damageMul', ar.damageMul, { gt: 0 });
  num('crowdRoles.armor.brokenSpeedMul', ar.brokenSpeedMul, { gt: 0 });
  const pk = b.crowdRoles.packs;
  num('crowdRoles.packs.from', pk.from, { min: 0 });
  for (const k of ['every', 'sizeMin', 'sizeMax', 'maxLeaders'] as const) num(`crowdRoles.packs.${k}`, pk[k], { gt: 0, int: true });
  for (const k of ['leaderHpMul', 'leaderRadiusMul', 'auraRadius', 'auraSpeedMul', 'freezeTime', 'spacing'] as const) num(`crowdRoles.packs.${k}`, pk[k], { gt: 0 });
  if (pk.sizeMin < 2 || pk.sizeMax < pk.sizeMin) errors.push('crowdRoles.packs: 무리 크기는 2 이상, sizeMin ≤ sizeMax');
  if (b.enemies.chaser.radius * pk.leaderRadiusMul > b.boss.radius) errors.push('crowdRoles.packs.leaderRadiusMul: 보스 반경(공간 해시 질의 여유)보다 큼');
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
    if (seg.arc !== undefined) num(`spawn.schedule[${i}].arc`, seg.arc, { gt: 0 });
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

  // 분대 (작업 A)
  const q = b.squad;
  for (const k of ['speed', 'soldierRadius', 'formationSpacing', 'followSpeedMul', 'bleedTime', 'defaultHp'] as const) num(`squad.${k}`, q[k], { gt: 0 });
  for (const k of ['invulnTime', 'carryReach', 'stabilizeReach', 'bleedPerWill', 'defaultWill'] as const) num(`squad.${k}`, q[k], { min: 0 });
  num('squad.carrySlow', q.carrySlow, { min: 0 });
  num('squad.tacticalReloadBelow', q.tacticalReloadBelow, { min: 0 });
  num('squad.manualReload.below', q.manualReload.below, { gt: 0 });
  num('squad.manualReload.belowEngaged', q.manualReload.belowEngaged, { gt: 0 });
  num('squad.manualReload.perSoldiers', q.manualReload.perSoldiers, { gt: 0, int: true });
  num('squad.manualReload.timeMul', q.manualReload.timeMul, { gt: 0 });
  num('squad.manualReload.breakRadius', q.manualReload.breakRadius, { min: 0 });
  num('squad.closeFireRadius', q.closeFireRadius, { gt: 0 });
  num('squad.bossCloseThreatRadius', q.bossCloseThreatRadius, { min: 0 });
  num('squad.ammoShareRadius', q.ammoShareRadius, { gt: 0 });
  num('squad.fieldCommand.radius', q.fieldCommand.radius, { gt: 0 });
  num('squad.fieldCommand.fireRateBonus', q.fieldCommand.fireRateBonus, { min: 0 });
  num('squad.fieldCommand.aim', q.fieldCommand.aim, { min: 0 });
  num('squad.coverReloadBelow', q.coverReloadBelow, { min: 0 });
  if (q.carrySlow >= 1) errors.push('squad.carrySlow: 1 이상이면 업은 분대가 멈춘다');
  num('squad.minSpeedMul', q.minSpeedMul, { gt: 0 });
  num('squad.defaultAim', q.defaultAim, { min: 0 });
  if (q.defaultAim > 100) errors.push('squad.defaultAim: 100 초과');
  if (q.firepower.length !== w.projectile.maxLevel) errors.push(`squad.firepower: 길이 ${q.firepower.length} ≠ 분대 화기 단계 ${w.projectile.maxLevel}`);
  q.firepower.forEach((v, i) => num(`squad.firepower[${i}]`, v, { gt: 0 }));
  for (const [id, c] of Object.entries(b.classes)) {
    if (!(c.weapon in b.squadWeapons)) errors.push(`classes.${id}.weapon: 없는 분대 무기 ${c.weapon}`);
  }
  for (const [id, sw] of Object.entries(b.squadWeapons)) {
    for (const k of ['cooldown', 'damage', 'range', 'speed', 'radius'] as const) num(`squadWeapons.${id}.${k}`, sw[k], { gt: 0 });
    for (const k of ['spread', 'cone', 'pierce'] as const) num(`squadWeapons.${id}.${k}`, sw[k], { min: 0 });
    num(`squadWeapons.${id}.pellets`, sw.pellets, { gt: 0, int: true });
    num(`squadWeapons.${id}.pierce`, sw.pierce, { int: true });
    num(`squadWeapons.${id}.burst`, sw.burst, { gt: 0, int: true });
    num(`squadWeapons.${id}.burstInterval`, sw.burstInterval, { min: 0 });
    if (sw.burst > 1 && sw.burstInterval * (sw.burst - 1) >= sw.cooldown) errors.push(`squadWeapons.${id}: 점사가 발사 간격보다 길다`);
    num(`squadWeapons.${id}.heatTime`, sw.heatTime, { min: 0 });
    num(`squadWeapons.${id}.heatSpreadMul`, sw.heatSpreadMul, { gt: 0 });
    num(`squadWeapons.${id}.magazine`, sw.magazine, { gt: 0, int: true });
    num(`squadWeapons.${id}.reloadTime`, sw.reloadTime, { gt: 0 });
    if (sw.magazine < sw.burst) errors.push(`squadWeapons.${id}: 탄창이 점사 한 묶음보다 작다`);
  }
  for (const [k, v] of Object.entries(b.grenade)) num(`grenade.${k}`, v, { gt: 0 });
  for (const [k, v] of Object.entries(b.extraction)) num(`extraction.${k}`, v, { gt: 0 });
  for (const [k, v] of Object.entries(b.dropship)) num(`dropship.${k}`, v, { gt: 0 });
  for (const [k, v] of Object.entries(b.items)) {
    if (typeof v === 'number') num(`items.${k}`, v, { gt: 0 });
    else for (const [kind, w] of Object.entries(v)) num(`items.${k}.${kind}`, w, { gt: 0 });
  }
  if (b.extraction.distMax < b.extraction.distMin) errors.push('extraction.distMax < distMin');
  // 처치 전리품 (결정 27)
  num('loot.pickupRadius', b.loot.pickupRadius, { gt: 0 });
  num('loot.magnetRadius', b.loot.magnetRadius, { min: 0 });
  num('loot.magnetSpeed', b.loot.magnetSpeed, { min: 0 });
  num('loot.maxField', b.loot.maxField, { gt: 0, int: true });
  const lootKeys = new Set(['sample', 'alloy', 'core', 'fragment', 'rare']);
  for (const [enemyId, row] of Object.entries(b.loot.table)) {
    for (const [key, entry] of Object.entries(row)) {
      if (!lootKeys.has(key)) errors.push(`loot.table.${enemyId}: 알 수 없는 재료 ${key}`);
      const [chance, amount] = entry ?? [0, 0];
      num(`loot.table.${enemyId}.${key}[0]`, chance, { gt: 0 });
      if (chance > 1) errors.push(`loot.table.${enemyId}.${key}: 확률이 1보다 크다`);
      num(`loot.table.${enemyId}.${key}[1]`, amount, { gt: 0, int: true });
    }
  }
  num('missionScale.baseRate', b.missionScale.baseRate, { gt: 0 });
  num('missionScale.perExtraSoldier', b.missionScale.perExtraSoldier, { min: 0 });
  num('missionScale.perThreat', b.missionScale.perThreat, { min: 0 });
  const horde = b.missionScale.horde;
  if (horde.byThreat.length === 0) errors.push('missionScale.horde.byThreat: 비어 있음');
  [...horde.byThreat, horde.indoor].forEach((h, i) => {
    num(`missionScale.horde[${i}].count`, h.count, { min: 1 });
    num(`missionScale.horde[${i}].hp`, h.hp, { gt: 0 });
    num(`missionScale.horde[${i}].damage`, h.damage, { gt: 0 });
    num(`missionScale.horde[${i}].open`, h.open, { min: 1 });
    num(`missionScale.horde[${i}].burst`, h.burst, { min: 0 });
    num(`missionScale.horde[${i}].pass`, h.pass, { min: 0 });
  });
  num('missionScale.horde.opening.fadeSec', horde.opening.fadeSec, { gt: horde.opening.holdSec });
  horde.byThreat.forEach((h, i) => {
    if (i > 0 && h.threat <= horde.byThreat[i - 1].threat) errors.push(`missionScale.horde.byThreat[${i}].threat: 오름차순이 아님`);
  });
  for (const [kind, share] of Object.entries(horde.kindShare)) num(`missionScale.horde.kindShare.${kind}`, share, { min: 0 });
  for (const [id, t] of Object.entries(horde.byChapter)) {
    if (!t) continue;
    num(`missionScale.horde.byChapter.${id}.share`, t.share, { min: 0 });
    num(`missionScale.horde.byChapter.${id}.hp`, t.hp, { gt: 0 });
    num(`missionScale.horde.byChapter.${id}.damage`, t.damage, { gt: 0 });
  }
  if (b.missionScale.difficultyHp.length !== 3) errors.push('missionScale.difficultyHp: 난이도 1~3 세 값이 아님');
  b.missionScale.difficultyHp.forEach((v, i) => num(`missionScale.difficultyHp[${i}]`, v, { gt: 0 }));
  for (const [id, t] of Object.entries(b.weaponTiers)) {
    for (const k of ['damageMul', 'cooldownMul', 'speedMul'] as const) num(`weaponTiers.${id}.${k}`, t[k], { gt: 0 });
  }
  // 발동형 능력 효과 (07). 모든 수치는 0 이상, 배율·비율은 양수
  const walk = (path: string, v: unknown): void => {
    if (typeof v === 'number') num(path, v, { min: 0 });
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(`${path}.${k}`, x);
  };
  walk('abilityFx', b.abilityFx);
  walk('foundrySim', b.foundrySim);
  num('abilityFx.checkEveryTicks', b.abilityFx.checkEveryTicks, { gt: 0, int: true });
  num('classKits.rocket.minCluster', b.classKits.rocket.minCluster, { gt: 0, int: true });
  for (const [id, mods] of Object.entries(b.abilities)) {
    for (const [k, v] of Object.entries(mods)) num(`abilities.${id}.${k}`, v as number, {});
  }
  return errors;
}
