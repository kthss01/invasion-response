/** 초점이 창 밖으로 나가지 않게 처음과 끝을 잇는다. 옮겼으면 true */
export function wrapTab(box: HTMLElement, back: boolean): boolean {
  const all = [...box.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => b.tabIndex >= 0);
  const at = document.activeElement;
  const edge = back ? all[0] : all[all.length - 1];
  if (at && at !== edge && box.contains(at)) return false;
  (back ? all[all.length - 1] : all[0])?.focus();
  return true;
}
