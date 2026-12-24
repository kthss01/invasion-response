import { defineConfig } from 'vitest/config';

// GitHub Pages 하위 경로(/invasion-response/)와 로컬 모두에서 동작하도록 상대 경로를 사용한다.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',
  },
  test: {
    // SIM=1 이면 밸런스 시뮬레이션 도구(tools/)만 실행한다.
    include: process.env.SIM ? ['tools/**/*.sim.ts'] : ['tests/**/*.test.ts'],
    environment: 'node',
    // 같은 시드의 긴 전투를 두 번 돌려 비교하는 테스트가 바쁜 컴퓨터와 CI에서 기본 5초를 넘긴다.
    testTimeout: 30_000,
  },
});
