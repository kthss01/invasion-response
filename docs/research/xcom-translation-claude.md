# XCOM 게임성 → 뱀서류 변환 조사 (Claude, 2026-12-18)

> 상태: **조사·제안 문서 (미확정)**. 기획 확정 문서가 아니다. ChatGPT 쪽 XCOM 조사 결과가 올라오면 함께 비교해 기획(docs/design)에서 확정한다.
> **확정 문서와의 관계 (9d5c94e 확인 후 추가)**: 사용자 결정 [외계인 침공 / 2D 뱀서류](../decisions/2026-12-18-alien-invasion-2d.md)와 [테마 기획](../design/01-alien-invasion-2d.md)이 우선한다. 현재 단계는 [테마 적용](../tasks/02-alien-invasion-2d-theme.md)(규칙 변경 없음)이며, 기획 문서는 이번 단계에서 분대 지휘·기지 건설·턴제를 제외했다. 따라서 이 문서의 분대·확률 카드·후송 탈출·엄폐 제안은 **테마 적용 이후의 확장 후보**이고, 기획 4절 "확장 우선순위"(병과 3종, 원거리 외계인, 연구 해금)와 비교해 사용자가 고른다. 겹치는 부분: 병과 3종 ≈ 3절 분대원 종류, 연구 해금 ≈ 2절 6번, 원거리 외계인 ≈ 4절 E2의 전제.
> 표시 규칙은 [reference-analysis.md](reference-analysis.md)를 따른다: **[1차]** 제작자 발언·공식 자료, **[2차]** 리뷰·제3자 분석, **[추정]** 가설, **[제안]** 우리 프로젝트 설계안.

## 0. 전제와 IP 주의

- XCOM은 Firaxis/2K의 IP다. README·WORKFLOW 규칙대로 **이름(XCOM, 섹토이드, 어벤저 등)·캐릭터·아트·음악·UI 디자인은 쓰지 않는다.** 가져오는 것은 시스템과 감각(게임성)뿐이다.
- 테마는 "외계 위협에 맞서는 소규모 비밀 대응 조직" 같은 일반 장르 설정으로 두고, 조직명·적 이름·세계관은 자체 제작한다.
- 지금 코드(v0.1.0)는 테마가 없는 상태이므로, 이 문서는 "v0.1 루프 위에 무엇을 얹을지"를 다룬다.

## 1. XCOM다움을 만드는 요소

| # | 요소 | 근거 | 플레이어가 느끼는 것 |
|---|---|---|---|
| 1 | **소수 분대 + 영구 사망** | [1차] 수석 디자이너 Jake Solomon은 영구 사망을 필수 메커니즘으로 꼽았고, 병사가 죽어도 플레이어가 화나지 않고 보내줄 수 있게 하는 것이 설계 과제라고 했다 ([Escapist](https://www.escapistmagazine.com/xcom-enemy-unknown-has-permadeath-for-a-reason/), [GamesBeat](https://gamesbeat.com/?p=36327)). 후속작에서는 병사 간 유대(bond)로 확장했다 ([Wikipedia](https://en.wikipedia.org/wiki/Jake_Solomon)). | 직접 키운 대원에 대한 애착과 잃을 때의 상실감 |
| 2 | **확률을 보고 감수하는 결정** | [1차] Solomon은 "85%를 보면 15% 실패로 읽지 않는다"며 무작위성이 가장 중요한 순간을 만든다고 설명했다 ([Game Developer](https://www.gamedeveloper.com/design/jake-solomon-explains-the-careful-use-of-randomness-in-i-xcom-2-i-)). [2차] 실제 시리즈는 난이도에 따라 플레이어에게 유리하게 확률을 보정한다는 분석이 있다 ([PC Gamer](https://www.pcgamer.com/the-gollop-chamber-the-good-the-bad-and-the-ugly-of-rng)). | "해볼 만한 도박"의 긴장, 성공 시 쾌감 |
| 3 | **엄폐·측면·위치 선정** | [2차] 전투의 기본 단위가 엄폐 위치 선택과 측면 공격이라는 분석 ([Unity 토론](https://discussions.unity.com/t/breaking-down-xcoms-tactical-combat/657935)) | 어디에 서느냐가 생사를 가른다 |
| 4 | **시스템과의 경주 (둠 클락)** | [2차] XCOM 2의 Avatar 프로젝트 진행 막대는 캠페인 전체의 압박 장치이고, 개발진은 "시스템을 상대로 하는 협력 보드게임"에 비유했다 ([Game Informer](https://gameinformer.com/games/xcom_2/b/pc/archive/2015/12/10/xcom-2s-board-game-influences-and-the-race-against-the-alien-clock)). | 모든 걸 할 수 없고 우선순위를 골라야 한다 |
| 5 | **미션 타이머로 수비적 플레이 방지** | [2차] 은신으로 얻는 첫 교전 우위를 타이머가 상쇄해 플레이어를 앞으로 밀어낸다 ([Game Developer 분석](https://www.gamedeveloper.com/design/a-deep-dive-into-xcom-and-xcom-2), [PCGamesN](https://www.pcgamesn.com/xcom-2/xcom-2-out-of-concealment-mission-timers-bugs-and-why-the-percentages-arent-lying-to-you)). 평가는 호불호가 갈린다. | 머뭇거릴 수 없는 압박 |
| 6 | **기지 운영·연구·자원 배분** | [2차] 전략층(기지 건설·연구·작전 선택)과 전술층의 2층 구조가 시리즈의 기본 틀 ([PC Gamer](https://www.pcgamer.com/uk/everything-you-need-to-know-about-xcom-enemy-unknown/)) | 전투 사이에도 결정이 이어진다 |
| 7 | **미지의 적을 알아가기** | [추정] 새 적과의 첫 조우 연출, 처치·회수 후 연구로 약점과 장비가 열리는 흐름 | 공포 → 이해 → 극복 |
| 8 | **은신 매복으로 여는 첫 교전** | [2차] 각 미션의 첫 교전에서만 유효한 은신 시작 ([PCGamesN](https://www.pcgamesn.com/xcom-2/how-concealment-works-in-xcom-2)) | 준비한 한 수를 터뜨리는 쾌감 |

**[추정] 핵심 요약**: XCOM의 재미는 "소중한 것을 걸고 확률과 위치를 읽어 결정하고, 그 결과를 영구적으로 떠안는 것"이다. 뱀서류의 재미(자동 공격·성장 폭발·군중 처리)와 가장 충돌하는 지점은 **턴제 정밀성(3번 엄폐, 2번 명중률)**이다. Solomon 본인도 "영구 사망이면 턴제여야 한다"고 말했다 ([Escapist](https://www.escapistmagazine.com/xcom-enemy-unknown-has-permadeath-for-a-reason/)). 즉 실시간 뱀서류에서 대원을 잃게 하려면 **플레이어가 막을 수 있었다고 납득할 장치**가 꼭 필요하다.

## 2. 뱀서류 변환 매핑 [제안]

| XCOM 요소 | 뱀서류 해석안 | 구현 비용 | 추천 |
|---|---|---|---|
| 1 분대 + 영구 사망 | 지휘관(플레이어) 1명 + 분대원이 따라오며 자동 사격. 분대원은 쓰러지면 "부상" 상태가 되고 제한 시간 안에 지휘관이 곁에 서 있으면 구조, 실패하면 **전사**(캠페인에서 영구 제거) | 중 | ★★★ 핵심 |
| 2 확률 결정 | 매 사격 명중률은 실시간에선 노이즈가 되므로 쓰지 않는다. 대신 **레벨업·보급 카드에 확률을 노출**("실험 장비: 75% Lv+2 / 25% 오작동") → 확률을 보고 고르는 순간을 만든다. 확률 보정은 플레이어에게 유리하게, 공개 규칙으로 | 낮음 | ★★ |
| 3 엄폐 | 4절 참고. **보류** | 중~높음 | 보류 |
| 4 둠 클락 | 캠페인 단위 "위협 진행도". 작전을 건너뛰거나 실패하면 오르고, 가득 차면 최종 작전 강제 | 중 (메타층 필요) | ★★ v0.3 |
| 5 미션 타이머 | 현재 6분 제한·보스 5분과 같은 구조. **"생존 후 탈출(후송 지점까지 이동)"**로 바꾸면 XCOM의 후송 감각이 산다 | 낮음 | ★★★ |
| 6 기지·연구 | 작전 사이 화면: 보급 물자로 연구(무기 해금), 분대원 진급·회복 대기 | 중~높음 | ★★ v0.3 |
| 7 미지의 적 | 새 적 종류 첫 조우 시 짧은 정보 연출 + 일정 수 처치하면 "분석 완료"(해당 적 피해 +%) | 낮음 | ★★ |
| 8 은신 매복 | 작전 시작 몇 초간 적이 플레이어를 못 알아챔 → 첫 일제 사격 피해 보너스 | 낮음 | ★ |

## 3. 분대 구조 — SC Survivors 참고

- [2차] SC Survivors(비공식 스타크래프트 팬게임)는 제한 시간 생존 전 기지에서 자원으로 병력을 고르는 흐름으로 소개된다 ([MINIGAME](https://minigame.kr/games/sc-survivors), 상세는 [reference-analysis.md](reference-analysis.md) 2절). 사용자 관찰: **영웅 1명에 병력이 추가 합류하는 구조**.
- 이 구조는 XCOM의 "분대"와 뱀서류의 "빌드 성장"을 잇는 다리로 가장 자연스럽다. 차이점은 XCOM은 **대원을 잃는 것**이 핵심이라는 점이다.

| 안 | 구조 | 장점 | 단점 |
|---|---|---|---|
| A. 합류형 | 작전 중 레벨업 카드로 분대원이 합류(무기 대신 "대원" 카드). 대원은 대열을 지어 따라오며 자기 무기로 자동 공격 | SC Survivors와 같은 성장감, 현재 무기 슬롯 구조에 얹기 쉬움 | 런이 끝나면 사라지면 애착이 안 생김 |
| B. 출격 편성형 | 작전 전 명단에서 3~4명을 골라 출격. 작전 중엔 대원 강화 카드 | XCOM의 출격 준비 감각, 영구 사망과 바로 연결 | 메타(저장)층 필요, 첫 진입 장벽 |
| C. 혼합 (추천) | 출격 편성 2명 + 작전 중 현지 합류 대원(임시). 살아서 탈출한 임시 대원은 명단에 등록 | 애착(편성 대원)과 성장감(합류) 둘 다, "구조해서 데려온 대원"이라는 이야기 | 규칙이 가장 많음 |

**대원 사망이 납득되게 하는 장치 [제안]**: ① 대원 HP를 HUD에 항상 표시, ② 쓰러지면 구조 원형 게이지(지휘관이 범위 안에 있어야 진행), ③ 구조 실패 시 짧은 전사 연출과 결과 화면 추모 줄. 실시간이라 막을 수 없던 죽음이 되지 않도록 **"쓰러짐 → 구조 기회"의 2단계**를 반드시 둔다.

## 4. 엄폐 — 실시간 대안 (보류, 추가 검토 필요)

사용자 의견: "엄폐 쪽은 좀 더 고민해봐야 한다." 실시간 군중전에서 엄폐는 ① 이동을 멈추게 해 뱀서의 "계속 움직이는" 재미와 충돌하고, ② 지형 충돌이 필요해 현재 무한 평지 구조를 바꿔야 한다. 그래서 아래 안을 **확정하지 않고** 나열한다.

| 안 | 내용 | 장점 | 단점 / 기술 영향 |
|---|---|---|---|
| E1. 엄폐 없음 | XCOM다움은 분대·확률·둠 클락으로 내고 엄폐는 포기 | 비용 0, 뱀서 재미 유지 | XCOM 정체성 한 축이 빠짐 |
| E2. 엄폐 구역(장판) | 맵에 엄폐 지대를 배치. 안에 있으면 받는 원거리 피해 감소, 근접 적은 그대로 | 이동 흐름을 크게 막지 않음, 충돌 불필요 | 원거리 적이 있어야 의미가 있음 (현재 적은 전부 근접) |
| E3. 배치형 엄폐 | 스킬로 방벽을 설치. 적 이동을 막고 일정 피해 후 파괴 | 위치 선정 결정이 생김, "부서지는 엄폐" | 적-장애물 충돌 필요 → 시뮬레이션 구조 변경 |
| E4. 정지 = 엄폐 | 멈춰 있으면 방어 자세(피해 감소), 움직이면 해제 | 구현 쉬움, 멈출지 말지 결정 | 뱀서 기본기(계속 이동)와 정면 충돌 |
| E5. 측면 = 약점 노출 | 엄폐 대신 "방향성": 적에게 측면·후방을 맞으면 피해 증가, 정면은 감소. 대원 대열이 방향을 정함 | XCOM의 "측면" 감각을 실시간으로 | 판정이 안 보이면 억울함, 시각화 필수 |

**[추정] 의견**: E2(엄폐 구역) + 원거리 적 추가 조합이 비용 대비 가장 XCOM답고 실시간과 덜 충돌한다. E3은 재미있지만 적-장애물 충돌이 **기술 구조 변경**이므로 아키텍처 결정(ADR) 후에만 착수한다.

## 5. 런(작전)과 캠페인 구조 [제안]

```
캠페인 ─┬─ 작전 1 (뱀서 런, 3~6분) → 탈출 성공/실패 → 보상·전사자 기록
        ├─ 기지 화면: 연구, 대원 진급·회복, 다음 작전 선택(위협 진행도 증감)
        ├─ 작전 2 ...
        └─ 위협 진행도 가득 → 최종 작전 (보스)
```

- v0.2 범위 추천: **작전 1판 단위**에서 XCOM 감각을 먼저 검증한다 — 분대원(안 A), 쓰러짐/구조/전사, 후송 지점 탈출, 확률 카드, 새 적 분석. 저장·기지·캠페인(v0.3)은 그 재미가 확인된 다음에.
- 캠페인을 하려면 localStorage 저장이 필요하다. ADR-003의 저장 범위 확인이 필요하다.

## 6. 현재 코드(v0.1.0)와의 연결

| 제안 | 바꿀 곳 | 비고 |
|---|---|---|
| 분대원 | `simulation/state.ts`에 `squad` 배열, 새 `simulation/squad.ts`(대열 추종, 자동 사격, 쓰러짐·구조), `combat.ts`의 접촉 피해 대상 확장 | 무기 로직(`weapons.ts`)을 대원 사격에 재사용 가능 |
| 대원 카드 | `progression.ts`의 `ALL_UPGRADES`에 대원 종류 추가 | 기존 3택 UI 그대로 |
| 확률 카드 | 업그레이드 정의에 `chance` 필드, 결과는 시드 RNG로 | 결정성·테스트 유지 |
| 후송 탈출 | `boss.ts`의 `checkOutcome`에 "탈출 지점 도달" 승리 조건 추가 | 기존 시간 승리 대체 여부는 기획 결정 |
| 원거리 적 | `enemies.ts`에 적 투사체 | E2 엄폐를 하려면 필수 |
| 엄폐 구역 | 맵 오브젝트(정적 원/사각형) + 판정 | 충돌 없는 판정만이면 구조 변경 없음 |
| 테마·이름 | `content/content.ts`, `content/balance.ts`, 렌더러 도형 | 데이터만 교체 |

## 7. 결정이 필요한 것

1. 분대 구조 A / B / C 중 무엇으로 시작할지 (추천: v0.2는 A, 이후 C)
2. 엄폐: E1~E5 중 방향 (보류 중, 사용자 추가 검토)
3. 승리 조건: 시간 생존 유지 vs 후송 지점 탈출
4. 캠페인·저장을 v0.2에 넣을지, v0.3으로 미룰지
5. 조직·적·세계관 이름 (자체 제작)

## 참고 자료

- [Escapist — XCOM: Enemy Unknown has permadeath for a reason](https://www.escapistmagazine.com/xcom-enemy-unknown-has-permadeath-for-a-reason/)
- [GamesBeat — XCOM: Enemy Unknown](https://gamesbeat.com/?p=36327)
- [Wikipedia — Jake Solomon](https://en.wikipedia.org/wiki/Jake_Solomon)
- [Game Developer — Jake Solomon explains the careful use of randomness in XCOM 2](https://www.gamedeveloper.com/design/jake-solomon-explains-the-careful-use-of-randomness-in-i-xcom-2-i-)
- [Game Developer — A Deep Dive Into XCOM and XCOM 2](https://www.gamedeveloper.com/design/a-deep-dive-into-xcom-and-xcom-2)
- [Game Informer — XCOM 2's board game influences and the race against the alien clock](https://gameinformer.com/games/xcom_2/b/pc/archive/2015/12/10/xcom-2s-board-game-influences-and-the-race-against-the-alien-clock)
- [PCGamesN — concealment, mission timers, percentages](https://www.pcgamesn.com/xcom-2/xcom-2-out-of-concealment-mission-timers-bugs-and-why-the-percentages-arent-lying-to-you)
- [PCGamesN — How concealment works in XCOM 2](https://www.pcgamesn.com/xcom-2/how-concealment-works-in-xcom-2)
- [PC Gamer — The Gollop Chamber: RNG](https://www.pcgamer.com/the-gollop-chamber-the-good-the-bad-and-the-ugly-of-rng)
- [PC Gamer — Everything you need to know about XCOM: Enemy Unknown](https://www.pcgamer.com/uk/everything-you-need-to-know-about-xcom-enemy-unknown/)
- [Unity Discussions — Breaking down XCOM's Tactical Combat](https://discussions.unity.com/t/breaking-down-xcoms-tactical-combat/657935)
- [MINIGAME — SC Survivors](https://minigame.kr/games/sc-survivors)
