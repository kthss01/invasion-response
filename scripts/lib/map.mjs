// 지구 상황판 지도 표시물(지역 표지·미션 핀·비행체)을 실제 마우스로 누르기 위한 도구.
// 합성 이벤트는 가려진 버튼도 눌리므로 쓰지 않는다.
// 결정 74: 지도는 돌려 보는 지구본이다. 뒷면 표시물은 숨어 있어(.back) 누를 수 없으므로, 누르기 전에 그 지역을 앞으로 돌린다
// (사용자가 끌거나 목록·가장자리 표시를 눌러 돌리는 것과 같은 결과를 바로 만든다).

/**
 * 지구본 회전·확대·출격 궤적 연출이 끝날 때까지 (최대 timeout ms).
 * data-moving 은 다음 화면을 그릴 때 붙으므로, 누른 직후 그것만 보면 시작하기도 전에 끝난 것으로 읽는다.
 * 누르는 즉시 바뀌는 globeView.moving 을 함께 본다
 */
export const settleGlobe = (page, timeout = 10000) =>
  page.waitForFunction(
    () => {
      const screen = window.__slCommand?.screen ?? window.__sl?.app?.flow?.command ?? null;
      return !screen?.globeView?.moving && !document.querySelector('.command-screen:not(.hidden) .geo-map')?.hasAttribute('data-moving');
    },
    null,
    { timeout },
  );

/** 마우스를 지도 위에 둔다: 지도 위에 마우스가 있으면 지구본이 저절로 돌지 않아 표지가 제자리에 있다 */
async function hoverMap(page) {
  const box = await page.locator('.command-screen:not(.hidden) .geo-map').boundingBox();
  if (box) await page.mouse.move(box.x + 6, box.y + box.height - 6);
}

/** 그 지역을 지구본 가운데로 바로 돌린다 (지휘소 핸들: 목업은 __slCommand, 실제 캠페인은 app.flow.command) */
export async function faceRegion(page, regionId) {
  await page.evaluate(async (id) => {
    const s = window.__slCommand?.screen ?? window.__sl?.app?.flow?.command ?? null;
    s?.lookAtRegion(id, { instant: true });
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, regionId);
}

/** 표시물의 기준 지역 */
export const markerRegion = (page, selector) =>
  page.evaluate((sel) => document.querySelector(`.command-screen:not(.hidden) ${sel}`)?.dataset.anchor ?? null, selector);

/**
 * 지도 위 표시물: 이름, 가리키는 지역, 뒷면 여부, 드러난 비율, 누를 좌표, 가리는 것.
 * 뒷면 표시물은 back: true, exposed 0 이다 (가장자리 표시 .geo-edge 로 알린다).
 */
export const mapMarkers = async (page) => {
  await hoverMap(page);
  await settleGlobe(page);
  return page.evaluate(async () => {
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    // 표시물에서 사용자가 겨냥하는 부분 (남은 시간 글자 같은 부속은 뺀다)
    const parts = [
      ['.geo-label[data-region]', '.geo-name', 'region'],
      ['.geo-pin[data-pin]', '.pin-mark', 'pin'],
      ['.geo-ufo[data-contact]', '.pin-mark', 'contact'],
    ];
    const describe = (n) => {
      const m = n?.closest('.geo-label, .geo-pin, .geo-ufo, .geo-hq, .geo-edge, button');
      return m ? (m.dataset.region ?? m.dataset.pin ?? m.dataset.contact ?? m.className) : n ? n.className || n.tagName : '화면 밖';
    };
    const out = [];
    for (const [sel, part, key] of parts) {
      for (const node of document.querySelectorAll(`.command-screen:not(.hidden) ${sel}`)) {
        const base = { kind: key, id: node.dataset[key], region: node.dataset.anchor ?? null };
        if (node.classList.contains('back')) {
          const edge = key === 'region' ? null : document.querySelector(`.geo-edge[data-edge-${key === 'pin' ? 'pin' : 'contact'}="${node.dataset[key]}"]`);
          out.push({ ...base, back: true, edgeOn: edge?.classList.contains('on') ?? null, exposed: 0, at: null, blockers: ['뒷면'] });
          continue;
        }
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
        out.push({ ...base, back: false, exposed: hits.length / (nx * ny), at: hits[0] ?? null, blockers: [...blockers] });
      }
    }
    return out;
  });
};

/** 표시물을 앞으로 돌려 놓고 잰다 (그 표시물 하나) */
export async function measureFacing(page, kind, id) {
  const sel = kind === 'region' ? `.geo-label[data-region="${id}"]` : kind === 'pin' ? `.geo-pin[data-pin="${id}"]` : `.geo-ufo[data-contact="${id}"]`;
  const region = await markerRegion(page, sel);
  if (region) await faceRegion(page, region);
  return (await mapMarkers(page)).find((m) => m.kind === kind && m.id === id) ?? null;
}

/** 선택자에 맞는 첫 표시물을 앞으로 돌려 드러난 자리를 실제 마우스로 누른다. 누를 곳이 없으면 가린 것을 알리며 실패한다 */
export async function clickMarker(page, selector) {
  const info = await page.evaluate((sel) => {
    const n = document.querySelector(`.command-screen:not(.hidden) ${sel}`);
    if (!n) return null;
    const kind = n.dataset.region ? 'region' : n.dataset.pin ? 'pin' : 'contact';
    return { kind, id: n.dataset.region ?? n.dataset.pin ?? n.dataset.contact };
  }, selector);
  const target = info ? await measureFacing(page, info.kind, info.id) : null;
  if (!target?.at) throw new Error(`지도 표시물을 누를 수 없음: ${selector} (${info?.id}) 가림: ${target?.blockers.join(', ') ?? '표시물 없음'}`);
  await page.mouse.click(...target.at);
}
