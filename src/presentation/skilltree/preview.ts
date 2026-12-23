// 스킬 트리 미리보기 (개발·E2E 전용, window.__slTree): 귀환 결과 화면에서 "능력 고르기 — 스킬 트리"로 들어가는 흐름.
// 실제 새 캠페인에 진급한 중화기병 한 명을 꾸며 넣고, 능력 선택은 메타 chooseAbility 로 반영한다. 저장하지 않는다.
import { chooseAbility, newCampaign, type CampaignState } from '../../meta';
import { DebriefScreen, type DebriefView } from '../base/debrief';
import { soldierPortrait } from '../sprites';
import { SkillTreeOverlay } from './view';

export interface SkillTreePreviewHandle {
  campaign: CampaignState;
  debrief: DebriefScreen;
  tree: SkillTreeOverlay;
  errors: string[];
}

export function openSkillTreeDebriefPreview(host: HTMLElement, seed = 2026): SkillTreePreviewHandle {
  const c = newCampaign(seed);
  const s = c.roster[0];
  Object.assign(s, { classId: 'heavy', rank: 2, xp: 240, abilities: ['heavy_rocket_launcher'] });
  s.loadout = { ...s.loadout, gun: 'hmg' };
  delete s.loadout.fireMode;
  const handle: SkillTreePreviewHandle = {
    campaign: c,
    debrief: new DebriefScreen(host, { portrait: soldierPortrait }),
    tree: null as unknown as SkillTreeOverlay,
    errors: [],
  };
  handle.tree = new SkillTreeOverlay(host, {
    choose: (id, ability) => {
      const r = chooseAbility(handle.campaign, id, ability);
      if (!r.ok) return void handle.errors.push(r.error);
      handle.campaign = r.campaign;
      const next = r.campaign.roster.find((x) => x.id === id);
      if (next) handle.tree.update(next);
    },
  });
  const view: DebriefView = {
    missionTitle: '추락지 회수 「검은 비늘」',
    missionKind: '추락지 회수',
    region: '동아시아',
    outcome: 'success',
    timeSec: 312,
    loot: { secured: [], recovered: [] },
    soldiers: [
      {
        id: s.id,
        name: s.name,
        classId: 'heavy',
        tier: s.loadout.weaponTier,
        rank: 1,
        outcome: 'ok',
        woundMissions: 0,
        kills: 31,
        shotsFired: 420,
        shotsHit: 233,
        accuracy: 233 / 420,
        downedCount: 0,
        damageTaken: 18,
        xpGained: 48,
        promotedTo: 2,
        newClass: null,
        grantedAbilities: [],
        abilityChoiceReady: true,
      },
    ],
    totals: { kills: 31, accuracy: 233 / 420, kia: 0, wounded: 0, promoted: 1 },
  };
  handle.debrief.show(
    view,
    () => undefined,
    (id) => {
      const soldier = handle.campaign.roster.find((x) => x.id === id);
      if (soldier) handle.tree.open(soldier);
    },
  );
  return handle;
}
