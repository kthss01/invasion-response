// 분대 메타 테스트 보조
import { expect } from 'vitest';
import type { CampaignState, MetaResult } from '../src/meta';

/** 성공 결과를 단언하고 돌려준다 */
export function ok<T extends object>(r: MetaResult<T>): { ok: true; campaign: CampaignState } & T {
  if (!r.ok) expect.fail(`규칙 실패: ${r.error}`);
  return r;
}

/** 실패 코드를 단언한다 */
export function err<T extends object>(r: MetaResult<T>): string {
  if (r.ok) expect.fail('실패를 기대했지만 성공했습니다');
  return r.error;
}

/** 자원을 넉넉히 채운 복사본 */
export function rich(c: CampaignState, n = 9999): CampaignState {
  const out = structuredClone(c);
  out.materials = { sample: n, alloy: n, core: n };
  return out;
}
