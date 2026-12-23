// 테스트 모드 설정 저장 (결정 40). 캠페인 저장 키(survivors-lab:save:campaign*)와 겹치지 않는 별도 키 하나에만 쓴다.
// 캠페인 저장은 읽지도 쓰지도 않는다. 저장소를 쓸 수 없으면(사생활 모드 등) 조용히 기본값을 쓴다.
import { defaultConfig, normalizeConfig, type SandboxConfig } from './config';

/** 테스트 모드 설정 저장 키 (캠페인 저장 키와 접두사가 다르다) */
export const SANDBOX_KEY = 'survivors-lab:sandbox:config';

/** 저장소 최소 형태 (테스트에서 가짜 저장소를 넘긴다) */
export interface SandboxStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function browserStorage(): SandboxStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** 저장된 설정 (없거나 깨졌으면 기본값). 항상 정규화한다 */
export function loadSandboxConfig(storage: SandboxStorage | null = browserStorage()): SandboxConfig {
  try {
    const raw = storage?.getItem(SANDBOX_KEY);
    return raw ? normalizeConfig(JSON.parse(raw)) : defaultConfig();
  } catch {
    return defaultConfig();
  }
}

/** 설정 저장. 실패해도 예외를 던지지 않는다 (성공 여부만 돌려준다) */
export function saveSandboxConfig(config: SandboxConfig, storage: SandboxStorage | null = browserStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(SANDBOX_KEY, JSON.stringify(normalizeConfig(config)));
    return true;
  } catch {
    return false;
  }
}

// ─── 저장한 상황 (결정 75) ───

/** 바꾼 상황을 이름 붙여 남기는 키 (설정 키와 같은 테스트 모드 접두사) */
export const SANDBOX_SAVES_KEY = 'survivors-lab:sandbox:saves';
export const SANDBOX_SAVES_MAX = 20;

export interface SavedSituation {
  id: string;
  name: string;
  config: SandboxConfig;
}

function normalizeSaved(x: unknown): SavedSituation | null {
  if (typeof x !== 'object' || x === null) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.id !== 'string' || typeof o.name !== 'string') return null;
  return { id: o.id, name: o.name.slice(0, 40), config: normalizeConfig(o.config) };
}

/** 저장한 상황 목록 (없거나 깨졌으면 빈 목록) */
export function loadSituations(storage: SandboxStorage | null = browserStorage()): SavedSituation[] {
  try {
    const raw = storage?.getItem(SANDBOX_SAVES_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.map(normalizeSaved).filter((s): s is SavedSituation => s !== null).slice(0, SANDBOX_SAVES_MAX) : [];
  } catch {
    return [];
  }
}

export function saveSituations(list: readonly SavedSituation[], storage: SandboxStorage | null = browserStorage()): boolean {
  try {
    if (!storage) return false;
    storage.setItem(SANDBOX_SAVES_KEY, JSON.stringify(list.slice(0, SANDBOX_SAVES_MAX)));
    return true;
  } catch {
    return false;
  }
}

/** 새 상황을 맨 앞에 넣는다. 같은 이름이면 덮어쓴다. 상한을 넘으면 가장 오래된 것을 뺀다 */
export function withSituation(list: readonly SavedSituation[], name: string, config: SandboxConfig): SavedSituation[] {
  const n = name.trim().slice(0, 40) || '이름 없는 상황';
  const same = list.find((s) => s.name === n);
  const used = new Set(list.map((s) => s.id));
  let k = list.length + 1;
  while (used.has(`s${k}`)) k++;
  const item: SavedSituation = { id: same?.id ?? `s${k}`, name: n, config: normalizeConfig(config) };
  return [item, ...list.filter((s) => s.name !== n)].slice(0, SANDBOX_SAVES_MAX);
}
