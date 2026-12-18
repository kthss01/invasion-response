# ADR-002 고정 시뮬레이션과 충돌
상태: 제안 · 일자 2026-12-18
- 맥락: 동시 적 250+보스의 기획 가안, 수백~수천 확장 검증, 브라우저 프레임/장치 수에 영향을 받지 않는 게임 규칙.
- 대안 A: Phaser Arcade Physics와 Scene update에 직접 규칙 작성. 기본 충돌 빠르게 사용 가능하지만 다수 근접 물체의 분리 비용/안정성, headless 단위 테스트 및 엔진 교체 어려움.
- 대안 B: Matter rigid body. 복잡한 물리/형상에 유용하지만 우리 초기 원형 충돌·추적 게임에 불필요한 복잡성.
- 대안 C: 순수 TS World, 60Hz fixed-step, uniform grid + 원/연속 충돌, event queue. 선택. 화면 엔진은 read-only snapshot 렌더. ECS 전면 도입 대신 데이터+system 함수. seeded RNG 및 ID 순서.
- 득실: 테스트·튜닝/교체 유연성, 일관된 판정과 pause, 후보 제한. 단 직접 충돌 수학/시간·순서·pool reset을 시험해야 하고 밀집 최악의 경우 O(N×M) 후보가 발생 가능. 결정론은 동일 런타임·동일 tick/input/seed의 검증 범위. GPU 최적화/프레임 드랍 해결이 자동이 아님.
- 재검토: profiling에서 특정 시스템이 normal sim p95 5ms 목표를 넘을 때 후보 개선→할당 절감→data-oriented 구조 순서로 검증. 복잡한 벽/rigid body가 기획에 추가되면 별개 adapter/충돌 모듈 검토. 모바일 성능 요구가 생기면 별도 기준.
- 근거: [Phaser v3.90 Arcade Physics](https://docs.phaser.io/api-documentation/3.90.0/class/physics-arcade-arcadephysics), [MDN requestAnimationFrame](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame), [공개 코드 분석](../research/technical-analysis.md). 상세 [simulation](../architecture/02-game-simulation.md), [performance](../architecture/04-performance.md).
