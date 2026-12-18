# ADR-001 엔진과 기술 스택
- 상태: v0.1 권장 기준(기존 구현 유지), 총괄 확인 및 T0/T4 검증 필요
- 일자: 2026-12-18
- 맥락: PC 브라우저 싱글플레이 2D 생존 게임, 이번 주 플레이 완결 목표, Claude 구현, GitHub Pages 정적 배포. 공개 코드 기술 분석에서 순수 TS/Canvas의 구조적 장점을 확인했지만 성능 실측은 없음.

## 비교
| 대안 | 개발 속도 | 군중 처리 | 웹 배포·테스트/유지보수 | 비용·위험 |
|---|---|---|---|---|
| TS + Canvas 2D + Vite | 코드 기반 단순, 카메라·입력·오디오 등 직접 구축 | CPU 충돌/렌더 제어 쉬움; 많은 draw/효과 시 실제 병목 측정 필요 | 매우 단순 정적 파일, 순수 TS 테스트 쉬움 | 프레임/sprite/asset/resize/scene 여러 기반 직접 구축 |
| TS + Phaser 3.90 + Vite | Scene, loader, input/camera/audio로 MVP 빠르게 구성 | WebGL 우선/Canvas 호환, core 공간 해시 직접 관리 | npm·Vite·Pages·TS 테스트 가능, 프레임워크 API 의존 | Phaser 자체 객체/메모리 비용, 3.x 장기 유지 리스크 |
| TS + Phaser 4.x + Vite | 같은 계열 엔진; 최신 렌더 개선 후보 | 실측 필요; v4 최근 변경 포함 | 웹 우선, v4 문서·버전 확인 필요 | 3.x 예제/API 가정이 어긋날 가능성; MVP 변경 비용 |
| TS + PixiJS + Vite | GPU 렌더 중심 | sprite/texture batching 유리 후보, 실제 성능 미확인 | 정적 배포 가능 | game lifecycle/오디오/충돌 등 별도 설계·구현 |
| Godot + GDScript | 시각 도구 및 export | 2D 엔진·노드, 브라우저 실측 필요 | web export 별도, 산출물/헤더·렌더 제약 검증 | 본 프로젝트 TS 웹 흐름과 다른 도구, 학습·WASM 내보내기 부담 |
| Rust + Bevy/WASM | ECS·데이터 지향 | 고성능 잠재력, 검증되지 않음 | WASM export/빌드 복잡 | 작은 2D MVP 과잉, 런타임·디버깅/빌드 비용 |

## 결정
권장 초기 기준 TypeScript strict/ESM + Canvas 2D + Vite + npm + DOM/CSS HUD. Claude Code가 기술 문서 작성 중 직접 구현 요청을 받아 이미 Canvas 2D 기반에 착수했다(398b5a1). 기술 설계 초안에서는 Phaser의 개발 편의성을 우선 고려했으나, 실제 기존 구현의 전환 비용, 도형 기반 짧은 MVP, 레퍼런스의 1순위 권고를 근거로 Canvas를 유지한다. 기존 코드 전면 재작성 금지. Core는 렌더러에 의존하지 않고, GitHub Pages 정적 배포. React/Vue 및 별도 backend 없이 시작한다. 
- Phaser 후보는 3.90(2025-05 공개)와 4.x(2026-12-10 4.3.0 공개). Phaser의 scene/camera/input/asset loader가 실제 기능 요구상 이익을 보이거나 GPU 렌더 병목이 측정될 때 검토. 안정성/지원/버전 호환도 실제 확인.
- 연구 문서 [claude-handoff](../research/claude-handoff.md)의 Canvas 1순위 실험은 조사 권고. 본 기술 설계도 현재 개발 상황을 반영하여 Canvas 우선. 어느 렌더러도 이 게임의 성능 목표를 달성했다는 독립 실측은 아직 없다.

## 검증 및 변경 기준
T0에서 기존 lockfile 및 Node LTS/TS/Vite 호환성/브라우저, base='./' 실제 하위 경로 검증. T1/T4에 고정 fixture 250/500 적, Canvas 정상 부하 측정. Canvas가 normal 목표 통과하고 유지 위험이 없으면 유지. 실패가 렌더 병목이면 1~2시간 제한으로 같은 CPU sim/도형·기기/해상도/seed의 Phaser WebGL(PixiJS 후보 포함) 비교, frame p95·sim tick p95·번들 크기·구현 복잡도 기록. CPU 병목이면 grid/할당부터 최적화. 변경은 새 ADR 및 총괄 승인 후에만 진행.

## 출처
- [Phaser 공식 문서](https://phaser.io/oss/docs/), [Phaser release archive](https://phaser.io/download/archive), [3.90 release](https://phaser.io/news/2025/05/phaser-v390-released)
- [PixiJS 렌더러](https://pixijs.com/guides/components/renderers/), [Vite 정적 배포](https://vite.dev/guide/static-deploy)
- [연구의 실제 공개 코드 분석](../research/technical-analysis.md)
