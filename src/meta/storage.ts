// 캠페인 저장 어댑터. 브라우저 저장소(LocalStorage)와 현재 시각에 접근하는 곳은 src/meta 안에서 이 파일 하나뿐이다.
// 저장소 접근 자체가 예외를 던질 수 있으므로(사생활 모드, 차단, 용량 초과) 모든 접근을 try/catch 로 감싸고,
// 실패해도 게임은 계속할 수 있게 결과 값으로 알린다(ADR-003).
import type { CampaignState } from './types';
import { BACKUP_KEY, SAVE_KEY, parseSave, serializeSave } from './save';
import type { LoadResult } from './save';

/** Web Storage 의 필요한 부분. 테스트에서는 가짜 구현을 넣는다. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export type SaveResult =
  | { ok: true; bytes: number }
  | { ok: false; reason: 'unavailable' | 'quota' | 'futureVersion' | 'error'; message: string };

export interface CampaignSavePort {
  load(): LoadResult;
  /** 저장. 저장소에 미래 버전 데이터가 있으면 덮어쓰지 않는다. 손상된 데이터는 BACKUP_KEY 로 옮긴 뒤 덮어쓴다. */
  save(campaign: CampaignState): SaveResult;
  /** 사용자가 명시적으로 초기화할 때. 기존 데이터(미래 버전 포함)는 BACKUP_KEY 로 옮기고 지운다. */
  reset(): SaveResult;
}

export interface SavePortOptions {
  /** 저장소를 얻는 함수. 기본은 브라우저 localStorage (접근 자체가 예외일 수 있어 함수로 받는다) */
  storage?: () => StorageLike;
  /** 저장 시각(ISO). 기본은 현재 시각 */
  now?: () => string;
}

function defaultStorage(): StorageLike {
  const s = globalThis.localStorage;
  if (!s) throw new Error('localStorage 를 쓸 수 없습니다');
  return s;
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function isQuotaError(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || /quota/i.test(e.message);
}

export function createCampaignSavePort(options: SavePortOptions = {}): CampaignSavePort {
  const getStorage = options.storage ?? defaultStorage;
  const now = options.now ?? (() => new Date().toISOString());

  function open(): StorageLike | { error: string } {
    try {
      return getStorage();
    } catch (e) {
      return { error: errorMessage(e) };
    }
  }

  return {
    load(): LoadResult {
      const storage = open();
      if ('error' in storage) return { status: 'unavailable', reason: storage.error };
      let raw: string | null;
      try {
        raw = storage.getItem(SAVE_KEY);
      } catch (e) {
        return { status: 'unavailable', reason: errorMessage(e) };
      }
      return parseSave(raw);
    },

    save(campaign: CampaignState): SaveResult {
      const storage = open();
      if ('error' in storage) return { ok: false, reason: 'unavailable', message: storage.error };
      try {
        const existing = storage.getItem(SAVE_KEY);
        const current = parseSave(existing);
        if (current.status === 'futureVersion') {
          return { ok: false, reason: 'futureVersion', message: `더 새로운 버전(${current.schemaVersion})의 저장이 있어 덮어쓰지 않았습니다` };
        }
        if (current.status === 'invalid' && existing !== null) storage.setItem(BACKUP_KEY, existing);
        const data = serializeSave(campaign, now());
        storage.setItem(SAVE_KEY, data);
        return { ok: true, bytes: data.length };
      } catch (e) {
        return { ok: false, reason: isQuotaError(e) ? 'quota' : 'error', message: errorMessage(e) };
      }
    },

    reset(): SaveResult {
      const storage = open();
      if ('error' in storage) return { ok: false, reason: 'unavailable', message: storage.error };
      try {
        const existing = storage.getItem(SAVE_KEY);
        if (existing !== null) storage.setItem(BACKUP_KEY, existing);
        storage.removeItem(SAVE_KEY);
        return { ok: true, bytes: 0 };
      } catch (e) {
        return { ok: false, reason: isQuotaError(e) ? 'quota' : 'error', message: errorMessage(e) };
      }
    },
  };
}
