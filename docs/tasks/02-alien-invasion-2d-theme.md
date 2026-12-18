# Claude Code — 외계인 침공 테마 적용 (2D)
- 상태: 사용자 주제·장르 확정 / 아래 구현 순서는 제안된 다음 작업
- 기준: `main@a6b9022`에서 이미 Canvas 2D 기본 게임 구현 확인. 시작 전에 최신 main와 diff 재확인.
- 읽을 순서: [결정](../decisions/2026-12-18-alien-invasion-2d.md) → [기획](../design/01-alien-invasion-2d.md) → [에셋 후보](../research/alien-invasion-2d-assets.md) → [기존 기술](../architecture/README.md) 및 [Claude 개발 기록](../worklogs/2026-12-18-claude-dev.md).
- 사용자 의도: 엑스컴에서 연상되는 외계인 침공 SF 전쟁을 **2D 뱀서류 웹게임**으로 개발. 독립적인 기체/캐릭터/세계관 사용. 3D 구현 및 원작 자료 사용 금지.

## 작업 순서
### P0: 콘텐츠 명칭 / 시각 베이스 (규칙 변경 없음)
- [ ] `src/content/content.ts`의 표시 문자열과 컬러를 독자적인 SF 명칭으로 반영. 내부 EnemyKind/WeaponId/UpgradeId 보존. 제목 Survivors Lab 유지, 부제만 테마 적용.
- [ ] `src/presentation/ui.ts`, `src/style.css`, 타이틀/레벨업/결과에서 사용자에게 필요한 문구만 적용. 기존 선택 및 키 바인딩, DOM 상태, 타이머 유지.
- [ ] 기본 도형 렌더링 위에 자체 창작 탑다운 요원·3개 외계 적 실루엣, 보스, 시료 및 무기를 시범 표현. 라이선스 불명 자료는 붙이지 않는다. 타이틀/전투/강화/결과 스크린샷 남기기.
- [ ] 순수 시뮬레이션/충돌/스폰/성장/수치/기존 id는 변경하지 않는다. 실제로 규칙을 변경해야 한다면 별도 기획 승인·테스트·커밋.

### P1: 2D 스프라이트 도입
- [ ] 에셋 후보에서 아트 스타일과 라이선스가 맞는 최소 구성 선정 또는 자체 제작. 파일 단위 권리 확인, 출처/수정/라이선스 기록 후에만 커밋. 원본 게임 추출 모델, 3D 런타임, IP 팬아트 제외. 외부 유료 구매는 별도 승인.
- [ ] 예시 경로: `src/content/visuals.ts`(ID → atlas rect/프레임/앵커/scale), `src/presentation/sprites.ts`(로더/애니메이션 클립/폴백), `public/assets/sprites/`, `public/assets/tiles/`, `public/assets/ATTRIBUTION.md`. 기존 코드 구조에 맞춰 명칭 조정 가능.
- [ ] Vite base 상대 경로 또는 `import.meta.env.BASE_URL`과 일치하는 URL로 로딩. 루트 절대경로 금지. asset registry가 성공/실패를 처리해 게임 진행을 막지 않도록 하고 실패 시 도형 표시, 최소한의 오류 상태 기록.
- [ ] Canvas `drawImage` 기반 2D atlas/시트 렌더, 시각적 위치와 판정 좌표 분리. 이미지 디코딩은 시작 전/일회 로딩; 매 프레임 새 Image 생성 및 readback·DOM 생성 금지. 시간/이동 기반 애니메이션, 레벨업/일시정지에는 애니메이션도 멈춤. reset 시 런별 시각 상태 초기화.
- [ ] 배경부터 시료·예고·적·무기·플레이어·피격효과 순서의 기존 표시 의미 보존. 카메라 시야 밖 표시 생략, 프레임 캐시/간단한 애니메이션, 낮은 품질 모드에서 VFX 제한 등은 필요한 경우 측정 기반 적용. 전투 판정 개체를 렌더 부하 이유로 임의 삭제 금지.

### P2: QA와 배포 후 후속 기획
- [ ] `npm ci`, `npm run check`, `npm run validate:content`, `npm run build:e2e` 실행.
- [ ] `node scripts/serve.mjs dist 4173` 후 `npm run smoke -- http://localhost:4173/survivors-lab/`; E2E 빌드 별도 서빙 후 `npm run test:e2e -- <URL>` 및 `npm run perf -- <URL>`. 현재 스모크는 heading 'Survivors Lab', HP 텍스트 등 구체 문자열을 확인하므로 UI 의도 변경 시 테스트도 정당하게 동기화(검증 약화 금지).
- [ ] 기존 승리/패배/재도전/일시정지/레벨업/300초 보스/360초 제한 검증. 기존 테스트 통과와 신규 이미지 로딩·실패 폴백·애니메이션 정지·reset을 별도 검증.
- [ ] 아트 전/후 동일 fixture에서 250/500/1000 적 성능 비교. [성능 설계](../architecture/04-performance.md)의 Normal 250+보스 기준 p95 frame ≤20ms/sim tick ≤5ms 목표 유지; 추가 측정값은 장비·빌드·시드와 함께 기록. 1000 적 결과는 진단용.
- [ ] 실제 GitHub Pages(https://kthss01.github.io/survivors-lab/) 재배포 후 이미지/스크립트 404 없음, 콘솔 오류 없음, 조작 및 결과 화면 확인. 수동 플레이 미실시 시 QA 미완료로 기록.
- [ ] 작업 기록 및 출처, 선택 이유, 스크린샷/검증 결과, 미완료 조건을 `docs/worklogs/`에 남기고 기능 단위 커밋. 이번 단계는 테마 적용까지; 추가 병과/원거리 적/장비 연구 메타 성장 등은 후속 승인 전에 범위를 늘리지 않는다.

## 완료 정의
- 2D 화면에서 보병·세 일반 적·보스·XP·공격 효과를 육안으로 구별, 텍스트와 표현이 외계 침공 설정에 정합.
- 기존 v0.1 전투 규칙과 테스트가 유지되고 기존 2D Canvas 기술, GitHub Pages의 정적 배포 유지.
- 권리가 확인된/자체 제작된 그래픽만 사용해 재배포 가능하며 기록 남김. 실제 파일을 확보하지 못하면 자체 도형/창작 시트로 대체, 미확보 상태를 명시.
- 테마 적용과 실제 플레이 검증까지 기록 후, 다음 콘텐츠 확장 제안을 사용자에게 전달.
