// 테스트 모드 강화 줄 등록 틀 (src/sandbox/augments.ts): 기본값이면 설정이 그대로, 깨진 값 정리, 같은 묶음은 하나만
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SANDBOX_AUGMENTS, normalizeAugmentPick, normalizeAugments, type SandboxAugmentDef } from '../src/sandbox/augments';
import { defaultConfig, defaultSoldier, normalizeConfig, normalizeSoldier, withClass } from '../src/sandbox/config';
import { toDeployedSoldier } from '../src/sandbox/launch';

// 시험용 가짜 강화 둘 (실제 감응·기갑 정의는 각 세션이 더한다)
const psi: SandboxAugmentDef = {
  key: 't-psi',
  label: '감응(시험)',
  tierNames: ['1단계', '2단계', '3단계'],
  options: (t) => (t === 1 ? [{ id: 'p1', name: '고정' }] : t === 2 ? [{ id: 'p2a', name: 'A' }, { id: 'p2b', name: 'B' }] : [{ id: 'p3a', name: 'C' }, { id: 'p3b', name: 'D' }]),
  group: 'body',
};
const mech: SandboxAugmentDef = {
  key: 't-mech',
  label: '기갑(시험)',
  tierNames: ['1단계', '2단계'],
  options: (t) => (t === 2 ? [{ id: 'm2a', name: 'E' }, { id: 'm2b', name: 'F' }] : []),
  allowed: (cls) => cls !== 'rookie',
  group: 'body',
};

describe('테스트 모드 강화 줄 등록 틀', () => {
  beforeEach(() => SANDBOX_AUGMENTS.push(psi, mech));
  afterEach(() => SANDBOX_AUGMENTS.splice(0, SANDBOX_AUGMENTS.length, ...SANDBOX_AUGMENTS.filter((d) => d !== psi && d !== mech)));

  it('기본값이면 설정에 augments 키가 생기지 않는다 (예전 저장·결과 그대로)', () => {
    const s = normalizeSoldier(defaultSoldier('assault', 3));
    expect('augments' in s).toBe(false);
    expect(JSON.stringify(normalizeConfig(defaultConfig()))).toBe(JSON.stringify(normalizeConfig(JSON.parse(JSON.stringify(defaultConfig())))));
    expect(normalizeSoldier({ ...s, augments: { 't-psi': { tier: 0, picks: [] } } })).toEqual(s);
  });

  it('단계는 범위 안으로, 2택 단계마다 하나 (없거나 엉뚱하면 첫 선택지), 고정 단계는 picks 에 넣지 않는다', () => {
    expect(normalizeAugmentPick(psi, { tier: 9, picks: ['p2b', 'zzz'] })).toEqual({ tier: 3, picks: ['p2b', 'p3a'] });
    expect(normalizeAugmentPick(psi, { tier: 1, picks: ['p2b'] })).toEqual({ tier: 1, picks: [] });
    expect(normalizeAugmentPick(psi, 'broken')).toEqual({ tier: 0, picks: [] });
  });

  it('등록되지 않은 키·못 쓰는 병과는 지운다', () => {
    expect(normalizeAugments({ nope: { tier: 2 } }, 'assault', 3)).toBeUndefined();
    expect(normalizeAugments({ 't-mech': { tier: 1 } }, 'rookie', 0)).toBeUndefined();
    expect(normalizeAugments({ 't-mech': { tier: 2, picks: ['m2b'] } }, 'heavy', 3)).toEqual({ 't-mech': { tier: 2, picks: ['m2b'] } });
  });

  it('같은 묶음은 한 대원에 하나: 방금 켠 것이 남는다', () => {
    const both = { 't-psi': { tier: 2, picks: ['p2a'] }, 't-mech': { tier: 1, picks: [] } };
    expect(Object.keys(normalizeAugments(both, 'heavy', 3, 't-psi') ?? {})).toEqual(['t-psi']);
    expect(Object.keys(normalizeAugments(both, 'heavy', 3, 't-mech') ?? {})).toEqual(['t-mech']);
    expect(Object.keys(normalizeAugments(both, 'heavy', 3) ?? {})).toEqual(['t-mech']); // 저장에서 읽을 때는 등록 순서의 마지막
  });

  it('병과를 바꾸면 그 병과가 못 쓰는 강화는 지워지고, 저장 왕복에도 남는다', () => {
    const s = normalizeSoldier({ ...defaultSoldier('heavy', 3), augments: { 't-mech': { tier: 2, picks: ['m2a'] } } });
    expect(s.augments).toEqual({ 't-mech': { tier: 2, picks: ['m2a'] } });
    expect(normalizeSoldier(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(withClass(s, 'rookie').augments).toBeUndefined();
  });

  it('런으로 옮기는 값은 각 세션이 정한다: 틀만으로는 대원 투입 값이 바뀌지 않는다', () => {
    const plain = normalizeSoldier(defaultSoldier('heavy', 3));
    const withAug = normalizeSoldier({ ...plain, augments: { 't-psi': { tier: 3, picks: [] } } });
    expect(toDeployedSoldier(withAug, 0)).toEqual(toDeployedSoldier(plain, 0));
  });
});

describe('실제 등록된 강화 (감응·기갑·유전자)', () => {
  it('세 종류가 모두 등록되어 있고, 유전자 다섯 부위는 한 칸으로 접는다', () => {
    const keys = SANDBOX_AUGMENTS.map((d) => d.key);
    expect(keys).toEqual(expect.arrayContaining(['psi', 'mech', 'geneBrain', 'geneEyes', 'geneHeart', 'geneSkin', 'geneLegs']));
    const genes = SANDBOX_AUGMENTS.filter((d) => d.key.startsWith('gene'));
    expect(genes).toHaveLength(5);
    expect(new Set(genes.map((d) => d.fold))).toEqual(new Set(['유전자 강화']));
  });

  it('유전자는 기갑병과 함께 쓸 수 없다: 기갑이 켜지면 유전자를 지운다. 감응과는 함께 쓴다', () => {
    const genes = { geneBrain: { tier: 1, picks: [] }, geneLegs: { tier: 2, picks: [] } };
    expect(Object.keys(normalizeAugments({ ...genes, mech: { tier: 1, picks: [] } }, 'heavy', 3, 'mech') ?? {})).toEqual(['mech']);
    expect(Object.keys(normalizeAugments({ ...genes, psi: { tier: 1, picks: [] } }, 'heavy', 3) ?? {}).sort()).toEqual(['geneBrain', 'geneLegs', 'psi']);
  });
});
