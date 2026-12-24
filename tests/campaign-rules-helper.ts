// 캠페인 규칙(content/campaignRules.ts)을 시험 안에서만 바꾼다. 켠 상태와 끈 상태의 화면이 다른 시험이 쓴다.
import { afterEach, beforeEach } from 'vitest';
import { CAMPAIGN_RULES, type CampaignRules } from '../src/content/campaignRules';

/** 이 describe 안의 시험 동안 규칙을 정한 값으로 두고, 끝나면 되돌린다 */
export function pinCampaignRules(rules: Partial<CampaignRules>): void {
  let before: CampaignRules;
  beforeEach(() => {
    before = { ...CAMPAIGN_RULES };
    Object.assign(CAMPAIGN_RULES, rules);
  });
  afterEach(() => {
    Object.assign(CAMPAIGN_RULES, before);
  });
}
