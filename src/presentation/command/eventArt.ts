// 사건 카드 머리의 장면 그림 [잠정]. 상황 사건과 이야기 브리핑은 전투 현장이 없어 여기서 따로 그린다.
// 그림이 없는 열쇠면 null 이고, 카드는 글만 보인다.

/** 장면 열쇠: 상황 사건은 src/content/incidents.ts 의 id, 이야기 브리핑은 `story-<장 번호>` */
export type EventArtKey = string;

export function eventArt(key: EventArtKey): HTMLCanvasElement | null {
  void key;
  return null;
}
