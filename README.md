# Survivors Lab

뱀서류(survivors-like) 웹게임 연구 및 개발 프로젝트.

## 목표

- 최근 뱀서류 팬게임의 핵심 재미와 기술 구조를 분석한다.
- 장르의 공통 시스템을 이해하고 독자적인 게임을 설계한다.
- 테마와 콘텐츠를 나중에 교체하거나 확장할 수 있는 웹게임 기반을 구현한다.
- GitHub에서 기획, 설계, 구현, 검토, 배포 이력을 관리한다.

## 첫 번째 마일스톤: v0.1.0

2026-12-18 기준 이번 주 목표는 **주제 미정 상태에서도 시작부터 승리 또는 패배, 결과 확인, 재도전까지 가능한 기본 뱀서류 웹게임**을 완성하는 것이다.

- 분석 → 설계 → 개발 → 배포 → 검토
- 개발 주체: Claude Code
- 분석·기획·설계·검토 및 프로젝트 총괄: ChatGPT / Codex
- 필수 범위와 완료 조건: [프로젝트 로드맵](docs/planning/ROADMAP.md)

## 배포

- 목표: GitHub Pages
- 예정 주소: https://kthss01.github.io/survivors-lab/
- Pages 배포 소스: GitHub Actions (2026-12-18 사용자 설정 완료 통보).
- 현재 상태: 초기 문서 구축 완료. Claude Code에서 실제 빌드·배포 workflow 구현 및 배포 결과 검증 예정.

## 작업 시작 전 읽을 문서

1. [WORKFLOW.md](WORKFLOW.md): 공통 협업 및 커밋 규칙
2. [AGENTS.md](AGENTS.md): Codex 작업 지침
3. [CLAUDE.md](CLAUDE.md): Claude Code 작업 지침
4. [docs/planning/ROADMAP.md](docs/planning/ROADMAP.md): 목표, 범위, 진행 순서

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
