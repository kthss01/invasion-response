// 받침에 맞는 조사 고르기, 그리고 화면의 글에 "을(를)" 같은 어림 표기가 남지 않았는가
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RANK_NAMES } from '../src/content/content';
import { BALANCE } from '../src/content/balance';
import { ABILITIES } from '../src/content/classes';
import { COMMAND } from '../src/content/commandOrders';
import { INCIDENTS } from '../src/content/incidents';
import { LINE_MASTERY, tierDamageText } from '../src/content/lineMastery';
import { findPsiAbility } from '../src/content/psi';
import { STRATEGY_REGIONS } from '../src/content/strategy';
import { SHIFT } from '../src/content/survivorShift';
import { fillWord, josa, withJosa } from '../src/core/josa';
import { RULE_HELP } from '../src/presentation/sandbox/scenarioView';

/** src 아래의 모든 .ts */
function sources(dir = 'src'): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
}

describe('조사', () => {
  it('받침이 있으면 이·을·은·과·으로, 없으면 가·를·는·와·로. ㄹ 받침 뒤에는 로', () => {
    expect(['이', '을', '은', '과', '으로'].map((j) => withJosa('권역', j as '이'))).toEqual(['권역이', '권역을', '권역은', '권역과', '권역으로']);
    expect(['이', '을', '은', '과', '으로'].map((j) => withJosa('남미 북부', j as '이'))).toEqual(['남미 북부가', '남미 북부를', '남미 북부는', '남미 북부와', '남미 북부로']);
    expect(withJosa('소총수 1레벨', '으로')).toBe('소총수 1레벨로');
  });

  it('숫자와 영문자는 읽는 소리로, 닫는 괄호와 따옴표는 건너뛰고 본다', () => {
    expect(josa('조끼 3', '을')).toBe('을');
    expect(josa('조끼 2', '을')).toBe('를');
    expect(josa('조끼 1', '으로')).toBe('로');
    expect(josa('「강철 심장」', '이')).toBe('이');
    expect(josa('산탄총 (개조)', '을')).toBe('를');
  });

  it('글 속의 자리: 뒤에 붙은 조사를 낱말에 맞춘다', () => {
    expect(fillWord('{region}이 술렁인다. {region}을 지킨다.', 'region', '남미 북부')).toBe('남미 북부가 술렁인다. 남미 북부를 지킨다.');
    expect(fillWord('{region} 상공', 'region', '남미 북부')).toBe('남미 북부 상공');
  });

  it('사건의 글: 모든 지역에서 조사가 맞는다', () => {
    const lines = INCIDENTS.flatMap((d) => d.options.flatMap((o) => o.outcomes.map((x) => x.text))).filter((t) => t?.includes('{region}'));
    expect(lines.length).toBeGreaterThan(0);
    for (const r of STRATEGY_REGIONS) {
      const right = josa(r.name, '이');
      const wrong = right === '이' ? '가' : '이';
      for (const l of lines) expect(fillWord(l!, 'region', r.name)).not.toMatch(new RegExp(`${r.name}${wrong}(?![가-힣])`));
    }
  });

  it('소스에 "을(를)" 같은 어림 표기가 없다', () => {
    for (const f of sources()) expect(readFileSync(f, 'utf8'), f).not.toMatch(/[을은]\([를는]\)|이\(가\)|과\(와\)|\(으\)로/);
  });
});

describe('능력 글의 말과 수치', () => {
  it('무기 단계를 따르는 피해는 실제 숫자로 적는다', () => {
    const mul = BALANCE.weaponTiers;
    expect(tierDamageText(20)).toBe(`20 (레이저 ${Math.round(20 * mul.laser.damageMul)}, 펄스 ${Math.round(20 * mul.pulse.damageMul)})`);
    expect(ABILITIES.find((a) => a.id === 'assault_counter')!.description).toContain(`피해 ${tierDamageText(20)}`);
    const all = [...ABILITIES.map((a) => a.description), ...Object.values(LINE_MASTERY).flatMap((ls) => ls.flatMap((l) => l.stages))];
    for (const t of all) expect(t).not.toContain('무기 단계');
  });

  it('정예는 어디서나 정예라고 부른다', () => {
    const all = [...ABILITIES.map((a) => `${a.name} ${a.description}`), ...Object.values(LINE_MASTERY).flatMap((ls) => ls.flatMap((l) => l.stages))];
    for (const t of all) expect(t).not.toMatch(/엘리트|고가치/);
  });

  it('정신 파열은 보스가 멈추지 않는다고 적는다', () => {
    expect(findPsiAbility('psi_rupture')!.description).toContain('보스는 멈추지 않는다');
  });

  it('회수 작전의 글에는 후송기라는 이름이 없다', () => {
    for (const f of sources()) expect(readFileSync(f, 'utf8'), f).not.toContain('후송기');
  });

  it('시험 규칙의 도움말은 병장의 대행과 전술 간격을 규칙대로 적는다', () => {
    expect(RULE_HELP.orders).toContain(`${RANK_NAMES[COMMAND.succession.minRank]}이 대행`);
    expect(RANK_NAMES[COMMAND.succession.minRank]).toBe('병장');
    expect(RULE_HELP.shift).toContain(`${SHIFT.level.tacticEvery}레벨마다`);
  });
});
