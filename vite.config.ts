import { defineConfig } from 'vitest/config';

// GitHub Pages 하위 경로(/survivors-lab/)와 로컬 모두에서 동작하도록 상대 경로를 사용한다.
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
  },
});
