// 스킬 트리 표시 모델 (결정 54, 07 9.3): 대원(또는 병과 미리보기) → 일병~소령 칸 상태와 능력 상세.
// DOM 을 만들지 않는 순수 함수다. 능력 선택 규칙(가장 낮은 미선택 계급부터)은 메타 pendingAbilityRanks 를 따른다.
import { withJosa } from '../../core/josa';
import { cellRules, cellTrigger, classLines, withCellText } from '../../content/cellText';
import { BALANCE, type SoldierMods } from '../../content/balance';
import {
  ABILITIES,
  COMBAT_CLASSES,
  LINE_RANKS,
  FIXED_ABILITY_RANKS,
  MAX_RANK,
  abilityOptions,
  type AbilityCondition,
  type AbilityDef,
  type CombatClassId,
} from '../../content/classes';
import { CLASS_NAMES, RANK_NAMES } from '../../content/content';
import { findGun, gunStats } from '../../content/guns';
import { LINE_MASTERY, lineCounts } from '../../content/lineMastery';
import { pendingAbilityRanks } from '../../meta/promotion';
import { CLASS_DEFAULT_GUN, type GunId, type RankIndex, type SoldierRecord } from '../../squad/contract';
import { fxChanges } from './fxChanges';

/**
 * 칸 상태:
 * - chosen: 이 대원이 가진 능력 (고정 계급 포함)
 * - skipped: 같은 계급에서 고르지 않은 쪽
 * - available: 지금 고를 수 있는 능력 (가장 낮은 미선택 계급)
 * - queued: 계급은 올랐지만 앞 계급을 먼저 골라야 하는 능력
 * - locked: 아직 오르지 않은 계급 (병과 미리보기에서는 모든 칸)
 */
export type SkillCellState = 'chosen' | 'skipped' | 'available' | 'queued' | 'locked';

export interface SkillCell {
  ability: AbilityDef;
  state: SkillCellState;
}

export interface SkillRankColumn {
  rank: RankIndex;
  rankName: string;
  fixed: boolean;
  /** 고정 계급은 능력 전부, 선택 계급은 [갈래 0, 갈래 1] */
  cells: SkillCell[];
}

/** 갈래 전문화 눈금 (18 문서 1.2): 2~6계급에서 이 갈래를 몇 개 골랐는가 */
export interface LineGauge {
  count: number;
  stage: 0 | 1 | 2;
  /** 칭호 ("돌파 전문") */
  title: string;
  /** 1단계(4개)와 2단계(5개)의 효과 글 */
  stages: readonly [string, string];
}

export interface SkillTreeModel {
  soldierId: string | null;
  title: string;
  classId: CombatClassId;
  className: string;
  /** 병과 미리보기 (병과 선택 전 신병): 고를 수 없다 */
  preview: boolean;
  lines: readonly [string, string];
  lineNotes: readonly [string, string];
  /** 갈래마다의 전문화 눈금. 미리보기는 0개다 */
  gauges: readonly [LineGauge, LineGauge];
  columns: SkillRankColumn[];
  /** 지금 고를 계급 (없으면 null) */
  pendingRank: RankIndex | null;
  /** 지금 고를 수 있는 능력 ID */
  available: string[];
  gun: GunId;
}

/** 스킬 트리에 넣을 대원 정보 (SoldierRecord 의 일부). 병과 미리보기면 previewClass 를 준다 */
export type SkillTreeSubject = Pick<SoldierRecord, 'id' | 'name' | 'classId' | 'rank' | 'abilities' | 'aim' | 'maxHp' | 'defense' | 'loadout'>;

/** 한 갈래에서 고를 수 있는 능력 수 (2~6계급) */
const LINE_PICKS = LINE_RANKS.length;
const masteryStage = (count: number): 0 | 1 | 2 => (count >= LINE_PICKS ? 2 : count === LINE_PICKS - 1 ? 1 : 0);

/**
 * 이 능력을 고르면 그 갈래의 전문화가 어떻게 되는가. 단계가 오르면 gain 이고 얻는 효과를 적는다.
 * 남은 계급을 다 몰아도 4개가 안 되면 닿지 않는다고 말한다 (헛된 기대를 주지 않는다).
 */
function masteryAfter(classId: CombatClassId, owned: readonly string[], a: AbilityDef): AbilityDetail['mastery'] {
  if (a.line === undefined || !LINE_RANKS.includes(a.rank)) return undefined;
  const counts = lineCounts(classId, [...owned, a.id]);
  const n = counts[a.line];
  const def = LINE_MASTERY[classId][a.line];
  const stage = masteryStage(n);
  if (stage > 0) return { text: `이 갈래 ${n}개째 — ${def.title} ${stage}단계`, gain: true, stage };
  const left = LINE_PICKS - counts[0] - counts[1];
  const need = LINE_PICKS - 1 - n;
  return { text: need <= left ? `이 갈래 ${n}개째 — ${need}개 더 고르면 ${def.title}` : `이 갈래 ${n}개째 — 섞어 골라 전문화는 없다`, gain: false, stage: 0 };
}

function isCombatClass(id: string): id is CombatClassId {
  return (COMBAT_CLASSES as readonly string[]).includes(id);
}

/** 대원 → 스킬 트리. 신병이면 previewClass 의 트리를 미리보기로 보인다 (없으면 null) */
export function skillTreeModel(s: SkillTreeSubject, previewClass?: CombatClassId): SkillTreeModel | null {
  const preview = previewClass !== undefined || !isCombatClass(s.classId);
  const classId = previewClass ?? (isCombatClass(s.classId) ? s.classId : null);
  if (!classId) return null;
  const pendingRanks = preview ? [] : pendingAbilityRanks(s as SoldierRecord);
  const pendingRank = pendingRanks[0] ?? null;
  const owned = new Set(preview ? [] : s.abilities);
  const columns: SkillRankColumn[] = [];
  for (let r = 1; r <= MAX_RANK; r++) {
    const rank = r as RankIndex;
    const options = abilityOptions(classId, rank).map((a) => withCellText(a));
    const fixed = FIXED_ABILITY_RANKS.includes(rank);
    const anyChosen = options.some((a) => owned.has(a.id));
    const cells = options.map((ability): SkillCell => {
      let state: SkillCellState;
      if (preview || rank > s.rank) state = 'locked';
      else if (owned.has(ability.id)) state = 'chosen';
      else if (anyChosen) state = 'skipped';
      else if (rank === pendingRank) state = 'available';
      else if (pendingRanks.includes(rank)) state = 'queued';
      else state = 'locked';
      return { ability, state };
    });
    columns.push({ rank, rankName: RANK_NAMES[rank], fixed, cells });
  }
  const gun = preview && previewClass ? CLASS_DEFAULT_GUN[previewClass] : (s.loadout.gun ?? CLASS_DEFAULT_GUN[classId]);
  const counts = lineCounts(classId, [...owned]);
  const gaugeOf = (line: 0 | 1): LineGauge => {
    const def = LINE_MASTERY[classId][line];
    return { count: counts[line], stage: masteryStage(counts[line]), title: def.title, stages: def.stages };
  };
  return {
    gauges: [gaugeOf(0), gaugeOf(1)],
    soldierId: preview ? null : s.id,
    title: preview ? `${CLASS_NAMES[classId]} 스킬 트리 미리보기` : `${s.name} — ${CLASS_NAMES[classId]} 스킬 트리`,
    classId,
    className: CLASS_NAMES[classId],
    preview,
    lines: classLines(classId).names,
    lineNotes: classLines(classId).notes,
    columns,
    pendingRank,
    available: columns.flatMap((c) => c.cells.filter((x) => x.state === 'available').map((x) => x.ability.id)),
    gun,
  };
}

const CONDITION_TEXT: Record<AbilityCondition, string> = {
  always: '항상',
  enemiesNear: '반경 150 안에 적 3 이상',
  cluster: '밀집 지점(반경 85에 적 5 이상)',
  targetInRange: '사거리 안에 표적',
  eliteInRange: '정예·지휘 개체·보스가 사거리 안',
  enemyClose: '적이 반경 120 안',
  woundedAllyNear: '반경 220 안에 다친 대원',
  squadHpLow: '분대 HP가 낮을 때',
  rangedThreat: '분대 HP 50% 이하 또는 원거리 적 3 이상',
  stabilizedAllyNear: '안정화된 쓰러진 대원이 가까이',
  lethalHit: '쓰러질 피해를 받을 때',
  onKill: '처치할 때',
  onHeal: '회복할 때',
  massEnemies: `사거리 안 적 ${BALANCE.abilityFx.massEnemiesCount} 이상 또는 보스, 분대 체력이 절반 이하면 적 ${BALANCE.abilityFx.barrage.lowCount} 이상`,
  allyHit: '동료가 맞을 때',
  allyReloading: '동료가 장전하는 동안',
  onHit: '피격될 때',
  enemyNearAlly: '적이 대원 곁 120 안으로 붙을 때',
  sustainedFire: '쉬지 않고 쏠 때',
};

/** 체력 칸 규칙의 조건 글: HP 수치를 말하지 않는다 */
const CELL_CONDITION_TEXT: Partial<Record<AbilityCondition, string>> = {
  squadHpLow: '분대 체력이 낮을 때',
  rangedThreat: '분대 체력이 절반 이하 또는 원거리 적 3 이상',
  lethalHit: '쓰러질 공격을 받을 때',
  onHeal: '치료하거나 보호막을 걸 때',
};

function conditionText(c: AbilityCondition): string {
  return (cellRules() ? CELL_CONDITION_TEXT[c] : undefined) ?? CONDITION_TEXT[c];
}

/** 발동 방식 한 줄 ("쿨다운 12초 · 반경 150 안에 적 3 이상") */
export function triggerText(a: AbilityDef): string {
  const t = cellRules() ? cellTrigger(a) : a.trigger;
  if (t.kind === 'passive') return t.condition && t.condition !== 'always' ? `자동 · ${conditionText(t.condition)}` : '항상 켜짐';
  const dur = t.durationSec ? ` · ${t.durationSec}초 지속` : '';
  if (t.kind === 'cooldown') return `${t.cooldownSec}초마다 · ${conditionText(t.condition)}${dur}`;
  return `작전당 ${t.uses}회 · ${conditionText(t.condition)}${dur}`;
}

export interface GunFitView {
  /** good: 지금 총과 잘 맞음, none: 지금 총에서는 효과 없음, any: 총과 무관 */
  fit: 'good' | 'none' | 'any';
  text: string;
}

export function gunFitView(a: AbilityDef, gun: GunId): GunFitView {
  const def = findGun(gun);
  const gunName = def?.name ?? gun;
  if (!a.gunFit) return { fit: 'any', text: `총과 무관 (지금 총: ${gunName})` };
  if (def && a.gunFit.families.includes(def.family)) return { fit: 'good', text: `${withJosa(gunName, '과')} 잘 맞음 — ${a.gunFit.note}` };
  return { fit: 'none', text: `지금 총(${gunName})에서는 효과 없음 — ${a.gunFit.note}` };
}

export interface StatChange {
  label: string;
  from: string;
  to: string;
}

const pct = (v: number): string => `${Math.round(v * 100)}%`;
const num = (v: number): string => String(Math.round(v * 100) / 100);

/** 고르면 바뀌는 수치 (대원의 현재 값 → 고른 뒤 값): 수치 보정, 이어서 행동의 수치(fxChanges.ts) */
export function statChanges(a: AbilityDef, s: SkillTreeSubject, gun: GunId): StatChange[] {
  const mods: Partial<SoldierMods> = BALANCE.abilities[a.id] ?? {};
  const out: StatChange[] = [];
  const g = gunStats(gun, s.loadout.weaponTier);
  const cells = cellRules(); // 체력 칸 규칙: 회복량은 뜻이 없고, 주기와 무적의 기준이 다르다
  const healSec = cells ? BALANCE.hpCells.medic.interval : BALANCE.classKits.heal.interval;
  if (cells && a.id === 'support_field_care') out.push({ label: '한 번에 치료하는 대원', from: '1명', to: `${BALANCE.hpCells.medic.fieldCarePatients}명` });
  if (mods.maxHp) out.push({ label: '최대 HP', from: String(s.maxHp), to: String(s.maxHp + mods.maxHp) });
  if (mods.aim) out.push({ label: '조준', from: String(s.aim), to: String(Math.min(100, s.aim + mods.aim)) });
  if (mods.damageReduction) out.push({ label: '받는 피해 감소', from: pct(s.defense / 100), to: pct(s.defense / 100 + mods.damageReduction) });
  if (mods.magazineMul) out.push({ label: '탄창', from: `${g.magazine}발`, to: `${Math.round(g.magazine * mods.magazineMul)}발` });
  if (mods.reloadMul) out.push({ label: '장전 시간', from: `${num(g.reloadTime)}초`, to: `${num(g.reloadTime * mods.reloadMul)}초` });
  if (mods.rangeMul) out.push({ label: '사거리', from: String(Math.round(g.range)), to: String(Math.round(g.range * mods.rangeMul)) });
  if (mods.pierce) out.push({ label: '관통', from: String(g.pierce), to: String(g.pierce + mods.pierce) });
  if (mods.pellets && g.pellets > 1) out.push({ label: '산탄 알 수', from: String(g.pellets), to: String(g.pellets + mods.pellets) });
  if (mods.shots) out.push({ label: '한 번에 쏘는 발', from: '1', to: String(1 + mods.shots) });
  if (mods.damageMul) out.push({ label: '한 발 피해', from: '×1', to: `×${mods.damageMul}` });
  if (mods.coneMul && mods.coneMul !== 1 && g.pellets > 1) out.push({ label: '산탄 원뿔', from: '×1', to: `×${mods.coneMul}` });
  if (mods.spreadMul) out.push({ label: '퍼짐', from: '×1', to: `×${mods.spreadMul}` });
  if (mods.healMul && !cells) out.push({ label: '회복량', from: '×1', to: `×${mods.healMul}` });
  if (mods.healIntervalMul) out.push({ label: '회복 주기', from: `${healSec}초`, to: `${num(healSec * mods.healIntervalMul)}초` });
  if (mods.rocketRadiusMul) out.push({ label: '로켓 폭발 반경', from: String(BALANCE.classKits.rocket.radius), to: String(Math.round(BALANCE.classKits.rocket.radius * mods.rocketRadiusMul)) });
  if (mods.rockets) out.push({ label: '한 번에 쏘는 로켓', from: '1', to: String(1 + mods.rockets) });
  if (mods.closeDamageMul) out.push({ label: '근거리 피해', from: '×1', to: `×${mods.closeDamageMul}` });
  if (mods.eliteDamageMul) out.push({ label: '정예·보스 피해', from: '×1', to: `×${mods.eliteDamageMul}` });
  if (mods.invulnMul) out.push({ label: '피격 무적 시간', from: '×1', to: `×${cells ? Math.min(BALANCE.hpCells.mulMax, mods.invulnMul) : mods.invulnMul}` });
  out.push(...fxChanges(a.id, { gun, tier: s.loadout.weaponTier, cells }));
  return out;
}

export interface AbilityDetail {
  ability: AbilityDef;
  rankName: string;
  /** 갈래 이름 (고정 계급은 '고정') */
  lineName: string;
  trigger: string;
  gunFit: GunFitView;
  changes: StatChange[];
  state: SkillCellState;
  /** 이 능력을 고르면 갈래 전문화가 어떻게 되는가 (지금 고를 수 있는 갈래 능력만). gain 이면 이번에 단계가 오른다 */
  mastery?: { text: string; gain: boolean; stage: 0 | 1 | 2 };
}

export function abilityDetail(model: SkillTreeModel, s: SkillTreeSubject, abilityId: string): AbilityDetail | null {
  for (const col of model.columns) {
    const cell = col.cells.find((c) => c.ability.id === abilityId);
    if (!cell) continue;
    const a = cell.ability;
    return {
      ability: a,
      rankName: col.rankName,
      lineName: a.line === undefined ? '병과 기본 (고정)' : `${model.lines[a.line]} 갈래`,
      trigger: triggerText(a),
      gunFit: gunFitView(a, model.gun),
      changes: statChanges(a, s, model.gun),
      state: cell.state,
      mastery: cell.state === 'available' ? masteryAfter(model.classId, s.abilities, a) : undefined,
    };
  }
  return null;
}

export interface RankDetails {
  rank: RankIndex;
  rankName: string;
  /** 고르지 않고 받는 계급 (일병) */
  fixed: boolean;
  /** 갈래 순서의 능력 상세. 하나뿐인 계급은 한 개 */
  details: AbilityDetail[];
}

/** 이 능력이 든 계급의 능력 상세 전부: 진급 화면이 좌우로 세워 견준다 */
export function rankDetails(model: SkillTreeModel, s: SkillTreeSubject, abilityId: string): RankDetails | null {
  const col = model.columns.find((c) => c.cells.some((x) => x.ability.id === abilityId));
  if (!col) return null;
  const details = col.cells.map((c) => abilityDetail(model, s, c.ability.id)).filter((d): d is AbilityDetail => d !== null);
  return { rank: col.rank, rankName: col.rankName, fixed: col.fixed, details };
}

/** 처음 열 때 상세에 보일 능력: 지금 고를 수 있는 첫 능력, 없으면 가장 최근에 얻은 능력, 그것도 없으면 일병 능력 */
export function defaultSelection(model: SkillTreeModel): string {
  if (model.available.length > 0) return model.available[0];
  for (let i = model.columns.length - 1; i >= 0; i--) {
    const c = model.columns[i].cells.find((x) => x.state === 'chosen');
    if (c) return c.ability.id;
  }
  return model.columns[0].cells[0].ability.id;
}

/** 모든 전투 병과 능력이 트리 칸에 한 번씩 들어가는지 (검증용) */
export function treeAbilityIds(classId: CombatClassId): string[] {
  return ABILITIES.filter((a) => a.classId === classId).map((a) => a.id);
}
