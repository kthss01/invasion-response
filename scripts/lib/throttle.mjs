// 느린 실행기 흉내: node --import 로 불러오면 새 페이지마다 CPU 를 SL_CPU_THROTTLE 배 느리게 한다.
// 검사 스크립트를 고치지 않고 "빠른 컴퓨터에서만 통과하는 검사"를 찾는 데 쓴다 (run-checks.mjs --cpu N).
import { chromium } from 'playwright-core';

const rate = Number(process.env.SL_CPU_THROTTLE ?? 1);
if (rate > 1) {
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (...a) => {
    const browser = await launch(...a);
    const newPage = browser.newPage.bind(browser);
    browser.newPage = async (...b) => {
      const page = await newPage(...b);
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      return page;
    };
    return browser;
  };
}
