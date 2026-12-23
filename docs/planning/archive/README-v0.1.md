# (보관) v0.1 시기 README

> 2026-12-18 초기 프로토타입 시기의 README 전문이다. 지금 게임과 맞지 않는 내용이 많다. 현재 안내는 [README](../../../README.md)를 본다. 상대 링크만 이 위치에 맞게 고쳤다.

# Survivors Lab

뱀서류(survivors-like) 웹게임 연구 및 개발 프로젝트.

## 목표

- 최근 뱀서류 팬게임의 핵심 재미와 기술 구조를 분석한다.
- 장르의 공통 시스템을 이해하고 독자적인 게임을 설계한다.
- 테마와 콘텐츠를 나중에 교체하거나 확장할 수 있는 웹게임 기반을 구현한다.
- GitHub에서 기획, 설계, 구현, 검토, 배포 이력을 관리한다.

## 확정 게임 주제 (2026-12-18)

- **인류 특수부대 대 외계 침공 군집, 2D 탑다운 뱀서류 웹게임**. 엑스컴의 SF 전쟁·연구 분위기를 참고하되 독자적인 캐릭터와 에셋을 사용한다.
- 기존 TypeScript + Canvas 2D + Vite 기반을 활용한다. 3D 게임이나 턴제 전략 게임으로 전환하지 않는다.
- [사용자 결정](../../decisions/2026-12-18-alien-invasion-2d.md) · [테마 기획](../../design/01-alien-invasion-2d.md) · [2D 에셋 조사](../../research/alien-invasion-2d-assets.md) · [Claude Code 다음 작업](../../tasks/02-alien-invasion-2d-theme.md)
- 현재 실행 중인 v0.1 프로토타입에는 아직 새 테마가 적용되지 않았다. 테마 적용 명세의 상세 명칭/아트/후속 콘텐츠는 제안이며 밸런스 승인과 수동 QA는 별도 진행한다.

## 첫 번째 마일스톤: v0.1.0 (기존 프로토타입)

2026-12-18 기준 초기 목표는 **주제 미정 상태에서도 시작부터 승리 또는 패배, 결과 확인, 재도전까지 가능한 기본 뱀서류 웹게임**을 완성하는 것이다.

- 분석 → 설계 → 개발 → 배포 → 검토
- 개발 주체: Claude Code
- 분석·기획·설계·검토 및 프로젝트 총괄: ChatGPT / Codex
- 필수 범위와 완료 조건: [프로젝트 로드맵](../../planning/ROADMAP.md)

## 배포

- 목표: GitHub Pages
- 예정 주소: https://kthss01.github.io/survivors-lab/
- Pages 배포 소스: GitHub Actions (2026-12-18 사용자 설정 완료 통보).
- 현재 상태: v0.1.0 기본 게임(시작→전투→성장→보스→승패→재도전) 구현, Actions 배포 및 실제 주소 자동 검증 완료(Claude Code, 2026-12-18). 수치는 기획 승인 전 임시값이며 사람의 수동 플레이 QA는 미실시. 상세는 [개발 작업 기록](../../worklogs/2026-12-18-claude-dev.md) 참고.

## 플레이 방법 (v0.1.0, 주제 미정 프로토타입)

- 이동: `W` `A` `S` `D` 또는 방향키. 공격은 자동이다.
- 레벨업: `1` `2` `3` 또는 클릭으로 강화 하나 선택
- 일시정지: `Esc` / `P`. 창이 포커스를 잃으면 자동으로 일시정지된다.
- 목표: 5:00에 나타나는 보스를 6:00 전에 쓰러뜨리면 승리. HP가 0이 되거나 6:00이 지나면 패배.
- 수치와 이름은 모두 기획 초안의 임시값이다([기획 초안](../../design/00-design-brief.md)).

## 개발

Node 24(`.nvmrc`)와 npm을 사용한다. 기술 구조는 [기술 설계](../../architecture/README.md)를 따른다.

| 명령 | 설명 |
| --- | --- |
| `npm ci` | 의존성 설치 |
| `npm run dev` | 개발 서버 (검증 훅 `window.__sl` 포함) |
| `npm test` | 단위·통합 테스트 (Vitest) |
| `npm run validate:content` | 밸런스 데이터 검증 |
| `npm run build` | 타입 검사 + 배포 빌드 (`dist/`) |
| `npm run build:e2e` | 검증 훅 포함 E2E 전용 빌드 (`dist-e2e/`, 배포하지 않음) |
| `node scripts/serve.mjs dist 4173` | 빌드를 `/survivors-lab/` 하위 경로로 서빙 |
| `npm run smoke -- <URL>` | 배포 빌드 또는 실제 주소 브라우저 스모크 테스트 (Chrome 필요) |
| `npm run test:e2e -- <URL>` | E2E 빌드 전체 흐름 테스트 |
| `npm run perf -- <URL>` | E2E 빌드 성능 측정 (적 250/500/1000) |

소스 구조: `src/content`(수치·문자열 데이터) → `src/simulation`(순수 게임 규칙, 고정 60Hz) → `src/presentation`(Canvas 렌더러·DOM UI), `src/app`(루프·입력·화면 전환), `src/core`(RNG·공간 해시).

## 작업 시작 전 읽을 문서

1. [WORKFLOW.md](../../../WORKFLOW.md): 공통 협업 및 커밋 규칙
2. [AGENTS.md](../../../AGENTS.md): Codex 작업 지침
3. [CLAUDE.md](../../../CLAUDE.md): Claude Code 작업 지침
4. [docs/planning/ROADMAP.md](../../planning/ROADMAP.md): 목표, 범위, 진행 순서

## 문서 구성

아래는 프로젝트 진행에 따라 생성할 문서 경로다.

| 경로 | 담당 |
| --- | --- |
| `docs/planning/` | 총괄, 범위 및 진행 계획 |
| `docs/research/` | 레퍼런스 분석 |
| `docs/architecture/` | 기술 설계 |
| `docs/design/` | 게임 기획과 밸런스 |
| `docs/tasks/` | 개발 작업 명세 |
| `docs/decisions/` | 주요 의사결정 및 변경 근거 |
| `docs/reviews/` | 개발 검토 및 테스트 |
| `docs/worklogs/` | 작업 일지와 인수인계 |

## 콘텐츠 원칙

기존 게임은 참고 대상으로 분석하되, 특정 게임의 캐릭터, 스프라이트, 음원, 맵 등 고유 콘텐츠를 그대로 복제하지 않는다. 직접 제작하거나 사용 권한이 확인된 에셋만 사용한다. 공개 저장소에 비밀키, 인증 정보 또는 권한이 확인되지 않은 리소스를 커밋하지 않는다.
