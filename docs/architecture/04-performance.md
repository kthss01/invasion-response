# 04. 성능 및 검증 기준

## 현실적인 목표
기획 가안 일반 적 250 + 보스 1을 v0.1 기본 실플레이 기준으로 삼는다. 확장성을 검증하되 1,000마리 동시 처리 자체가 MVP 출시 조건은 아니다. 아래 수치는 **목표이며 실측 결과가 아니다**. 실제 기기/해상도/브라우저·renderer·seed·빌드·commit을 기록하여 비교한다.

| 시나리오 | 동시 개체(고정 부하) | 목표 (60초 측정, 10초 warmup 후) |
|---|---|---|
| Normal (출시 게이트) | 적 250+보스1 / 투사체 100 / XP 250 | Canvas 2D, 1280×720 논리, 일반 PC에서 60fps 목표, p95 프레임 간격 ≤ 20ms, p95 simulation tick ≤ 5ms, dropped simulation ticks ≤1% |
| Stress (튜닝 지표) | 적 500 / 투사체 200 / XP 500 | p95 frame ≤33.3ms, sim tick p95 ≤10ms 목표, 정상 종료/누수 없음 |
| Expansion (진단) | 적 1000 / 투사체 500 / XP 1000 | 결과 기록, 상한/병목 파악. 목표 30fps, v0.1 필수 아님 |
| Low quality | Normal과 동일 데이터, DPR cap 및 최소 시각 품질 | 저사양 p95 frame ≤33.3ms 목표; 기능 동일 |

기준 장비: 개발자의 실제 PC 1대(예: CPU/램/GPU/OS 및 60Hz 디스플레이 기록) + 가능하면 저사양 1대, Chrome/Edge 최신 안정판/Firefox 스모크. 기기 미지정이므로 성능 목표 충족 여부는 T4 측정까지 보류. 자동 CI에서는 절대 시간 성능을 강제하지 않고 엔티티 cap, reset, tick count, 충돌 후보 회귀 검사; 사람 검증은 normal 실제 런과 stress harness로 수행. Canvas 목표 미달은 실제 원인·지원 정책 결정 후 출시 판단.

## 최적화 원칙
1. 기본 구조: 무거운 물리 rigid body/충돌체 없이 논리 원·공간 해시. 적-적 전체 쌍 처리 배제, active entity만 tick. 타겟 질의를 무기의 발사 시점에만 수행. 스폰 cap, 안전한 실패, 동시 투사체/드롭 수 계측.
2. 저장 가능한 풀: Projectile/Enemy/Pickup과 렌더 리소스 캐시 분리; 초기 사전 할당은 normal 기준, 부족하면 타입별 문서화된 상한·워터마크까지 단계 확장. 공격/적/XP 같은 게임 규칙 객체는 임의 탈락시키지 않음: cap에 걸릴 수 있는 게임 스폰은 기획 승인 정책으로 skip/merge, 시각 효과는 과감히 생략. pool reset 모든 필드/이벤트/시각 상태 포함, ID 재사용 금지. active list 또는 swap-remove; 순서 민감 판정은 ID sort.
3. Canvas: 같은 스타일/이미지를 배치해 state 변경 최소화, 원/도형 사전 렌더·ImageBitmap/오프스크린 캐시(필요 시), 불필요한 save/restore·텍스트 반복·필터/그림자 금지. 향후 WebGL이면 atlas/batching 적용. 월드 내 빈 화면은 cull하여 draw 생략(시뮬레이션은 유지), camera와 viewport 기반. HUD는 숫자가 바뀔 때/최대 10Hz(위험 이벤트는 즉시). VFX/particle/audio 동시 수 상한, 해상도/효과를 조절(게임 규칙 불변).
4. GC: loop 내부 불필요한 객체/배열 생성, map/filter 중첩 지양; scratch list/Map entry 재사용. 미리 정의된 stat snapshot, hash bucket 재사용, per-entity DOM 금지. 최적화는 측정 기반; 복잡한 typed arrays, worker, WebGPU는 profiler에 근거가 있을 때만.
5. 과부하: low quality로 효과·damage number·배경 디테일만 축소, 적/피해/시간/XP 등 게임 규칙을 무음으로 변경 금지. fixed step 5 제한; dropped tick 집계, 지속 부하 경고. 명시된 hard cap 이외 개체 강제 삭제 금지. 게임플레이 cap 변경은 밸런스 승인.
6. XP 축적 심각 시 같은 근접 셀 내 서버 없는 합산(총 XP 보존 및 수거 반지름/위치 정책 승인) 검토. MVP에서 데이터 검증으로 일정 동안의 최대 스폰/드롭 수를 산출하고 6분 런의 최악 조건을 수용. 타격 이력은 공격 종료 또는 대상 제거 시 정리하여 누수 금지.

## 재현 가능한 측정 명세
- dev 전용 stress harness: seed 입력, 각 시나리오 fixture, 10초 warmup + 60초 기록; 부하 고정(테스트 중 제거된 개체 재생성, 별도 fixture), 카메라와 실제 렌더러·충돌 업데이트 포함. 실제 런은 별도 측정. 프로덕션 기본 빌드에 치트/디버그 조작 노출 금지.
- performance.now()로 frame delta, simulation 전체/각 system, renderer sync, HUD 비용의 p50/p95/p99, frame count, steps, droppedTicks, active entity high-water, broad/narrow candidate counts, draw calls/캐시 수, JS heap(브라우저 기능 지원 시)을 기록. JSON/CSV 결과 + 장비와 commit을 작업 일지에 남긴다.
- 5회 재시작 반복(새 RunController/장면), 노출된 listener 수·렌더 캐시 수·entity registry가 정상 초기화되며 지속 증가하지 않는지 확인. 메모리 heap도 수동 DevTools에서 GC 후 비교하되 브라우저 GC 비결정성 고려.
- 30/60/120Hz 렌더 시뮬레이션 스케줄에서 동일 입력/tick 수/seed 결과 단위 테스트(동일 JS 런타임 기준; 브라우저 간 비트 단위 결정론 보장하지 않음).
- 병목 분석 순서: DevTools Performance → sim vs render → 후보 수/셀 크기(32,64,128 비교) → draw/GC → 필요 시 데이터 구조 변경. 변경 전/후 같은 fixture와 기기 비교.

## 첫 사용 끊김 (2026-12-24)

자바스크립트는 쉬고 있는데 화면이 0.1~0.3초 멈추는 끊김이 있다. 브라우저가 어떤 그리기 방식을 처음 만나 GPU 셰이더를 컴파일하는 시간이다. 프로파일러의 자바스크립트 기록에는 나오지 않고, 추적의 `gpu` 분류에서 `RasterDecoderImpl::DoEndRasterCHROMIUM::Flush`가 길게 나온다.

새 브라우저에서 명령을 하나씩 재면 이렇다.

| 방식 | 처음 한 번의 비용 |
|---|---|
| 단색 사각형·원·다각형·획, 그림 붙이기 | 0~2ms |
| 그라데이션 (선형·방사) | 조합마다 90~260ms |

그라데이션은 도형 종류(사각형, 원, 다각형, 부채꼴, 획)마다, `globalAlpha`가 1인지 아닌지마다, 방사 그라데이션의 안쪽 반지름이 0인지 아닌지마다 따로 컴파일한다. 색, 굵기, 색 단계 수, 자르기, 확대는 상관없다.

결과는 브라우저가 디스크에 저장한다. 그래서 같은 브라우저에서 다시 켜면 생기지 않고, 새 프로필을 쓰는 자동 측정에서는 매번 생긴다.

규칙:

- 전투 중에 처음 나오는 그림에는 새 그라데이션 조합을 쓰지 않는 편이 가장 싸다. 써야 하면 `src/presentation/shaderWarmup.ts`의 `STEPS`에 더한다. 게임을 켠 직후 한 프레임에 하나씩 거의 투명하게 그려 둔다.
- 확인: `node scripts/perf-hitch.mjs hitch <E2E 빌드 URL>?campaign`. "출격 후"에 "캔버스"가 나오면 빠진 조합이 있다.
- HUD 등 DOM도 같다. 대원 능력 아이콘의 원뿔 그라데이션(`squadBar.css`의 `.sb-ab`)은 `warmUpHudShader`가 준비한다. `opacity`로 숨기거나, 둥근 모서리나 그림자를 빼면 다른 셰이더가 되어 소용이 없다. 확인 결과의 "화면 요소"가 여기에 해당한다.
- 전투 중에 바뀌는 HUD에는 `filter`, `opacity` 연출, `transform` 확대 연출, 흐린 그림자, 비스듬히 돌린 요소를 쓰지 않는다. 처음 나올 때 화면 합성 단계가 30~60ms 멈추고, 미리 그려 두어도 막지 못했다. 어두운 그림은 `src/presentation/hud/bakedTones.ts`로 미리 굽고, 번쩍임은 배경색과 테두리로 낸다. 확인: `node scripts/hud-hitch.mjs <E2E 빌드 URL>`
- 지상 전투만 다룬다. 공중전과 기지 화면의 그라데이션은 재지 않았다.
