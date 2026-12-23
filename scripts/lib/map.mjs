// 지구 상황판 지도 표시물(지역 표지·미션 핀·비행체)을 실제 마우스로 누르기 위한 도구.
// 합성 이벤트는 가려진 버튼도 눌리므로 쓰지 않는다.

/** 지도 위 표시물: 이름, 가리키는 지역, 드러난 비율, 누를 좌표, 가리는 것 */
export const mapMarkers = (page) =>
  page.evaluate(async () => {
    // 화면을 다시 그리면 핀이 버튼 공통 전환(transform 80ms)으로 제자리까지 미끄러진다. 끝난 뒤의 자리를 잰다
    const sliding = document.getAnimations().filter((a) => a instanceof CSSTransition && a.effect?.target?.closest?.('.geo-overlay'));
    await Promise.allSettled(sliding.map((a) => a.finished));
    // 표시물에서 사용자가 겨냥하는 부분 (남은 시간 글자 같은 부속은 뺀다)
    const parts = [
      ['.geo-label[data-region]', '.geo-name', 'region'],
      ['.geo-pin[data-pin]', '.pin-mark', 'pin'],
      ['.geo-ufo[data-contact]', '.pin-mark', 'contact'],
    ];
    const describe = (n) => {
      const m = n?.closest('.geo-label, .geo-pin, .geo-ufo, .geo-hq, button');
      return m ? (m.dataset.region ?? m.dataset.pin ?? m.dataset.contact ?? m.className) : n ? n.className || n.tagName : '화면 밖';
    };
    const out = [];
    for (const [sel, part, key] of parts) {
      for (const node of document.querySelectorAll(`.command-screen:not(.hidden) ${sel}`)) {
        const r = (node.querySelector(part) ?? node).getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const hits = [];
        const blockers = new Set();
        const [nx, ny] = [7, 5];
        for (let i = 0; i < nx; i++) {
          for (let j = 0; j < ny; j++) {
            const x = r.left + (r.width * (i + 0.5)) / nx;
            const y = r.top + (r.height * (j + 0.5)) / ny;
            const top = document.elementFromPoint(x, y);
            if (top && node.contains(top)) hits.push([x, y]);
            else blockers.add(describe(top));
          }
        }
        hits.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
        out.push({ kind: key, id: node.dataset[key], exposed: hits.length / (nx * ny), at: hits[0] ?? null, blockers: [...blockers] });
      }
    }
    return out;
  });

/** 선택자에 맞는 첫 표시물의 드러난 자리를 실제 마우스로 누른다. 누를 곳이 없으면 가린 것을 알리며 실패한다 */
export async function clickMarker(page, selector) {
  const id = await page.evaluate((sel) => {
    const n = document.querySelector(`.command-screen:not(.hidden) ${sel}`);
    return n ? (n.dataset.region ?? n.dataset.pin ?? n.dataset.contact) : null;
  }, selector);
  const target = (await mapMarkers(page)).find((m) => m.id === id);
  if (!target?.at) throw new Error(`지도 표시물을 누를 수 없음: ${selector} (${id}) 가림: ${target?.blockers.join(', ') ?? '표시물 없음'}`);
  await page.mouse.click(...target.at);
}
