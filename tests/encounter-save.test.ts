// 첫 조우 "조우함" 기록 (03 4.2): 캠페인 저장 왕복과 옛 저장 호환.
import { describe, expect, it } from 'vitest';
import { newCampaign, parseSave, serializeSave } from '../src/meta';

describe('첫 조우 기록 저장', () => {
  it('encountered 는 저장 왕복되고, 없는 옛 저장은 그대로 읽힌다', () => {
    const c = { ...newCampaign(3), encountered: ['chaser', '@infested'] };
    const saved = parseSave(serializeSave(c, '2026-12-19T00:00:00.000Z'));
    expect(saved.status === 'success' && saved.campaign.encountered).toEqual(['chaser', '@infested']);
    const plain = parseSave(serializeSave(newCampaign(3), '2026-12-19T00:00:00.000Z'));
    expect(plain.status === 'success' && plain.campaign.encountered).toBeUndefined();
  });
});
