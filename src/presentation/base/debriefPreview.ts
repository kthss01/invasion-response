// 개발·E2E 전용: 귀환 결과를 꾸민 상황으로 바로 띄운다 (검증 훅 __sl.debriefPreview 에서만 불러온다).
// 저장하지 않고 캠페인 규칙도 돌리지 않는다. 화면이 여러 결과에서 어떻게 보이는지 확인하는 데만 쓴다.
import { newCampaign } from '../../meta';
import { createRecruit } from '../../meta/campaign';
import { RANK_XP } from '../../content/classes';
import { squadLevel } from '../../content/squadLevels';
import type { SquadSpecialtyId } from '../../content/squadSpecialties';
import type { SquadEmblemId } from '../../content/squads';
import type { ClassId, MissionReport, RankIndex, SoldierRecord, SoldierRunOutcome } from '../../squad/contract';
import { soldierPortrait } from '../sprites';
import { DebriefScreen, buildDebrief, type DebriefView } from './debrief';

export const DEBRIEF_PREVIEWS = ['all-back', 'hurt', 'wiped', 'timeout', 'rookies', 'full', 'officer', 'mixed', 'enhanced', 'bare', 'debris', 'crash', 'aborted'] as const;
export type DebriefPreviewId = (typeof DEBRIEF_PREVIEWS)[number];

/** [병과, 계급, 결과, 처치, 사격, 명중, 쓰러짐, 잃은 칸, 진급 계급(없으면 그대로)] */
type Line = readonly [ClassId, RankIndex, SoldierRunOutcome, number, number, number, number, number, RankIndex?];

const GUN: Record<ClassId, SoldierRecord['loadout']['gun']> = { rookie: 'assaultRifle', assault: 'pumpShotgun', infantry: 'assaultRifle', rocketeer: 'carbine', heavy: 'hmg', sniper: 'sniperRifle', support: 'carbine', engineer: 'carbine' };
const FIRST: Record<ClassId, string[]> = { rookie: [], assault: ['assault_close_quarters'], infantry: ['infantry_focus_fire'], rocketeer: ['heavy_rocket_launcher'], heavy: ['heavy_pinning_fire'], sniper: ['sniper_marksman'], support: ['support_medic_kit'], engineer: ['engineer_turret'] };
const NICKS = ['돌풍', '포대', '매눈', '등불', '쐐기', '서리'];

interface Setup {
  title: string;
  outcome: MissionReport['outcome'];
  failure?: MissionReport['failure'];
  timeSec: number;
  squadLevel?: number;
  lines: readonly Line[];
  /** 분대: [이름, 표식, 특기, 작전 전 점수, 얻은 점수, 섞였는가]. 없으면 예비 인원만 나간 것 */
  squad?: readonly [string, SquadEmblemId, SquadSpecialtyId, number, number, boolean];
  loot?: boolean;
  /** 회수 작전에서 모은 조각: [모은 수, 필요한 수, 전체] */
  pieces?: readonly [number, number, number];
  /** 조각이 온 곳. 'crash' = 추락지(선체 판), 없으면 잔해 지대(파편) */
  site?: 'crash';
  /** 명단을 더 꾸민다 (작전 전, 작전 후) */
  dress?: (before: SoldierRecord[], after: SoldierRecord[]) => void;
}

const SETUPS: Record<DebriefPreviewId, Setup> = {
  // 성공, 전원 귀환
  'all-back': {
    title: '추락지 회수 「검은 비늘」', outcome: 'success', timeSec: 371, squadLevel: 17, loot: true,
    lines: [['assault', 3, 'ok', 212, 1480, 690, 0, 1], ['heavy', 2, 'ok', 301, 2210, 1502, 0, 0], ['sniper', 3, 'ok', 96, 140, 131, 0, 0], ['support', 2, 'ok', 88, 760, 520, 0, 2]],
    squad: ['번개 분대', 'spark', 'storm', 84, 27, false],
  },
  // 성공, 부상 둘과 전사 하나
  hurt: {
    title: '시가지 방어 「붉은 항구」', outcome: 'success', timeSec: 512, squadLevel: 21, loot: true,
    lines: [['assault', 4, 'wounded', 402, 2600, 1310, 2, 3], ['heavy', 3, 'ok', 655, 4100, 2870, 0, 1], ['sniper', 5, 'ok', 180, 260, 247, 0, 0], ['support', 3, 'wounded', 120, 900, 610, 0, 3], ['assault', 2, 'kia', 233, 1800, 800, 3, 4]],
    squad: ['번개 분대', 'spark', 'storm', 141, 31, false],
  },
  // 전멸
  wiped: {
    title: '푸른 등대 작전', outcome: 'failed', failure: 'wiped', timeSec: 317, squadLevel: 14,
    lines: [['sniper', 6, 'kia', 1102, 320, 304, 1, 4], ['assault', 5, 'kia', 3004, 6228, 3098, 1, 5], ['heavy', 4, 'kia', 1937, 3877, 2942, 1, 4], ['assault', 2, 'kia', 2101, 4011, 2171, 1, 4], ['support', 3, 'kia', 763, 1806, 1421, 1, 4]],
    squad: ['번개 분대', 'spark', 'battery', 300, 7, false],
  },
  // 시간 초과
  timeout: {
    title: '송신탑 확보 「긴 밤」', outcome: 'failed', failure: 'timeout', timeSec: 900, squadLevel: 24,
    lines: [['assault', 3, 'ok', 512, 3300, 1500, 0, 2], ['heavy', 3, 'wounded', 840, 5200, 3600, 1, 3], ['sniper', 2, 'ok', 150, 230, 200, 0, 0], ['support', 2, 'ok', 99, 800, 560, 0, 1]],
    squad: ['2분대', 'ridge', 'frost', 60, 12, false],
  },
  // 신병만 나간 첫 작전
  rookies: {
    title: '첫 접촉 「잿빛 새벽」', outcome: 'success', timeSec: 244, squadLevel: 9, loot: true,
    lines: [['rookie', 0, 'ok', 41, 520, 210, 0, 1], ['rookie', 0, 'ok', 38, 480, 230, 0, 0], ['rookie', 0, 'wounded', 22, 300, 120, 1, 3], ['rookie', 0, 'ok', 12, 150, 70, 0, 0]],
    squad: ['1분대', 'ring', 'drill', 0, 19, false],
    dress: (_, after) => {
      // 둘이 일병 경험치를 채워 병과 선택을 기다린다
      after[0].xp = RANK_XP[1] + 10;
      after[1].xp = RANK_XP[1];
    },
  },
  // 여섯 명, 진급 셋, 누적 레벨이 올라 고유 스킬이 자란다
  full: {
    title: '둥지 정찰 「깊은 틈」', outcome: 'success', timeSec: 688, squadLevel: 26, loot: true,
    lines: [['assault', 4, 'ok', 880, 5200, 2600, 0, 2, 5], ['heavy', 4, 'ok', 1420, 9100, 6300, 0, 1], ['sniper', 5, 'ok', 310, 420, 399, 0, 0, 6], ['support', 2, 'wounded', 190, 1500, 990, 1, 3, 3], ['assault', 2, 'ok', 610, 4100, 1900, 0, 0], ['heavy', 1, 'ok', 402, 3900, 2100, 0, 1]],
    squad: ['번개 분대', 'spark', 'battery', 112, 36, false],
    dress: (before, after) => {
      after[0].abilities = [...after[0].abilities, 'assault_spearhead'];
      before[4].fatigue = 70;
      after[4].fatigue = 85;
      after[1].fatigue = 55;
    },
  },
  // 병장이 소위가 되어 처음으로 지휘 명령을 내린다
  officer: {
    title: '교두보 확보 「첫 깃발」', outcome: 'success', timeSec: 430, squadLevel: 20, loot: true,
    lines: [['assault', 3, 'ok', 700, 4300, 2200, 0, 2, 4], ['heavy', 3, 'ok', 910, 6100, 4000, 0, 1], ['sniper', 2, 'ok', 160, 220, 190, 0, 0], ['support', 2, 'ok', 105, 900, 600, 0, 0], ['assault', 1, 'wounded', 210, 1900, 800, 1, 3]],
    squad: ['번개 분대', 'spark', 'storm', 200, 30, false],
  },
  // 다른 분대 대원이 섞여 혜택이 꺼지고 점수가 절반이다
  mixed: {
    title: '호송대 구출 「마른 강」', outcome: 'success', timeSec: 402, squadLevel: 18, loot: true,
    lines: [['assault', 4, 'ok', 300, 2100, 1100, 0, 1], ['heavy', 2, 'ok', 410, 3000, 1900, 0, 2], ['sniper', 3, 'ok', 120, 180, 160, 0, 0], ['support', 1, 'wounded', 60, 500, 300, 1, 3], ['rookie', 0, 'ok', 31, 400, 150, 0, 1]],
    squad: ['2분대', 'ridge', 'sapper', 64, 14, true],
  },
  // 기갑병(슈트를 잃음)과 감응병(단계 상승), 누적 레벨이 올라 전술 혜택이 열린다
  enhanced: {
    title: '연구소 탈환 「흰 방」', outcome: 'success', timeSec: 455, squadLevel: 22, loot: true,
    lines: [['heavy', 5, 'wounded', 720, 4800, 3100, 1, 5], ['sniper', 4, 'ok', 240, 300, 270, 0, 0], ['assault', 6, 'ok', 512, 3600, 1800, 0, 2], ['support', 3, 'ok', 130, 980, 700, 0, 0], ['heavy', 3, 'ok', 660, 5000, 3300, 0, 3]],
    squad: ['고리 분대', 'ring', 'frost', 170, 32, false],
    dress: (before, after) => {
      for (const list of [before, after]) {
        list[0].enhance = { mech: { suit: 2, picks: ['mech_charge_punch', 'mech_flamer'], weaponTier: 'laser' } };
        list[4].enhance = { mech: { suit: 1, picks: ['mech_charge_punch'], weaponTier: 'conventional' } };
        list[1].enhance = { psi: { gifted: true, tests: 1, level: 1, xp: 20, picks: [] } };
        list[2].enhance = { psi: { gifted: true, tests: 1, level: 2, xp: 60, picks: ['psi_dread'] } };
      }
      after[1].enhance = { psi: { gifted: true, tests: 1, level: 2, xp: 41, picks: [] } };
    },
  },
  // 분대도 분대 레벨도 없는 결과 (예비 인원만, 뱀서 전환이 꺼진 작전)
  bare: {
    title: '기지 방어 「닫힌 문」', outcome: 'success', timeSec: 198,
    lines: [['assault', 1, 'ok', 54, 600, 300, 0, 0], ['heavy', 1, 'ok', 77, 900, 500, 0, 0], ['support', 1, 'ok', 20, 300, 180, 0, 0]],
  },
  // 잔해 지대: 조각 아홉 가운데 일곱을 모아 왔다 (다섯이면 되고, 더 모은 둘만큼 합금이 는다)
  debris: {
    title: '잔해 지대 — 소형 정찰선', outcome: 'success', timeSec: 163, squadLevel: 12, loot: true, pieces: [7, 5, 9],
    lines: [['assault', 3, 'ok', 140, 1100, 560, 0, 1], ['heavy', 2, 'ok', 221, 1900, 1240, 0, 0], ['sniper', 2, 'ok', 61, 90, 82, 0, 0], ['support', 2, 'wounded', 48, 420, 280, 1, 3]],
    squad: ['번개 분대', 'spark', 'sapper', 50, 22, false],
  },
  // 추락지: 선체 판 아홉 장을 다 떼어 왔다 (더미가 가장 높을 때 도장에 닿지 않는지 본다)
  crash: {
    title: '추락지 회수 — 대형 정찰선', outcome: 'success', timeSec: 371, squadLevel: 17, loot: true, pieces: [9, 9, 9], site: 'crash',
    lines: [['assault', 3, 'ok', 212, 1480, 690, 0, 1], ['heavy', 2, 'ok', 301, 2210, 1502, 0, 0], ['sniper', 3, 'ok', 96, 140, 131, 0, 0], ['support', 2, 'ok', 88, 760, 520, 0, 2]],
    squad: ['번개 분대', 'spark', 'breach', 84, 27, false],
  },
  // 스스로 철수
  aborted: {
    title: '보급로 차단 「낮은 다리」', outcome: 'aborted', timeSec: 141, squadLevel: 6, loot: true,
    lines: [['assault', 2, 'ok', 60, 700, 300, 0, 2], ['heavy', 2, 'wounded', 91, 1200, 700, 1, 3], ['sniper', 1, 'ok', 24, 40, 33, 0, 0], ['support', 1, 'ok', 15, 200, 120, 0, 1]],
    squad: ['번개 분대', 'spark', 'breach', 20, 6, false],
  },
};

/** 꾸민 상황 → 귀환 결과 보기 */
export function debriefPreviewView(id: DebriefPreviewId, seed = 2026): DebriefView {
  const setup = SETUPS[id];
  const c = newCampaign(seed);
  while (c.roster.length < setup.lines.length) c.roster.push(createRecruit(c));
  const before: SoldierRecord[] = setup.lines.map(([classId, rank], i) => {
    const s = structuredClone(c.roster[i]);
    Object.assign(s, { classId, rank, xp: RANK_XP[rank] + 20, abilities: FIRST[classId].slice(), status: 'ready', woundMissions: 0, fatigue: 0 });
    if (rank >= 3) s.nickname = NICKS[i];
    else delete s.nickname;
    s.loadout = { ...s.loadout, gun: GUN[classId] };
    return s;
  });
  const after = before.map((s, i) => {
    const [, , outcome, , , , , , promoted] = setup.lines[i];
    const next = structuredClone(s);
    next.xp += 90 + i * 15;
    next.fatigue = 30;
    if (promoted !== undefined) Object.assign(next, { rank: promoted, xp: RANK_XP[promoted] + 5 });
    if (outcome === 'wounded') Object.assign(next, { status: 'wounded', woundMissions: 2 });
    return next;
  });
  setup.dress?.(before, after);
  const report: MissionReport = {
    missionId: 'preview',
    outcome: setup.outcome,
    timeSec: setup.timeSec,
    materialsGained: {},
    ...(setup.squadLevel !== undefined ? { squadLevel: setup.squadLevel } : {}),
    ...(setup.failure ? { failure: setup.failure } : {}),
    soldiers: setup.lines.map(([, , outcome, kills, shotsFired, shotsHit, downedCount, damageTaken], i) => ({
      id: before[i].id, outcome, kills, shotsFired, shotsHit, downedCount, damageTaken, woundMissions: outcome === 'wounded' ? 2 : 0,
      ...(id === 'enhanced' && i === 0 ? { suitLost: true } : {}),
    })),
  };
  const view = buildDebrief(
    report,
    setup.pieces
      ? { title: setup.title, kind: 'recover', region: setup.site === 'crash' ? '추락 지점' : '잔해 낙하 지대', origin: setup.site ?? 'debris' }
      : { title: setup.title, kind: c.missions[0].kind, region: c.missions[0].region },
    before,
    after.filter((_, i) => setup.lines[i][2] !== 'kia'),
    setup.loot
      ? { secured: { sample: 58, alloy: 9, fragment: 4, core: 1, 'specimen:chaser': 1 }, recovered: { sample: 26, alloy: 3, fragment: 2, rare: 1 }, ...(setup.pieces ? { reward: { alloy: 30 } } : {}) }
      : { secured: {} },
  );
  if (setup.pieces) view.pieces = { found: setup.pieces[0], need: setup.pieces[1], total: setup.pieces[2], scattered: setup.site !== 'crash' };
  if (setup.squad) {
    const [name, emblem, specialty, pointsBefore, gained, mixed] = setup.squad;
    const pointsAfter = pointsBefore + gained;
    view.squad = {
      name, emblem, specialty, mixed, benefit: !mixed, sorties: Math.round(pointsBefore / 26) + 1, successes: Math.round(pointsBefore / 30) + (setup.outcome === 'success' ? 1 : 0), kills: pointsBefore * 37 + view.totals.kills,
      points: pointsAfter,
      growth: { squadId: 'q1', gained, pointsBefore, pointsAfter, levelBefore: squadLevel(pointsBefore), levelAfter: squadLevel(pointsAfter) },
    };
  }
  return view;
}

export interface DebriefPreviewHandle {
  screen: DebriefScreen;
  view: DebriefView;
  /** 누른 것: 'done' 또는 스킬 트리로 간 대원 ID */
  picks: string[];
}

export function openDebriefPreview(host: HTMLElement, id: DebriefPreviewId = 'full', seed = 2026): DebriefPreviewHandle {
  const handle: DebriefPreviewHandle = { screen: new DebriefScreen(host, { portrait: soldierPortrait }), view: debriefPreviewView(id, seed), picks: [] };
  handle.screen.show(handle.view, () => handle.picks.push('done'), (soldierId) => handle.picks.push(soldierId));
  return handle;
}
