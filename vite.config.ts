import { defineConfig } from 'vitest/config';

// GitHub Pages 하위 경로(/survivors-lab/)와 로컬 모두에서 동작하도록 상대 경로를 사용한다.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2022',
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
