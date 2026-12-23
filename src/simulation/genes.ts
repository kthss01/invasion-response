// 유전자 강화의 전투 효과 (강화 병사 09 5절). 데이터와 수치는 src/content/genes.ts [잠정].
// 다른 파일은 이 파일의 함수를 한 줄씩 부르기만 한다. 난수를 쓰지 않고, 유전자가 없는 대원에게는 상태를 만들지 않으므로
// 강화 병사가 없는 작전은 같은 시드에서 전과 똑같은 결과가 나온다.
import { findGene, GENE_FX, GENES } from '../content/genes';
import { clamp, distSq } from '../core/math';
import type { GeneSlot } from '../squad/contract';
import { enemyFx, reviveSoldier } from './abilities';
import { cellsOn, healSoldier } from './healthCells';
import { damageEnemy } from './combat';
import { nearestActiveSoldier } from './squad';
import type { Enemy, RunState, Soldier } from './state';

export interface SoldierGenes {
  /** 가진 유전자 ID */
  ids: readonly string[];
  /** 추적 시야: 방금 쏜 탄이 빗나갔다 (다음 사격에서 쓰고 지운다) */
  missed: boolean;
  /** 원시 망막: 먼 적을 맞힌 수 */
  farHits: number;
  /** 예비 심장: 남은 횟수와 일어나기까지 남은 초 (0 = 뛰고 있지 않음) */
  heartUses: number;
  heartLeft: number;
  /** 투쟁 분비샘: 다음 발동까지 쌓인 처치 */
  rushKills: number;
  /** 재생 골수: 마지막으로 맞은 뒤 지난 초와 덜 찬 회복량 */
  calm: number;
  regen: number;
}

/** 출격 데이터의 유전자 → 런 상태. 아는 유전자가 없으면 undefined */
export function createSoldierGenes(genes: Partial<Record<GeneSlot, string>> | undefined): SoldierGenes | undefined {
  if (!genes) return undefined;
  const ids = GENES.filter((g) => genes[g.slot] === g.id).map((g) => g.id);
  if (ids.length === 0) return undefined;
  return { ids, missed: false, farHits: 0, heartUses: ids.includes('second_heart') ? GENE_FX.secondHeart.uses : 0, heartLeft: 0, rushKills: 0, calm: 0, regen: 0 };
}

function has(s: Soldier | undefined, id: string): boolean {
  return s?.genes?.ids.includes(id) ?? false;
}

/** 출격할 때 한 번 더하는 능력치: 신경 방벽(의지)·신경 반격(조준)·도약 근육(기동) */
export function applyGeneStats(s: Soldier): void {
  if (has(s, 'mind_wall')) s.will += GENE_FX.mindWall.will;
  if (has(s, 'mind_recoil')) s.aim = clamp(s.aim + GENE_FX.mindRecoil.aim, 0, 100);
  if (has(s, 'spring_legs')) s.mobility *= GENE_FX.springLegs.mobilityMul;
}

function trigger(state: RunState, s: Soldier, id: string, x = s.x, y = s.y): void {
  state.events.push({ type: 'geneTriggered', index: s.index, geneId: id, x, y });
}

// ─── 뇌 ───

/** 정신 교란 시간 배율 */
export function mindTimeMul(s: Soldier): number {
  if (has(s, 'mind_wall')) return GENE_FX.mindWall.mindMul;
  return has(s, 'mind_recoil') ? GENE_FX.mindRecoil.mindMul : 1;
}

/** 신경 반격: 교란을 건 적이 피해를 받고 멈춘다 */
export function onMindStruck(state: RunState, s: Soldier, e: Enemy): void {
  if (!has(s, 'mind_recoil') || !e.alive) return;
  trigger(state, s, 'mind_recoil', e.x, e.y);
  const fx = enemyFx(e);
  fx.stunLeft = Math.max(fx.stunLeft ?? 0, GENE_FX.mindRecoil.stunSec);
  fx.jamLeft = Math.max(fx.jamLeft ?? 0, GENE_FX.mindRecoil.stunSec);
  damageEnemy(state, e, Math.round(e.maxHp * GENE_FX.mindRecoil.hpFrac), s.index);
}

// ─── 눈 ───

/** 아군 탄이 아무도 맞히지 못하고 사라졌다 */
export function onShotMissed(state: RunState, owner: number): void {
  const s = state.squad[owner];
  if (has(s, 'tracking_eye')) s.genes!.missed = true;
}

/** 이번 사격의 퍼짐 배율. 추적 시야를 쓰면 지운다 */
export function takeTrackingSpread(s: Soldier): number {
  if (!s.genes?.missed) return 1;
  s.genes.missed = false;
  return GENE_FX.trackingEye.spreadMul;
}

/** 원시 망막: 이 명중의 피해 배율. range 는 이 대원의 사거리 */
export function farEyeMul(state: RunState, owner: number, e: Enemy, range: () => number): number {
  const s = state.squad[owner];
  if (!has(s, 'far_eye')) return 1;
  const min = range() * GENE_FX.farEye.minRangeFrac;
  if (distSq(s.x, s.y, e.x, e.y) <= min * min) return 1;
  const g = s.genes!;
  g.farHits += 1;
  return g.farHits % GENE_FX.farEye.every === 0 ? GENE_FX.farEye.damageMul : 1;
}

// ─── 심장 ───

/** 예비 심장: 쓰러진 순간 스스로 지혈하고 뛰기 시작한다. 발동했으면 true */
export function startSecondHeart(state: RunState, s: Soldier): boolean {
  const g = s.genes;
  if (!g || g.heartUses <= 0) return false;
  g.heartUses -= 1;
  g.heartLeft = GENE_FX.secondHeart.delaySec;
  trigger(state, s, 'second_heart');
  return true;
}

/** 투쟁 분비샘: 처치가 쌓이면 가까운 활동 대원(자신 포함)의 피해가 잠시 오른다 */
export function onGeneKill(state: RunState, s: Soldier): void {
  if (s.state !== 'active' || !has(s, 'battle_rush')) return;
  const f = GENE_FX.battleRush;
  s.genes!.rushKills += 1;
  if (s.genes!.rushKills < f.kills) return;
  s.genes!.rushKills = 0;
  trigger(state, s, 'battle_rush');
  for (const o of state.squad) if (o.state === 'active' && distSq(o.x, o.y, s.x, s.y) <= f.radius * f.radius) o.rushLeft = f.sec;
}

export function rushDamageMul(s: Soldier): number {
  return (s.rushLeft ?? 0) > 0 ? GENE_FX.battleRush.damageMul : 1;
}

// ─── 피부 ───

/** 감지 피부: 움직이는 동안 원거리 피해 배율 */
export function sensingSkinMul(s: Soldier, ranged: boolean): number {
  return ranged && s.stillTime <= 0 && has(s, 'sensing_skin') ? GENE_FX.sensingSkin.rangedMul : 1;
}

function camouflaged(s: Soldier): boolean {
  return has(s, 'camo_skin') && s.stillTime >= GENE_FX.camoSkin.stillSec;
}

/** 적이 노릴 대원: 가장 가까운 활동 대원. 보호색으로 숨은 대원은 더 멀리 있는 것으로 본다 */
export function targetSoldier(state: RunState, x: number, y: number): Soldier | null {
  if (!state.squad.some(camouflaged)) return nearestActiveSoldier(state, x, y);
  let best: Soldier | null = null;
  let bestSq = Infinity;
  for (const s of state.squad) {
    if (s.state !== 'active') continue;
    const d = distSq(x, y, s.x, s.y) * (camouflaged(s) ? GENE_FX.camoSkin.distanceMul ** 2 : 1);
    if (d < bestSq) {
      bestSq = d;
      best = s;
    }
  }
  return best;
}

// ─── 다리 ───

/** 도약 근육: 동료를 업어도 느려지지 않는다 */
export function carriesFreely(s: Soldier): boolean {
  return has(s, 'spring_legs');
}

/** 재생 골수: 맞으면 처음부터 다시 센다 */
export function onGeneHurt(s: Soldier): void {
  if (!s.genes) return;
  s.genes.calm = 0;
  s.genes.regen = 0;
}

/** 매 틱: 북돋움 시간, 예비 심장, 재생 골수. 쓰러짐 처리 뒤에 부른다 */
export function updateGenes(state: RunState, dt: number): void {
  for (const s of state.squad) {
    if ((s.rushLeft ?? 0) > 0) s.rushLeft = Math.max(0, s.rushLeft! - dt);
    const g = s.genes;
    if (!g) continue;
    if (g.heartLeft > 0) {
      if (s.state !== 'downed' && s.state !== 'carried') g.heartLeft = 0; // 먼저 일어났거나 떠났다
      else {
        g.heartLeft = Math.max(0, g.heartLeft - dt);
        if (g.heartLeft === 0) reviveSoldier(state, s, s.maxHp * GENE_FX.secondHeart.hpFrac);
      }
    }
    if (s.state !== 'active' || !g.ids.includes('marrow_legs')) continue;
    const m = GENE_FX.marrowLegs;
    g.calm += dt;
    const cap = s.maxHp * m.capFrac;
    if (g.calm < m.calmSec || s.hp >= cap) continue;
    g.regen += m.hpPerSec * dt;
    if (g.regen < 1) continue;
    g.regen -= 1;
    if (cellsOn(state)) healSoldier(state, s, 1); // 체력 칸 규칙: 모아서 1칸
    else s.hp = Math.min(cap, s.hp + 1);
  }
}

/** 표시용 이름 (모르는 ID 는 그대로) */
export function geneName(id: string): string {
  return findGene(id)?.name ?? id;
}
