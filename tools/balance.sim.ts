// 밸런스 시뮬레이션 도구 (기획 검토용). 자동 봇으로 여러 시드를 끝까지 플레이해 결과 표를 출력한다.
// 실행: npm run sim:balance  (환경 변수: SEEDS=10, PICKUP=28, AVOID=100, CHAPTER=1|2|3|all)
// 봇은 사람보다 단순하므로 결과는 상대 비교(수치 변경 전/후)용으로만 쓴다.
// CHAPTER 를 생략하면 챕터 1만 돌려 기존 결과(balance-sim-result.md)와 비교할 수 있게 한다.
// 챕터 2·3은 목표 수행 봇(회수: 잔해→후송, 포획: 엘리트 주위 선회→제압 후 곁에 머물기)을 쓴다.
import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { BALANCE } from '../src/content/balance';
import { CHAPTERS, type ChapterDef } from '../src/content/chapters';
import { ABILITIES, FIXED_ABILITY_RANKS } from '../src/content/classes';
import type { CampaignMods, ClassId, DeployedSoldier, RankIndex, RunLaunch, WeaponTier } from '../src/squad/contract';
import { FOUNDRY_PROJECTS } from '../src/content/foundry';
import { queueCommand } from '../src/simulation/commands';
import { densestEnemy, itemBlockReason, itemSlots, medkitPatient } from '../src/simulation/items';
import { fieldLoot } from '../src/simulation/loot';
import { setMoveInput, step } from '../src/simulation/simulation';
import { defaultSquad, storyLaunch } from '../src/simulation/launch';
import { createRunState, type RunState } from '../src/simulation/state';
import { distSq } from '../src/core/math';

const SEEDS = Number(process.env.SEEDS ?? 10);
/** 분대 인원(신병)과 위협도 */
const SQUAD = Number(process.env.SQUAD ?? 4);
const THREAT = Number(process.env.THREAT ?? 0);
/**
 * 병과 분대 실험 (07 능력 발동): CLASSES=assault,heavy,sniper,support RANK=3 이면 그 병과·계급으로,
 * 계급마다 능력을 시드별로 섞어 고른다(편향 줄이기). ABIL=1·2 면 그 번째로 고정. 생략하면 신병 분대.
 */
const CLASSES = process.env.CLASSES ? (process.env.CLASSES.split(',') as ClassId[]) : null;
const RANK = Number(process.env.RANK ?? 1) as RankIndex;
const ABIL = process.env.ABIL ?? 'mix';

function botSquad(seed: number): DeployedSoldier[] {
  const base = defaultSquad(CLASSES ? CLASSES.length : SQUAD);
  if (!CLASSES) return base;
  return base.map((d, i) => {
    const classId = CLASSES[i];
    const abilities: string[] = [];
    for (let r = 1; r <= RANK; r++) {
      const opts = ABILITIES.filter((a) => a.classId === classId && a.rank === r);
      // 고정 계급(일병·소령)은 모두 얻는다 (의무병 일병 = 의무 장비 + 야전 지휘, 결정 45)
      if (FIXED_ABILITY_RANKS.includes(r as RankIndex)) {
        for (const a of opts) if (!(process.env.EXCLUDE ?? '').split(',').includes(a.id)) abilities.push(a.id);
        continue;
      }
      // 섞어 고르기: 시드·대원·계급으로 정하는 결정적 해시 (Math.random 금지)
      const idx = ABIL === 'mix' ? ((seed * 2654435761 + i * 97 + r * 13) >>> 0) % Math.max(1, opts.length) : Math.min(opts.length, Number(ABIL)) - 1;
      const pick = opts[idx] ?? opts[0];
      // EXCLUDE=id,id: 그 능력은 빼고 잰다 (능력 하나의 효과를 가르는 실험용)
      if (pick && !(process.env.EXCLUDE ?? '').split(',').includes(pick.id)) abilities.push(pick.id);
    }
    const items = ITEMS ? ITEMS.split(',').filter(Boolean) : d.loadout.items;
    return { ...d, classId, rank: RANK, abilities, loadout: { weaponTier: TIER, armor: ARMOR, items } };
  });
}
// 후반 장비·캠페인 보정 (난이도 조정 측정용)
const TIER = (process.env.TIER ?? 'conventional') as WeaponTier;
const ARMOR = process.env.ARMOR ?? 'armor_basic';
const ITEMS = process.env.ITEMS;
/** MODS=1: 개량 공방 전 과제·훈련 보정이 모두 켜진 캠페인 (b1266d1 의 런 효과) */
function botMods(): CampaignMods | undefined {
  if (process.env.MODS !== '1') return undefined;
  return {
    bleedOutBonusSec: 10,
    salvage: true,
    reloadMul: 0.8,
    magazineMul: 1.25,
    commandBonusMul: 1.5,
    foundry: FOUNDRY_PROJECTS.map((p) => p.id),
  };
}
function botLaunch(chapter: ChapterDef, seed: number): RunLaunch {
  const l = storyLaunch(chapter, seed, botSquad(seed), THREAT);
  const mods = botMods();
  return mods ? { ...l, campaignMods: mods } : l;
}
const RESCUE = process.env.RESCUE !== '0';
const AVOID = Number(process.env.AVOID ?? 100);
const BOSS_RING = Number(process.env.BOSS_RING ?? 260); // 근접 장치(회전 칼날)가 없어져(결정 26) 총 사거리 안에서 거리를 둔다

/** PATCH='{"abilityFx":{"firestorm":{"dps":0}}}' 처럼 밸런스 일부를 덮어쓴다 (실험용, 깊은 병합) */
function deepPatch(target: Record<string, unknown>, patch: Record<string, unknown>): void {
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') deepPatch(target[k] as Record<string, unknown>, v as Record<string, unknown>);
    else target[k] = v;
  }
}

/**
 * 봇의 소형 장비 사용 (분대 설계 12.4: 자동 사용이 없어져 명령으로 쓴다). 0.5초마다 본다.
 * - 투척형: 사거리 안 가장 밀집한 곳에 적이 ITEM_CLUSTER(기본 6) 이상이면 자동 대상 투척
 * - 구급 키트: 안정화 안 된 쓰러진 대원, 또는 HP 50% 미만 대원이 있으면 자동 대상
 * - 자기 사용(자극제): 분대 주변 적이 많을 때
 * 은폐 연막탄은 쓰지 않는다. ITEMS_BOT=0 (또는 ITEMS_USE=0) 이면 쓰지 않는다 (비교용)
 */
const ITEM_CLUSTER = Number(process.env.ITEM_CLUSTER ?? 6);
function botItems(s: RunState): void {
  if (process.env.ITEMS_BOT === '0' || process.env.ITEMS_USE === '0' || s.tick % 30 !== 0) return;
  const r = s.balance.grenade.radius;
  for (const m of s.squad) {
    if (m.state !== 'active') continue;
    for (const slot of itemSlots(m)) {
      if (slot.itemId === 'stealth_smoke' || itemBlockReason(s, m, slot.slot, true) !== null) continue;
      let use = false;
      if (slot.kind === 'throw') {
        const c = densestEnemy(s, m);
        if (c) {
          let n = 0;
          for (const e of s.enemies) if (e.alive && distSq(c.x, c.y, e.x, e.y) <= r * r) n++;
          use = n >= ITEM_CLUSTER || c.kind === 'boss';
        }
      } else if (slot.kind === 'medkit') {
        const t = medkitPatient(s, m);
        use = !!t && (t.state !== 'active' ? !t.stabilized : t.hp < t.maxHp * 0.5);
      } else if (slot.kind === 'self') {
        let n = 0;
        for (const e of s.enemies) if (e.alive && distSq(m.x, m.y, e.x, e.y) <= 200 * 200) n++;
        use = n >= 15;
      }
      if (use) {
        queueCommand(s, { type: 'useItem', soldier: m.id, slot: slot.slot, target: null });
        break; // 한 번에 한 칸
      }
    }
  }
}

/** 싸울 수 있는 대원이 없으면(서 있는 대원이 모두 누군가를 업고 있음) 탈출을 요청한다 — 소탕 작전이 멈추던 결함 */
function botBailout(s: RunState): void {
  if (s.dropship || s.extraction) return;
  const active = s.squad.filter((m) => m.state === 'active');
  if (active.length > 0 && active.every((m) => m.carrying >= 0)) queueCommand(s, { type: 'requestExtraction' });
}

function makeBalance() {
  const b = structuredClone(BALANCE);
  if (process.env.PATCH) deepPatch(b as unknown as Record<string, unknown>, JSON.parse(process.env.PATCH) as Record<string, unknown>);
  if (process.env.PICKUP) b.loot.pickupRadius = Number(process.env.PICKUP);
  // 조정 실험용: 생성률 기본 배율, 인원당 가산, 보스 HP
  if (process.env.BASE_RATE) b.missionScale.baseRate = Number(process.env.BASE_RATE);
  if (process.env.PER_SOLDIER) b.missionScale.perExtraSoldier = Number(process.env.PER_SOLDIER);
  if (process.env.BOSS_HP) b.boss.hp = Number(process.env.BOSS_HP);
  if (process.env.BOSS_CONTACT) b.boss.contactDamage = Number(process.env.BOSS_CONTACT);
  if (process.env.PER_THREAT) b.missionScale.perThreat = Number(process.env.PER_THREAT);
  if (process.env.HP_THREAT) b.missionScale.hpPerThreat = Number(process.env.HP_THREAT);
  if (process.env.FLAT_THREAT) b.missionScale.flatRatePerThreat = Number(process.env.FLAT_THREAT);
  if (process.env.OBJ_SHARE) b.missionScale.objectiveHpShare = Number(process.env.OBJ_SHARE);
  if (process.env.CURVE) b.missionScale.threatCurve = Number(process.env.CURVE);
  if (process.env.SURGE) b.missionScale.surgePerThreat = Number(process.env.SURGE);
  if (process.env.BOSS_SHARE) b.missionScale.bossHpShare = Number(process.env.BOSS_SHARE);
  for (const k of ['eliminate', 'recover', 'capture'] as const) {
    const v = process.env[`KIND_${k.toUpperCase()}`];
    if (v) b.missionScale.kindThreat[k] = Number(v);
    const c = process.env[`KCURVE_${k.toUpperCase()}`];
    if (c) b.missionScale.kindCurve[k] = Number(c);
  }
  if (process.env.DMG_THREAT) b.missionScale.damagePerThreat = Number(process.env.DMG_THREAT);
  if (process.env.ELITE_THREAT) b.missionScale.elitePerThreat = Number(process.env.ELITE_THREAT);
  if (process.env.LATE_RATE) for (const seg of b.spawn.schedule) if (seg.from >= 300) seg.rate = Number(process.env.LATE_RATE);
  return b;
}

/** 회피 봇: 가까운 적을 피하고, 안전하면 가장 가까운 XP, 보스가 있으면 보스 쪽으로 */
function bot(s: RunState): void {
  let ax = 0;
  let ay = 0;
  for (const e of s.enemies) {
    if (e.kind === 'boss') continue; // 보스는 아래 거리 유지 로직으로 처리
    const dx = s.player.x - e.x;
    const dy = s.player.y - e.y;
    const d2 = dx * dx + dy * dy;
    const rr = AVOID + e.radius;
    if (d2 < rr * rr && d2 > 0) {
      ax += dx / d2;
      ay += dy / d2;
    }
  }
  if (ax === 0 && ay === 0) {
    let best: { x: number; y: number } | null = null;
    let bd = Infinity;
    // 경험치 보석 대신 가까운 전리품을 주우러 간다 (결정 26·27)
    for (const g of s.loot.drops) {
      if (!g.alive) continue;
      const d = (g.x - s.player.x) ** 2 + (g.y - s.player.y) ** 2;
      if (d < bd && d < LOOT_REACH * LOOT_REACH) {
        bd = d;
        best = g;
      }
    }
    const boss = s.boss && s.boss.alive ? s.boss : null;
    if (boss) {
      // 보스와 일정 거리(칼날은 닿고 몸통은 닿지 않는 거리)를 유지하며 원을 그린다.
      const dx = s.player.x - boss.x;
      const dy = s.player.y - boss.y;
      const d = Math.hypot(dx, dy) || 1;
      const want = BOSS_RING;
      const radial = (want - d) / want; // 멀면 접근, 가까우면 이탈
      ax = (dx / d) * radial * 3 + -dy / d;
      ay = (dy / d) * radial * 3 + dx / d;
    } else if (best) {
      ax = best.x - s.player.x;
      ay = best.y - s.player.y;
    }
  }
  const l = Math.hypot(ax, ay);
  setMoveInput(s, l > 0 ? ax / l : 0, l > 0 ? ay / l : 0);
}

/** 적·적 탄 회피 벡터 (가까울수록 강하게) */
function avoidVector(s: RunState): { x: number; y: number } {
  let ax = 0;
  let ay = 0;
  const push = (x: number, y: number, r: number, w: number) => {
    const dx = s.player.x - x;
    const dy = s.player.y - y;
    const d2 = dx * dx + dy * dy;
    const rr = AVOID + r;
    if (d2 < rr * rr && d2 > 0) {
      ax += (dx / d2) * w;
      ay += (dy / d2) * w;
    }
  };
  for (const e of s.enemies) if (e.alive && !e.suppressed && e.kind !== 'boss') push(e.x, e.y, e.radius, 1);
  for (const sh of s.enemyShots) push(sh.x, sh.y, sh.radius, 1.5);
  return { x: ax, y: ay };
}

/** 목표 수행 봇: 회피 벡터 + 목표 방향을 섞는다. 목표가 없으면 기존 봇(XP·보스)을 쓴다. */
function objectiveBot(s: RunState): void {
  const p = s.player;
  const o = s.objective;
  let goal: { x: number; y: number; stopAt: number; orbit?: number } | null = null;
  let avoidWeight = AVOID_WEIGHT;
  // 쓰러진 대원이 있으면 먼저 데리러 간다 (RESCUE=0 이면 끔: 구조 효과 비교용)
  // 빈손인 활동 대원이 있어야 업을 수 있다 (모두 업고 있으면 후송 지점으로 — 끝나지 않던 시드의 원인)
  const freeHands = s.squad.some((m) => m.state === 'active' && m.carrying < 0);
  const downed = RESCUE && freeHands ? s.squad.find((m) => m.state === 'downed') : undefined;
  if (downed) {
    goal = { x: downed.x, y: downed.y, stopAt: 0 };
    avoidWeight = AVOID_WEIGHT * 0.3;
  } else if (s.extraction) {
    // 후송 지점이 열리면(목표 달성) 어떤 목표든 그리로 간다. 탑승은 구역 안에서만(분대 설계 12.1).
    // 비행 중에는 착륙 구역 둘레를 돌며(군중을 끌고 다니며) 기다리고, 착륙하면 회피를 줄여 들어간다
    const landed = !s.dropship || s.dropship.phase !== 'inbound';
    goal = landed ? { x: s.extraction.x, y: s.extraction.y, stopAt: 0 } : { x: s.extraction.x, y: s.extraction.y, stopAt: 0, orbit: LZ_ORBIT };
    // 착륙 뒤: 멀리서는 회피를 조금 남겨 뚫고(신병 분대가 전멸하지 않게), 가까우면(LZ_NEAR) 회피 없이 한가운데 선다
    // (회피에 밀려 대장이 흔들리면 대형 끝 대원이 구역 밖에 남아 실종된다)
    if (landed) {
      const near = Math.hypot(p.x - s.extraction.x, p.y - s.extraction.y) <= LZ_NEAR;
      avoidWeight = near ? 0 : AVOID_WEIGHT * Number(process.env.EXTRACT_AVOID ?? 0.25);
    }
  } else if (o.kind === 'recover') {
    if (o.extractionOpen) goal = { x: o.extraction.x, y: o.extraction.y, stopAt: 0 };
    else {
      let bd = Infinity;
      for (const d of o.debris) {
        if (d.collected) continue;
        const dd = (d.x - p.x) ** 2 + (d.y - p.y) ** 2;
        if (dd < bd) {
          bd = dd;
          goal = { x: d.x, y: d.y, stopAt: 0 };
        }
      }
    }
  } else if (o.kind === 'rescue' && o.following < (o.def.evac ? o.civilians.filter((c) => c.state !== 'dead').length : o.def.required)) {
    // 구조: 가장 가까운 기다리는 시민에게 (필요 인원을 모으면 기존 봇이 보스로 간다)
    let bd = Infinity;
    for (const c of o.civilians) {
      if (c.state !== 'waiting') continue;
      const dd = (c.x - p.x) ** 2 + (c.y - p.y) ** 2;
      if (dd < bd) {
        bd = dd;
        goal = { x: c.x, y: c.y, stopAt: 0 };
      }
    }
  } else if (o.kind === 'destroy') {
    // 파괴: 가장 가까운 구조물 둘레를 사거리 안에서 돈다
    let bd = Infinity;
    for (const e of o.structures) {
      if (!e.alive) continue;
      const dd = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
      if (dd < bd) {
        bd = dd;
        goal = { x: e.x, y: e.y, stopAt: 0, orbit: ELITE_RING };
      }
    }
  } else if (o.kind === 'capture' && o.target?.alive) {
    const t = o.target;
    // 제압 전에는 사거리 안에서 선회(몸통 접촉 회피), 제압 후에는 확보 반경 안쪽으로
    goal = t.suppressed ? { x: t.x, y: t.y, stopAt: o.def.holdRadius * 0.5 } : { x: t.x, y: t.y, stopAt: 0, orbit: ELITE_RING };
    // 제압 후에는 피해를 감수하고 확보 반경 안에 머문다(회피를 크게 줄임).
    if (t.suppressed) avoidWeight = AVOID_WEIGHT * HOLD_AVOID;
  }
  if (!goal) {
    bot(s);
    return;
  }
  const av = avoidVector(s);
  const dx = goal.x - p.x;
  const dy = goal.y - p.y;
  const d = Math.hypot(dx, dy) || 1;
  let gx = 0;
  let gy = 0;
  if (goal.orbit) {
    const radial = (d - goal.orbit) / goal.orbit;
    gx = (dx / d) * radial * 3 - dy / d;
    gy = (dy / d) * radial * 3 + dx / d;
  } else if (d > goal.stopAt) {
    gx = dx / d;
    gy = dy / d;
  }
  const gl = Math.hypot(gx, gy) || 1;
  const ax = gx / gl + av.x * avoidWeight;
  const ay = gy / gl + av.y * avoidWeight;
  const l = Math.hypot(ax, ay);
  setMoveInput(s, l > 0 ? ax / l : 0, l > 0 ? ay / l : 0);
}

const AVOID_WEIGHT = Number(process.env.AVOID_WEIGHT ?? 60);
/** 수송기 비행 중 착륙 구역 둘레 선회 반경 */
const LZ_ORBIT = Number(process.env.LZ_ORBIT ?? 160);
/** 착륙 뒤 이 거리 안이면 회피 없이 착륙 구역 한가운데로 */
const LZ_NEAR = Number(process.env.LZ_NEAR ?? 220);
/** 엘리트 주위 선회 거리: 방어 드론(궤도 65)·충격파가 닿고 몸통(접촉 38)은 닿지 않는 거리 */
const ELITE_RING = Number(process.env.ELITE_RING ?? 80);
/** 제압 후 확보 중 회피 가중치 배율 */
const HOLD_AVOID = Number(process.env.HOLD_AVOID ?? 0.1);
/** 봇이 주우러 가는 전리품 거리 */
const LOOT_REACH = Number(process.env.LOOT_REACH ?? 400);

function lootText(bag: Record<string, number>): string {
  const keys = Object.keys(bag).sort();
  return keys.length ? keys.map((k) => `${k.replace('specimen:', '유해:')} ${bag[k]}`).join(', ') : '-';
}

function runChapter(chapter: ChapterDef): string {
  const objective = chapter.objective.kind !== 'survive';
  const rows: string[] = [
    `# 밸런스 시뮬레이션 결과 — 작전 ${chapter.number} ${chapter.title} (${chapter.objective.kind}) (seeds=${SEEDS}, squad=${CLASSES ? `${CLASSES.join('+')} 계급${RANK} 능력${ABIL} ${TIER}/${ARMOR}${ITEMS ? `/${ITEMS}` : ''}${process.env.MODS === '1' ? ' 보정 전부' : ''}` : SQUAD}, threat=${THREAT}, pickup=${makeBalance().loot.pickupRadius}, avoid=${AVOID}${objective ? `, avoidWeight=${AVOID_WEIGHT}` : `, bossRing=${BOSS_RING}`})`,
    '',
    '| 시드 | 결과 | 시간 | 처치 | 받은 피해 | 보스 등장 시 분대 HP | 귀환/전사 | 쓰러짐 | 목표 진행 | 확보 전리품 | 현장 잔여 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  let wins = 0;
  // 병과별 기여: 대원 자리마다 준 피해·처치·쓰러짐 합 (시드 전체)
  const contrib: { cls: string; dmg: number; kills: number; downs: number }[] = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    const s = createRunState(seed, makeBalance(), botLaunch(chapter, seed));
    // 보스 등장 시점의 분대 HP 합 (보스전 전에 얼마나 남았는지)
    let hpAtBoss = -1;
    // 안전장치: 작전이 끝나지 않으면(시뮬레이션 결함) 1시간 게임 시간에서 멈추고 표에 남긴다
    const maxTicks = Number(process.env.MAX_SEC ?? 3600) * 60;
    while (s.phase !== 'ended' && s.tick < maxTicks) {
      if (hpAtBoss < 0 && s.bossSpawned) hpAtBoss = s.squad.reduce((a, m) => a + (m.state === 'active' ? m.hp : 0), 0);
      // 생존 작전에서 보스가 살아 있는 채로 시간 초과 수송기가 오는 중이면(분대 설계 12.1) 착륙 전까지 보스전을 이어 간다.
      // 그 사이 보스를 잡으면 목표 달성으로 바뀐다. 바로 착륙 지점으로 뛰면 적 사이를 가로지르다 전멸한다.
      const holdBoss = !objective && s.dropship?.phase === 'inbound' && !s.bossDefeated;
      if (objective || (s.extraction && !holdBoss) || s.squad.some((m) => m.state === 'downed')) objectiveBot(s);
      else bot(s);
      botItems(s);
      botBailout(s);
      step(s);
      // TRACE=2: 수송기 착륙 뒤 0.5초마다 탑승 상황
      if (process.env.TRACE === '2' && s.dropship && s.dropship.phase !== 'inbound' && s.tick % 30 === 0) {
        const d = s.dropship;
        console.log(
          `t=${s.time.toFixed(1)} ${d.phase} 탑승=${d.boarded.join(',')} 남김=${d.leftBehind.join(',')}`,
          s.squad.map((m) => `${m.index}:${m.state}:${Math.round(Math.hypot(m.x - d.x, m.y - d.y))}`).join(' '),
          `반경=${d.radius} 대장거리=${Math.round(Math.hypot(s.player.x - d.x, s.player.y - d.y))}`,
        );
      }
      // TRACE=1: 10초마다 상태 한 줄 (원인 조사용)
      if (process.env.TRACE === '1' && s.tick % 600 === 0) {
        console.log(
          `t=${s.time.toFixed(0)} 처치=${s.kills} 적=${s.enemies.length} 불=${s.squadFx.fires.length} 탄=${s.projectiles.length}`,
          s.squad.map((m) => `${m.classId}:${m.state}:${Math.round(m.hp)}:탄${m.ammo ?? '?'}:장${m.reloadLeft?.toFixed?.(1) ?? '?'}`).join(' '),
        );
      }
      s.events.length = 0;
    }
    if (s.phase !== 'ended') {
      // 끝나지 않은 작전: 원인 조사용 상태 덤프
      console.log(
        `미종료 seed=${seed}`,
        JSON.stringify({
          phase: s.phase,
          time: s.time,
          squad: s.squad.map((m) => `${m.state}:${Math.round(m.hp)}:${m.bleedLeft?.toFixed?.(1) ?? ''}`),
          extraction: s.extraction,
          objective: { ...s.objective, target: undefined, def: undefined },
        }),
      );
    }
    if (s.outcome?.result === 'victory') wins++;
    s.squad.forEach((m, i) => {
      const c = (contrib[i] ??= { cls: m.classId, dmg: 0, kills: 0, downs: 0 });
      c.dmg += m.damageDealt;
      c.kills += m.kills;
      c.downs += m.downedCount;
    });
    const o = s.objective;
    const progress =
      o.kind === 'recover'
        ? `잔해 ${o.collected}/${o.debris.length}${o.extracted ? ' 후송' : ''}`
        : o.kind === 'rescue'
          ? `시민 ${o.following}/${o.def.required} 생존 ${o.civilians.filter((c) => c.state !== 'dead').length}${s.boss ? ` 보스 HP ${Math.round(s.boss.hp)}` : ''}`
          : o.kind === 'destroy'
            ? `구조물 ${o.destroyed}/${o.structures.length}${s.boss ? ` 보스 HP ${Math.round(s.boss.hp)}` : ''}`
            : o.kind === 'capture'
          ? o.target
            ? `보호막 ${Math.round(o.target.elite?.shield ?? 0)} HP ${Math.round(o.target.hp)}${o.suppressed ? ` 제압 확보 ${(o.holdTicks / 60).toFixed(1)}s` : ''}`
            : '미등장'
          : s.boss
            ? `보스 HP ${Math.round(s.boss.hp)}`
            : '-';
    rows.push(
      `| ${seed} | ${s.outcome?.result}/${s.outcome?.reason} | ${s.time.toFixed(1)} | ${s.kills} | ${s.stats.damageTaken} | ${hpAtBoss < 0 ? '-' : Math.round(hpAtBoss)} | ${s.squad.filter((m) => m.state === 'extracted').length}/${s.squad.filter((m) => m.state === 'dead').length} | ${s.squad.reduce((a, m) => a + m.downedCount, 0)} | ${progress} | ${lootText(s.loot.secured)} | ${lootText(fieldLoot(s))} |`,
    );
  }
  rows.push('', `승리 ${wins}/${SEEDS}`);
  const dmgSum = contrib.reduce((a, c) => a + c.dmg, 0) || 1;
  const killSum = contrib.reduce((a, c) => a + c.kills, 0) || 1;
  rows.push(
    '',
    `병과별 기여 (피해% / 처치% / 쓰러짐): ${contrib.map((c) => `${c.cls} ${((100 * c.dmg) / dmgSum).toFixed(0)}/${((100 * c.kills) / killSum).toFixed(0)}/${c.downs}`).join(', ')}`,
  );
  return rows.join('\n');
}

it('밸런스 시뮬레이션', () => {
  const which = process.env.CHAPTER ?? '1';
  const list = which === 'all' ? CHAPTERS : CHAPTERS.filter((c) => String(c.number) === which);
  if (list.length === 0) throw new Error(`알 수 없는 CHAPTER=${which}`);
  const outs: string[] = [];
  for (const c of list) {
    const out = runChapter(c);
    outs.push(out);
    console.log(out);
  }
  // 챕터 1만 돌린 경우 기존 파일 이름을 유지한다.
  writeFileSync(process.env.OUT ?? (which === '1' ? 'balance-sim-result.md' : `balance-sim-result-ch${which}.md`), outs.join('\n\n'));
}, 1800000);
