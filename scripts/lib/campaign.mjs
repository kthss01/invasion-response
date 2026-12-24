// 캠페인 흐름을 다루는 브라우저 검사들의 공용 도구 (E2E 빌드의 검증 훅 window.__sl 사용).
// 원칙: 횟수나 실시간이 아니라 게임 상태(사건 카드 제목, 게임 날짜)를 기준으로 기다린다.

/** 다음 "새 캠페인"이 이 시드를 쓰게 한다. 공개 빌드에는 없는 검증 훅이라 E2E 빌드에서만 된다 */
export async function pinCampaignSeed(page, seed) {
  await page.evaluate((v) => {
    const f = window.__sl.app.flow;
    const start = Object.getPrototypeOf(f).startNew;
    f.startNew = (s = v, ...rest) => start.call(f, s, ...rest);
  }, seed);
}

/** 타이틀에서 새 캠페인을 시작해 기본 화면인 지구본까지 간다 (결정 93). 시작 설정 화면이 있으면 기본값으로 시작한다 */
export async function startNewCampaign(page) {
  await page.getByRole('button', { name: /새 캠페인/ }).click();
  await page.waitForFunction(() => window.__sl.app.mode === 'command' || document.querySelector('.title-screen:not(.hidden) .setup-start'));
  const setup = page.locator('.title-screen:not(.hidden) .setup-start');
  if (await setup.count()) await setup.click();
  await page.waitForFunction(() => window.__sl.app.mode === 'command');
}

/** 맨 앞 사건 카드 제목 (없으면 null) */
export const cardTitle = (page) =>
  page.evaluate(() => document.querySelector('.command-screen:not(.hidden) .event-card h2')?.textContent ?? null);

/** 맨 앞 사건 카드를 넘긴다. "나중에·확인" 같은 마지막 선택지를 실제로 누르고, 카드가 바뀔 때까지 기다린다 */
export async function dismissCard(page) {
  const before = await page.evaluate(() => window.__sl.app.flow.clock.alerts[0]?.id ?? null);
  if (before === null) return;
  await page.locator('.command-screen .event-card .ev-opt').last().click();
  await page.waitForFunction((id) => window.__sl.app.flow.clock.alerts[0]?.id !== id, before);
}

/**
 * 원하는 사건 카드가 맨 앞에 올 때까지 시간을 흘린다. 다른 카드는 넘긴다.
 * 한 날에 카드가 여러 장 올 수 있고, 몇 장이 먼저 올지는 캠페인 시드마다 다르다. 그래서 카드 수가 아니라 게임 날짜로 한도를 둔다.
 * 시간은 감시 진행과 같은 경로(CommandScreen.advanceBy → actions.advance)로 하루씩 흘린다.
 * @returns {Promise<{ found: boolean, title: string | null, day: number, seen: string[] }>}
 */
export async function scanUntilCard(page, want, maxDays = 150) {
  const matches = (t) => (want instanceof RegExp ? want.test(t) : t === want);
  const startDay = await page.evaluate(() => window.__sl.app.flow.campaign.day);
  const seen = [];
  for (;;) {
    const title = await cardTitle(page);
    const day = await page.evaluate(() => window.__sl.app.flow.campaign.day);
    if (title !== null) {
      seen.push(title);
      if (matches(title)) return { found: true, title, day, seen };
      await dismissCard(page);
      if ((await page.evaluate(() => window.__sl.app.mode)) !== 'command') return { found: false, title, day, seen }; // 패배 화면 등으로 넘어감
      continue;
    }
    if (day - startDay >= maxDays) return { found: false, title: null, day, seen };
    // 카드가 나오거나 한도에 닿을 때까지 페이지 안에서 하루씩 진행한다
    await page.evaluate((limit) => {
      const f = window.__sl.app.flow;
      while (f.clock.alerts.length === 0 && f.campaign.day < limit) f.command.advanceBy(24);
    }, startDay + maxDays);
  }
}

/** 남은 사건 카드를 모두 넘긴다 (카드가 떠 있으면 지휘소의 다른 버튼을 가린다) */
export async function clearCards(page) {
  while ((await cardTitle(page)) !== null) await dismissCard(page);
}
