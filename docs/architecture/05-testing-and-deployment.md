# 05. 테스트, 저장 검증 및 GitHub Pages 배포

## 자동 테스트 및 인수
| 층 | 도구 | 필수 케이스 |
|---|---|---|
| 정적 검사 | tsc --noEmit, ESLint, 콘텐츠 validator | strict 타입, 순환 의존/금지 import, 데이터 스키마/참조/에셋 |
| Unit | Vitest Node | 벡터 정규화·0 벡터, 고정 ticks/seed, grid 음수·경계·중복, fast swept/pierce, 접촉 무적, 피해/죽음 중복, XP 초과·선택지 고갈·스탯, 스폰 cap 및 phase, 보스 예고/돌진, 저장 예외 |
| Integration | Vitest | 실제 Simulation 전체: 이동→생성→공격→피해→처치→XP→선택→재개, pause 시 tick 불변, 300초 보스 1회/360초 timeout, 동시 사망, 재도전 reset, 동일 seed 재현 |
| Browser | Playwright | production build(하위 경로) 로딩, HUD/keyboard 이동, 선택 입력·ESC, visibility/blur, 승패→결과→재도전, 설정 저장이 도입되면 reload, resource 404/pageerror/console error 없음 |
| 수동 | Chrome/Edge, Firefox(가능 시 Safari), Pages 실주소 | 실제 키보드와 화면 크기, 한 런 승리·패배 각 1회 이상, 보스 예고 판독, 재도전, 성능 normal. 디자인 10회 플레이 가안 기록. |
    
고정 seed와 작은 테스트 stage(짧은 phase 및 약한 적)는 테스트 전용 fixture. 6분을 실시간 기다리는 E2E만으로 검증하지 말고 sim 직접 tick/fixture로 경계를 테스트한다. 공개 앱은 디버그 명령으로 승리 조작 가능하도록 만들지 않는다. 브라우저 스모크는 actual dist 검증, live Pages 검증을 구분. 자동 테스트 수/성공·실패·미실행 및 수동 결과, 환경, 변경 커밋을 docs/worklogs에 기록. 실제 기획 수치 승인 후 테스트 고정.
  
## 개발 명령 계약(기존 명령을 유지하고 없는 것은 후속 추가)
- npm ci (CI; lockfile 필수) / npm run dev / npm run typecheck / npm run lint / npm run validate:content / npm run test (Vitest run) / npm run build (tsc + Vite) / npm run preview / npm run test:e2e (Playwright).
- T0에서 빈 카탈로그나 최소 fixture를 최초 validate 대상으로 구성. Node 버전 .nvmrc 및 engines, packageManager 및 lockfile 커밋. 단일 package root, dist/·node_modules/·test-results/·playwright-report/ gitignore.
- Vite config는 현재 base='./' 상대 경로(하위 경로와 로컬에 유리)를 유지하되 E2E에서 실제 '/invasion-response/' 하위 경로로 dist를 서빙하여 검증한다. 공식 문서의 명시적 '/invasion-response/'도 대안이다. 라우터 불필요(장면 상태 전이만), 절대 '/assets/...' 참조 금지. public 파일은 import.meta.env.BASE_URL + 'assets/...'로 접근, 번들 내부 import는 Vite가 경로 처리. 폰트/atlas/audio 파일도 포함, URL decode/대소문자 체크. 외부 CDN/서버 필요 없음.

## Actions 설계(설계만, Claude가 실제 설정 작성)
기존 .github/workflows/deploy.yml 유지 및 보완. PR 및 main push/수동 workflow_dispatch. 
```mermaid
flowchart LR
  PR[PR / main push / manual] --> CHECK[checkout + setup-node + npm ci]
  CHECK --> VERIFY[typecheck + lint + validate:content + test]
  VERIFY --> BUILD[vite build → dist]
  BUILD --> SMOKE[Playwright preview 하위 경로]
  SMOKE --> GATE{main에서 검증 성공?}
  GATE -->|아니오| END[검증 종료]
  GATE -->|예| ART[configure-pages + upload artifact dist]
  ART --> DEPLOY[deploy-pages / github-pages environment]
  DEPLOY --> LIVE[실제 URL 스모크 + 수동 플레이]
```
- validate/build/test job contents:read. Pages artifact 업로드는 main에서만; deploy job needs:build, if github.ref == 'refs/heads/main' 및 push/workflow_dispatch, permissions pages:write + id-token:write, environment github-pages, deploy 출력 page_url 연결. PR/fork에서 권한 상승/배포 금지. 공식 Vite/GitHub 템플릿 기준 검증된 action 버전 또는 commit SHA pin(코드 작성 시 현행 버전 확인). 해당 workflow의 concurrency는 PR/ref별 검증; Pages deploy는 별도 concurrency 'github-pages'로 배포 순서 충돌 방지. 실행 실패 시 deploy 금지, 직전 배포본 유지.
- 로드맵 최신 기록에 따르면 사용자가 Pages repo Settings → Pages → Source: GitHub Actions 설정 완료를 통보했다. 현재 작업에서 설정을 직접 검증하지 않았으므로 Claude가 workflow 실행 및 실제 배포로 확인하고, 추가 권한이 필요할 때만 요청한다. GitHub Pages 목표 URL https://kthss01.github.io/invasion-response/ (현재 미배포). 서버 접속·페이지 설정을 이 문서 작업에서 변경하지 않는다.
- 배포 인수: Actions build/test/deploy 모두 성공, 실제 URL index JS/CSS/assets HTTP 200, 캐시 없는 최초 접속 및 새로고침, 게임 시작→결과→재도전, Console 오류 없음. link/source와 실제 deployed commit SHA 기록. 문제가 발생하면 정상 커밋을 revert하고 확인된 CI 재배포; 강제푸시/수동 dist 커밋 금지.
- 공개 저장소: client bundle에 secret 또는 환경변수로 비밀 주입 금지. 정적 파일만 deploy. 외부 코드/에셋 사용 시 라이선스 기록. 데이터 저장 내용은 민감정보 미포함.

## 기술 원문(2026-12-18 확인)
- [Phaser 3.90 Arcade Physics API](https://docs.phaser.io/api-documentation/3.90.0/class/physics-arcade-arcadephysics)
- [Vite static deploy](https://vite.dev/guide/static-deploy)
- [GitHub Pages custom workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
- [Vitest guide](https://vitest.dev/guide/learn/writing-tests)
- [Playwright webServer](https://playwright.dev/docs/test-webserver)
