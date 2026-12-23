import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist/', 'dist-e2e/', 'dist-audio/', 'node_modules/', '.claude/'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.ts', 'tests/**/*.ts', 'tools/**/*.ts'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['scripts/**/*.mjs', 'vite.config.ts', 'eslint.config.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
  },
  {
    // 시뮬레이션·코어는 DOM/브라우저 API 와 비결정적 시간·난수를 직접 쓰지 않는다 (docs/architecture/01).
    // 테스트 모드 규칙(src/sandbox)도 같다. 설정 저장 어댑터(src/sandbox/storage.ts)만 브라우저 저장소에 접근한다 (결정 40)
    files: ['src/simulation/**/*.ts', 'src/core/**/*.ts', 'src/content/**/*.ts', 'src/meta/**/*.ts', 'src/air/**/*.ts', 'src/sandbox/**/*.ts', 'src/terrain/**/*.ts'],
    ignores: ['src/meta/storage.ts', 'src/sandbox/storage.ts'], // 메타·테스트 모드 저장 어댑터만 브라우저 저장소·시각에 접근한다
    languageOptions: { globals: {} },
    rules: {
      'no-restricted-globals': ['error', 'window', 'document', 'localStorage', 'performance', 'requestAnimationFrame', 'setTimeout'],
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: '시드 RNG(core/rng.ts)를 사용하세요.' },
        { object: 'Date', property: 'now', message: '시뮬레이션은 tick 시간을 사용합니다.' },
      ],
    },
  },
);
