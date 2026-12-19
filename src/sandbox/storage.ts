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
