# ADR-004 테스트와 정적 GitHub Pages
상태: 제안 · 일자 2026-12-18
- 맥락: 사용자 배포 대상은 GitHub Pages. Claude/ChatGPT가 커밋으로 협업. 베이스 경로와 asset 로딩 실패 예방, 실행 결과/문서 완료를 구분.
- 대안: 직접 dist 브랜치 커밋(간단하나 산출물 혼입/소스·빌드 불일치), Actions에서 Vite dist 검증/업로드/배포(재현 가능·권한 분리, workflow 구성 필요). 후자 선택. 서버, DB, 비밀키 없음. main에서 성공한 CI 결과만 배포.
- 테스트 선택: Vitest Node에서 core 및 data/save adapter 검증, Playwright browser preview에서 dist/hud/input/state/경로 오류 검증. 수동 실제 주소 플레이는 별도 품질 게이트. npm ci + lockfile + Node LTS. 재현 가능한 성능 scenario 및 작업 일지.
- 결과: PR에서 검증, main에서 동일 산출물 배포, Pages의 /survivors-lab/ 하위 경로 반영: 현재 Vite 상대 base='./' 보존 및 실제 preview/Pages 검증. Pages Source 설정은 사용자가 완료했다고 로드맵에 기록되었으나 실제 Actions 성공/주소 접속 미검증. Claude의 기존 deploy.yml을 수정 없이 보존하고 검증/권한·e2e 보완을 후속 태스크로 제안. 문서 커밋은 게임 배포로 간주하지 않는다.
- 재검토: 커스텀 도메인, 외부 API 요구, 정적 호스팅 미충족 요구가 생기면 별도 변경. [테스트 및 배포 상세](../architecture/05-testing-and-deployment.md).
- 출처: [Vite static deploy](https://vite.dev/guide/static-deploy), [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), [Vitest](https://vitest.dev/guide/learn/writing-tests), [Playwright](https://playwright.dev/docs/test-webserver).
