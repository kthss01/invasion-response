# Claude Code — 분대 시스템 구현 (병렬 세션 분할)

- 기준: [결정](../decisions/2026-12-18-squad-system.md) → [설계](../design/02-squad-system.md) → 공통 계약 `src/squad/contract.ts`
- 원칙: XCOM: Enemy Unknown의 구조를 참고하되 원작 이름·아트·UI는 쓰지 않는다. 수치와 명칭은 `[잠정]`. 비주얼은 현재 픽셀 스타일을 유지한다.
- 세 작업은 **공통 계약을 기준으로 동시에** 진행한다. 계약을 바꿔야 하면 작업 일지에 근거를 남기고, 다른 두 세션에 알린다.

## 작업 A — 분대 시뮬레이션 (세션: chapter-system)

소유: `src/simulation/*`, `src/content/balance.ts`, `src/content/chapters.ts`, `src/content/validate.ts`, `src/app/app.ts`, `src/presentation/objectiveView.ts`·`objectiveText.ts`, `src/content/campaignText.ts`, `tests/` 중 시뮬레이션 테스트, `tools/*`, `scripts/e2e-chapters.mjs`, `scripts/fullrun.mjs`

1. 단일 플레이어 → 분대(1~6명): `createRunState(seed, balance, launch?: RunLaunch)`. 대형 이동, 대원별 HP·충돌, 적은 가장 가까운 활동 중 대원을 노림, 공용 XP 수집
2. 병과 무기 4종 + 신병 소총, 무기 단계 3개(재래식, 레이저, 펄스)에 따른 수치. **조준 능력치에 따른 흩어짐**(시드 RNG)
3. 쓰러짐(출혈 시간) → 업기(업은 대원은 사격 불가, 분대 감속) → 후송 지점 탈출 / 남겨지면 전사 / 전멸 시 실패. 철수(조기 탈출)
4. 미션 종류: `SUPPORTED_MISSION_KINDS`(회수, 포획, 섬멸)를 목표 → 탈출 구조로. 기존 챕터 1~3을 스토리 미션으로 연결. 위협도를 스폰 강도에 반영
5. ~~런 내 레벨업 카드: 분대 공용, 출격 병과 전용, 장치형(드론, 충격파)~~ → **결정 26~28로 대체** (2026-12-19): 지상 작전의 경험치 보석·레벨업·카드를 없애고 처치 전리품 드롭·줍기·회수(RunLoot)로 바꾼다. 장치(드론·충격파)는 끄고 코드는 남긴다(소형 장비 후보), 분대 화력 단계는 기본값 고정. 카드 화면 코드는 공중전용으로 남긴다.
6. 런 종료 시 `MissionReport` 생성
7. (마지막) 통합: `app.ts`에서 타이틀 → 기지(작업 C 화면) → 출격 → 런 → 디브리핑 → 메타 반영(작업 B) → 기지. smoke와 e2e를 새 흐름에 맞춘다(검증을 약화하지 않는다)
- v0.1 챕터 1 상태 해시 동치성은 결정에 따라 폐기하고, 새 기준값과 근거를 작업 일지에 남긴다.

## 작업 B — 기지·미션·저장 메타 (새 세션)

소유: `src/meta/*`(신규), `src/content/classes.ts`·`items.ts`·`research.ts`·`missions.ts`·`names.ts`(신규), `tests/meta*.test.ts`

1. 캠페인 상태: 자원, 명단(`SoldierRecord[]`), 추모 명단, 재고, 연구 진행, 분대 크기(4 → 5 → 6), 위협도, 스토리 진행, 미션 목록
2. 신규 캠페인 생성(신병 6~8명, 자체 이름 생성), 신병 모집
3. 진급: 경험치 → 계급, **첫 진급 때 병과 무작위 배정(적은 병과에 가중)**, 계급마다 능력 2택 1, 조준 상승
4. 장비: 장착·해제 규칙(재고 수량, 병과 무기 종류), 제작(자원 소모), 연구(무기 단계·방어구·장비 해금)
5. 미션 목록 생성: 스토리 미션 + 일반 미션 2~3개(`SUPPORTED_MISSION_KINDS` 안에서), 하나를 고르면 나머지는 사라지고 위협도 상승
6. `applyMissionReport(campaign, report)`: 생존 대원 경험치·처치·작전 수, 부상 기간, **전사 → 명단 삭제(경험치·계급 소실) + 추모 등록 + 장비 분실**, 보상 자원, 부상 회복 진행
7. 저장: LocalStorage 어댑터(DOM 접근은 어댑터 한 곳), `schemaVersion`, 마이그레이션 자리, 손상·미래 버전 안전 처리(ADR-003)
8. 모든 규칙에 단위 테스트, 결정성(시드)

## 작업 C — 기지 화면과 분대 그래픽 (세션: alien-theme-dev)

소유: `src/presentation/renderer.ts`·`shapes.ts`·`sprites.ts`·`ui.ts`, `src/presentation/base/*`(신규), `src/content/visuals.ts`·`content.ts`, `src/style.css`, `public/assets/*`

1. 기지 화면(DOM): 허브, 작전실(미션 목록), 병영(명단, 대원 상세, 진급 능력 선택, 신병 모집, 추모 명단), 정비소, 연구실, 훈련 시설(분대 확장), 출격 준비(슬롯 4~6, 장비 교체). 작업 B가 끝나기 전에는 계약 타입으로 만든 목업 캠페인으로 개발하고, 화면은 순수한 "상태 → DOM" 함수와 콜백으로 둔다
2. 그래픽: 병과 5종(신병 포함) 대원 스프라이트, 무기 단계 3개의 총구·탄 표현, 쓰러짐·출혈 시간·업기 표시, 후송 지점, 대원별 HP 막대
3. 시작 무기 표시명을 "재래식 소총"으로, "펄스 소총"은 3단계 이름으로
4. 현재 픽셀 스타일 유지. XCOM 느낌 디자인은 후속 단계

## 공통

- 기능 단위로: `npm run check` → 커밋(한국어) → `git fetch && git rebase origin/main` → `git push origin HEAD:main`. 강제 푸시 금지
- 남의 소유 파일은 연결용 한두 줄 외에는 수정하지 않는다
- 작업 일지 `docs/worklogs/`에 결정·검증·미완료를 남긴다
