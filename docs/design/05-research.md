# 연구 시스템 설계 — XCOM: Enemy Unknown 연구·제작 분석의 2D 변환

- 작성: Claude(연구 설계 세션), 2026-12-18. 개정: 같은 날, 적 설계 03의 안정 ID·전략층 설계 04의 시설·부품 ID·사용자 결정 18·20·21에 맞춤(끝의 개정 기록)
- 상태: **사용자 확정 요구사항**([분대 시스템 결정](../decisions/2026-12-18-squad-system.md) 17·20·21번) + 그 밖의 세부는 **제안(잠정)**. 수치와 명칭은 모두 `[잠정]`이다.
- 관련: [분대 시스템 설계](02-squad-system.md), [적 설계](03-enemies.md), [전략층 설계](04-strategy-layer.md), [제작 설계](06-engineering.md)(결정 18), [스토리 7챕터 결정](../decisions/2026-12-18-campaign-7-chapters.md), [스토리 아크 제안](../research/story-arc-proposal-claude.md), 공통 계약 [`src/squad/contract.ts`](../../src/squad/contract.ts)
- 소유 구분: **연구 ID·연구 진행 규칙·연구 속도 공식·스토리 관문 연구(G1~G6)·재료 키**는 이 문서가 정한다(04 문서 2.2·2.4·5.2가 이 문서를 따른다). **적 ID**는 [03 문서](03-enemies.md) 3.0의 안정 ID를, **시설·요격기 부품 ID와 전략층 사건(공중전, 시설 건설, 시간)** 은 [04 문서](04-strategy-layer.md)를, **제작·개량 공방의 실행 규칙(기술자, 비용, 기간)** 은 06 문서를 따른다.

**출처 표기**: `[1차]` 개발사·공식 자료, `[2차]` 팬 위키·공략, `[추정]` 출처로 확인하지 못한 기억이나 추론, `[제안]` 원작에 없는 우리 설계. 이번 조사에서는 공식 자료에 닿지 못해 원작 근거는 모두 `[2차]` 또는 `[추정]`이다. 팬 자료는 판본(기본판/Enemy Within)과 난이도에 따라 수치가 다르다.

## 0. 사용자 확정 요구사항

| # | 요구사항 (사용자 발언 기준) | 이 문서의 절 |
|---|---|---|
| Q1 | "연구 시스템도 엑스컴처럼 넣어줘" (결정 17) | 전체 |
| Q2 | 과학자와 연구 시설이 연구 속도를 정한다 | 3 |
| Q3 | 노획물·외계 시체·포로로 연구(해부, 심문, 기술 분석)를 연다 | 4, 6 |
| Q4 | 연구가 장비 제작·시설·다음 스토리를 연다 | 4.5, 4.6, 5 |
| Q5 | 무기 단계 재래식 → 레이저 → 펄스, 펄스는 노획 무기 필요 | 4.3, 7.2 |
| Q6 | **폭발 처치는 원작대로 무기 파편만 파괴**, 유해와 다른 자원은 남는다 (결정 20) | 7.1 |
| Q7 | 총기는 연사, 한 발 피해는 낮고 탄이 퍼지며 퍼짐은 조준으로 줄어든다 (결정 21, 02 문서 3.4) | 5.2, 7.2, 7.4 |
| Q8 | 적을 처치하면 연구·제작 재료가 떨어지고, **성공하면 현장 전리품을 모두 회수**, 철수하면 주운 것만 가져온다 (결정 27, 02 문서 4.2). 런 안 레벨업은 없다 (결정 26) | 7.1, 7.2 |
| Q9 | 탄창과 장전: 무한 예비 탄, 무기별 탄창·장전 시간, 장전 개선 성장 요소 (결정 28, 02 문서 3.5) | 5.2, 7.4 |
| Q10 | 엑스컴 시스템은 사실상 다 적용하고, 전투만 뱀서 느낌 | 전체 |
| Q11 | 병과마다 총기 계열이 정해지고 계열 안에서 성격이 다른 총을 고른다. 모든 총은 무기 단계를 가진다 (결정 35, 02 문서 12.3). 병과 대표 무기는 결정 43(02 문서 12.7) | 4.3, 4.5, 6.2 |

## 1. 원작 분석 (XCOM: Enemy Unknown, 2012)

| 항목 | 원작 구조 | 근거 |
|---|---|---|
| 연구와 제작의 분리 | 연구는 **과학자**, 제작(Engineering)은 **기술자**가 맡는다. 제작은 연구(또는 개량 프로젝트)로 해금된 장비만 만들 수 있고, 처음부터 만들 수 있는 것은 의료 키트와 위성뿐이다 | [2차] [Engineering (EU2012)](https://new.ufopaedia.org/Engineering_(EU2012)), [GamesRadar 연구·제작 가이드](https://www.gamesradar.com/xcom-enemy-unknown-research-and-engineering-guide) |
| 진행 중 연구 | 한 번에 연구 하나를 진행한다. 진행 중인 연구는 언제든 바꿀 수 있고, **바꿔도 쌓인 진행도가 남는다** | [2차] [XCOM Wiki Research credits](https://xcom.fandom.com/wiki/Research_credits_(XCOM:_Enemy_Unknown)), [Gamepressure Research](https://www.gamepressure.com/xcomenemyunknown/research/z040ff) |
| 연구 시간 | 보통 며칠 단위. 과학자 1명이 하루 1포인트를 내고, 과학자가 5명에서 10명이 되면 연구 시간이 절반이 된다. 시작 과학자는 5명 | [2차] [UFOpaedia Research (EU2012)](https://www.ufopaedia.org/index.php/Research_(EU2012))(04 문서 조사 인용), [Gamepressure Research](https://www.gamepressure.com/xcomenemyunknown/research/z040ff) |
| 연구 시설 | 연구동 1개당 연구 속도 **+20%**, 연구동끼리 인접하면 인접마다 **+10%**. 보너스는 곱이 아니라 합산(예: 인접한 연구동 2개 = +50%). 연구동은 과학자 수 조건이 있다 | [2차] [UFOpaedia Laboratory (EU2012)](https://www.ufopaedia.org/index.php/Laboratory_(EU2012)), [미러](https://temp.ufopaedia.org/Laboratory_(EU2012)), [XCOM Wiki HQ](https://xcom.fandom.com/wiki/XCOM_Headquarters) |
| 연구 크레딧 | **산 채로 잡은 외계인을 심문**해서 얻는다. 크레딧 하나가 관련 연구·개량 프로젝트 시간을 **50%** 줄이고, 여러 개가 겹쳐 적용된다(예: 7일 → 크레딧 3개로 약 1.3일). 분야: 레이저 계열 무기, 상위 무기, 모든 무기, 방어구, 정신 능력, 모든 기술 등 | [2차] [XCOM Wiki Research credits](https://xcom.fandom.com/wiki/Research_credits_(XCOM:_Enemy_Unknown)), [SegmentNext 연구 가이드](https://segmentnext.com/xcom-enemy-unknown-research-guide-xenobiology-engineering-and-weapon-manufacturing) — 방어구 크레딧을 주는 적은 자료마다 다름 |
| 해부 | 적 종류마다 해부 연구가 있고, 해부가 **장비·요격기 부품·개량 프로젝트**를 연다. 예(일반화): 기본형 외계인 → 요격기 조준 보조 / 마른 침투형 → 의료 키트 개량(+50% 회복) / 부유형 → 요격기 회피 모듈 / 비행 기계 → 요격기 추적 모듈 / 근접 괴수 → 방어 장비 / 광폭형 → 전투 자극제 / 대형 로봇 → 건설 개량 | [2차] [GamesRadar](https://gamesradar.com/xcom-enemy-unknown-research-and-engineering-guide), [Gamepressure 기술 트리](https://www.gamepressure.com/xcomenemyunknown/tech-tree/zb423b) |
| 생포 | 생포에는 **전용 제압 장비**가 필요하고, 포로를 가두는 **수용 시설**이 있어야 심문할 수 있다. 수용 시설은 메인 스토리 진행의 필수 조건이다 | [2차] [Gamepressure Alien Invasion](https://gamepressure.com/xcomenemyunknown/alien-invasion/z04237), [XCOM Wiki Arc Thrower (Project)](https://xcom.fandom.com/wiki/Arc_Thrower_(Project)) |
| 생포와 노획 무기 | 제압해서 생포한 외계인은 파편을 주지 않는 대신 **들고 있던 무기를 온전히** 남긴다(노획 무기). 상위 무기 연구는 이 노획 무기가 필요하다 | [2차] [XCOM Wiki Weapon Fragments](https://xcom.fandom.com/wiki/Weapon_Fragments_(artifact)), [Steam 토론](https://steamcommunity.com/app/200510/discussions/0/846965056745514224), 02 문서 1절 |
| 폭발 처치 | 폭발 피해로 죽이면 **무기 파편이 파괴**된다. 시체와 로봇의 합금·희귀 원료는 남는다 | [2차] [Nexus Mods Explosive Damage](https://wiki.nexusmods.com/index.php/Explosive_Damage_-_XCOM:EU_2012) (기본 동작 서술) |
| 심문 후 포로 | 심문하면 포로는 소모된다 | [추정] 플레이 기억 |
| 개량 공방 (Foundry) | **기술자**로 돌리는 영구 개량 프로젝트. 시간이 걸리고, **여러 개를 동시에** 진행할 수 있다. 돈 + 재료(파편, 합금 등)를 쓴다. 개량 예(일반화): 의료 키트 개량, 조준경 개량, 탄약 절약, 전투 드론, 건설 개량. 연구 크레딧이 개량 시간도 줄인다 | [2차] [XCOM Wiki Foundry](https://xcom.fandom.com/wiki/Foundry), [미러](https://temp.ufopaedia.org/Foundry_(EU2012)), [Gamepressure 장비 제작·개량](https://www.gamepressure.com/xcomenemyunknown/production-and-improvement-of-equipment/ze4226) |
| 제작 비용 | 돈 + 합금·희귀 원료. 모든 장비는 **최소 기술자 수** 조건이 있다(예: 레이저 소총 12명, 최상위 저격총 25명). 기술자가 많을수록 비용이 줄지만 할인 상한이 있다 | [2차] [XCOM Wiki Engineering](https://xcom.fandom.com/wiki/Engineering), [Engineering (EU2012)](https://new.ufopaedia.org/Engineering_(EU2012)) — 판본마다 수치 다름 |
| 스토리 관문 | 우선 목표(priority objective) 사슬이 메인 이야기를 끌고 간다. 수용 시설 건설 → 제압 장비로 생포 → 심문 → 정찰선 지휘 개체 생포 → 그 개체의 조각 분석 → **기지 진입 열쇠 제작** → 외계 기지 공격 → 신호기 연구·통신 시설 건설 → 상위 비행체에서 장치 회수 → 특수 시설 건설 → 최종 작전. 연구, 제작, 시설 건설, 작전이 번갈아 나온다 | [2차] [GameRevolution 캠페인 공략](https://www.gamerevolution.com/?p=57647), [Gamepressure 메인 스토리](https://www.gamepressure.com/xcomenemyunknown/the-main-storyline/zf4236), [XCOM Wiki Alien Base Assault](https://xcom.fandom.com/wiki/Alien_Base_Assault), [Giant Bomb](https://giantbomb.com/wiki/Games/XCOM_Enemy_Unknown). 후반 세부 순서는 [추정] |

**재료 분류(원작)**: 적 시체, 무기 파편, 외계 합금, 희귀 연료, 비행체 부품(동력원, 비행 장치 등), 노획 무기, 산 포로, 스토리 장치. [2차] 위 자료 종합.

**핵심 감각 [추정]**: 연구는 "무엇을 먼저 알 것인가"의 선택이다. 전투에서 **어떻게 이겼는지**(폭발로 쓸어버렸는지, 위험을 감수하고 산 채로 잡았는지)가 연구 재료를 바꾸고, 연구가 다시 다음 전투의 장비와 이야기를 바꾼다. 우리도 이 순환을 지킨다.

## 2. 우리 구조 요약 (원작 → 2D 뱀서)

| 원작 구조 | 우리 구조 [잠정] | 비고 |
|---|---|---|
| 과학자 수 + 연구동 + 인접 보너스로 연구 속도 | 같다. 일일 연구량 공식(3.2) | 과학자·연구동 수는 전략층(04)이 관리 |
| 한 번에 연구 하나, 전환 시 진행 보존 | 같다 + **예약 대기열 3칸**[제안] | 대기열은 편의 기능 |
| 해부 (적 종류별) | 적 ID마다 해부 1개. **외계체 기록**(도감) + 장비·개량·요격기 부품 해금 + 전투 내 약점 표시[제안] | 적 ID는 03 문서 |
| 심문 (생포 → 크레딧·스토리) | 같다. 포로는 **업기**로 후송(02 문서 6절 재사용)[제안] | 격리 수용실 필요 |
| 기술 분석 (파편·합금·부품·노획 무기) | 같다. 무기 단계와 방어구, 요격기 기체·부품, 전략층 시설을 연다 | |
| 연구 크레딧 50% | 같다. 분야 6종(4.4) | |
| 개량 공방 (영구 개량, 기술자, 병렬) | **개량 공방**(04 시설 `foundry`). 연구가 과제를 열고, 실행 규칙은 06 문서 | 5절 |
| 스토리 우선 목표 사슬 | **스토리 관문 연구 G1~G6**이 다음 챕터를 연다. 04 문서 5.2가 사이에 전략층 사건을 끼운다 | 4.6 |
| 제작 (기술자 최소 인원 + 재료) | 정비 본부 제작. 규칙은 06 문서 | 연구는 항목을 열기만 한다 |

## 3. 연구 진행 규칙

### 3.1 한 번에 하나, 전환과 대기열

- **진행 중 연구는 항상 0~1개**다. 연구를 바꾸면 이전 연구의 진행도는 그대로 남는다(원작).
- 시작할 때 재료를 낸다(6.2 재료 열). 전환해도 낸 재료는 돌려받지 않고, 다시 시작할 때 또 내지 않는다(진행도와 함께 "착수됨" 상태로 남는다). 재료 지불 방식은 결정 필요 4.
- **예약 대기열 3칸**[제안]: 진행 중 연구가 끝나면 대기열 맨 앞 연구가 자동으로 시작된다. 재료가 모자라면 그 항목은 건너뛰고 "재료 부족"으로 표시한다. 연구실이 노는 날이 없게 하는 편의 기능이다.
- 연구가 하나도 진행 중이 아니면 기지 단면도의 연구 본부에 "연구 대기 중" 경고를 띄운다(원작 분위기).

### 3.2 연구량과 시간 [잠정]

연구는 **연구량(RP, 04 문서의 "포인트")** 으로 잰다. 연구마다 필요 연구량이 있고, 매일 일일 연구량만큼 진행된다.

```
일일 연구량 = 과학자 수 × (1 + 0.2 × 연구동 수 + 0.1 × 인접한 연구동 쌍 수)
필요 연구량 = 기본 연구량 × 0.5^(적용 크레딧 수)   (하한: 기본의 25%)
예상 일수   = ceil(남은 연구량 / 일일 연구량)
```

- 과학자 1명 = 하루 1포인트, 연구동 +20%, 인접 +10%, 합산은 원작 수치다([2차] 1절). 초판의 "기본 5 + 과학자 수"는 원작 출처(과학자 5 → 10명이면 시간 절반)와 맞지 않아 **기본값 5를 뺐다**. 시작 과학자가 5명(04 문서)이라 연구가 멈추는 일은 없다.
- 크레딧은 곱으로 겹치고(원작: 50%씩, 중첩), 하한 25%를 둔다[제안]. 원작은 하한이 없어 크레딧이 많으면 연구가 하루 안에 끝난다.
- 시작 상태(과학자 5, 연구동 0)에서 하루 5 RP다. 기본 연구량은 이 속도에서 **초기 연구 4~6일, 중반 연구 8~14일**이 되도록 잡았다(6.2).
- 예: 과학자 10명, 연구동 1개 → 10 × 1.2 = **12 RP/일**. 레이저 무기(60 RP) = 5일, 크레딧 1개 적용 시 3일.
- 04 문서의 남미 권역 보너스 "해부·심문 즉시 완료"(04 결정 16)는 이 공식의 예외로 받아들인다: 보너스가 있으면 `autopsy`·`interrogation` 연구는 시작한 날 끝난다.

### 3.3 시간 흐름

- 기지 시간은 04 문서의 캠페인 시계(일 단위, "감시 진행")를 따른다. 연구 쪽은 `advanceDays(n)`만 받는다.
- 하루가 지날 때마다 진행 중 연구에 일일 연구량을 더하고, 다 차면 완료 보고서(8.2)를 띄운다. 연구 완료는 감시 진행을 멈추는 예정 사건이다(원작과 같다). 하루에 하나만 끝난다(남는 연구량은 대기열 다음 연구로 넘긴다).
- **과도기 규칙**: 04 시계가 구현되기 전까지 squad-meta의 현재 단순형("작전 수 = 시간")에 이어 붙이도록 **작전 1회 = 3일**로 계산한다[잠정]. 시계가 들어오면 제거한다.
- 진입 관문실 가동(G6, 돌아올 수 없는 지점) 이후에는 연구가 멈춘다(04 문서 5.2).

## 4. 연구 종류

| 종류 | `kind` | 재료 | 주는 것 | 원작 대응 |
|---|---|---|---|---|
| 해부 | `autopsy` | 그 적의 **유해** 1구 | 외계체 기록, 장비·요격기 부품·개량 해금, 전투 약점 표시 | 시체 해부 |
| 심문 | `interrogation` | 그 적의 **산 포로** 1명 (격리 수용실) | 연구 크레딧, 스토리 단서 | 포로 심문 |
| 기술 분석 | `analysis` | 파편, 합금, 핵심 부품, 공명 결정, 비행체 부품, 노획 무기 | 무기 단계, 방어구, 요격기 기체·부품, 시설 | 기술 연구 |
| 장비 | `equipment` | 재료 다양 | 정비 본부 제작 항목 | 장비 연구 |
| 스토리 관문 | `story` | 스토리 노획물 | 관문 진행(시설·제작·다음 챕터) | 우선 목표 연구 |

### 4.1 해부 (적 ID별)

- **규칙**: 적 ID마다 해부 연구 `autopsy:<enemyId>`가 하나씩 있다(적 ID는 [03 문서](03-enemies.md) 3.0의 안정 ID). 그 적의 유해(기계형은 "잔해", 키는 같은 `specimen:<id>`)를 1구 이상 가지고 있으면 연구 목록에 나타난다. 시작할 때 유해 1구를 쓴다.
- **외계체 기록**: 해부를 끝낸 적은 기지의 "외계체 기록" 화면에 상세 정보(체력, 속도, 행동, 약점 메모)가 열린다. 해부 전에는 이름과 실루엣만 보인다.
- **계통 스킨과 기록**(분대 결정 32, 03 문서 3.4 안 A): `chaser`·`runner`·`brute`는 챕터·미션에 따라 선발대·감염·기계 계통 외형으로 나오지만 ID는 하나다. 해부도 ID당 하나이고, 외계체 기록 한 항목에 계통 외형을 함께 보여준다(예: "소형 돌격 개체 — 잿빛 척후체 / 번식 유충 / 정찰 드론"). 설정 문구는 "외계 세력이 같은 역할의 개체를 여러 계통으로 찍어 낸다". 아래 표의 대상 이름은 기본 외형(선발대 계통)이다. 계통별로 해부를 나눌지는 03 결정 15(미정)를 따른다.
- **전투 내 약점 표시**[제안, 원작에 없음]: 해부를 끝낸 적에게 대원이 주는 **한 발 피해 +5%**, 첫 조우 카드에 약점 한 줄이 나온다. 연사·낮은 한 발 피해 구조(결정 21)에서는 퍼센트 보정이 모든 탄에 고르게 붙어 체감이 작고 안정적이다. 넣을지는 결정 필요 2.
- 해금 표는 03 문서 3.3의 제안을 받아 정리했다. 요격기 부품 ID는 04 문서 4.6·4.7, 시설 ID는 04 문서 `FacilityId`를 따른다. `host`(숙주)와 `origin`(근원체)은 해부가 없다(03 문서: 숙주는 유해 없음, 근원체는 처치가 곧 엔딩).

| 연구 ID | 대상 | 기본 RP | 해금 [잠정] | 원작 구조 대응 |
|---|---|---|---|---|
| `autopsy:chaser` | 잿빛 척후체 | 20 | **표시명 "외계 생체 기초"**. 격리 수용실(`containment`) 건설, `equipment:stun-device` 연구 열림 | 첫 생체 연구 → 수용 시설·생포 장비 |
| `autopsy:runner` | 추진 척후체 | 20 | 소형 장비 **반응 촉진제**(작전 중 1회, 10초 동안 분대 이동 +25%) | 전투 자극제 |
| `autopsy:brute` | 갑주 돌격체 | 25 | 소형 장비 **갑주 보강판**(최대 HP +15), `armor:alloy` 선행 | 근접 괴수 → 방어 장비 |
| `autopsy:invasion_leader` | 선봉 돌파체 | 30 | 요격기 보조 모듈 **추적 장치**(`mod-track`), 스토리 단서(`story:wreck-analysis` RP −20%) | 비행 기계 → 추적 모듈 |
| `autopsy:spitter` | 잿빛 사수 | 25 | 개량 `foundry:acid-coating`, 요격기 보조 모듈 **회피 장치**(`mod-dodge`) | 부유형 → 회피 모듈 |
| `autopsy:warden` | 지휘 개체 | 40 | 개량 `foundry:command-link`, `equipment:personal-shield` 연구 열림(보호막 기술), `analysis:disruptor` 선행 | 지휘급 해부 |
| `autopsy:linker` | 연결체 | 25 | 요격기 보조 모듈 **조준 보정기**(`mod-aim`), `equipment:mind-shield` 선행, 기록에 "원천을 쏘면 둘 다 죽는다" | 기본형 외계인 → 조준 보조 |
| `autopsy:trooper` | 강습체 | 35 | 소형 장비 **투척탄** 제작(외계 수류탄형), 개량 `foundry:mag-feed`(급탄 장치) | 외계 수류탄, 탄약 절약 |
| `autopsy:elite_trooper` | 정예 강습체 | 50 | `armor:top` 선행, 개량 `foundry:heavy-barrel`(기관총) | 상위 보병 |
| `autopsy:glider` | 강하체 | 30 | 소형 장비 **추진 보조 장치**(10초 분대 이동 +20%, 작전 2회), 요격기 보조 모듈 **증강 추진기**(`mod-thruster`) | 비행 보병 |
| `autopsy:heavy_glider` | 중강하체 | 45 | 개량 `foundry:interceptor-guns` RP −20%, 비행 방어구(후속 범위) | 상위 비행 보병 |
| `autopsy:mimic` | 의태체 | 35 | 개량 `foundry:medkit-plus`(구급 키트가 독 해독 + 회복), 소형 장비 **위장 감지기**(둘레를 훑어 받는 피해 +20%. 위장 드러내기는 의태체와 함께) | 마른 침투형 → 의료 키트 개량 |
| `autopsy:infector` | 번식체 | 35 | 소형 장비 **독 저항 내피**(근접 피해 −15%. 독은 준비 중), 개량 `foundry:bleed-out` | 근접 괴수 → 방어 장비 |
| `autopsy:brood_mother` | 번식 모체 | 50 | 소형 장비 **번식 억제제**(감염·부화·번식을 멈추고 적을 늦추는 구름), 기록에 숙주 처치 시간 | 보스 해부 |
| `autopsy:repair_drone` | 보수 드론 | 30 | 의무병 장비 **수리 드론**, 개량 `foundry:stun-plus` 선택지(드론 장악) | 비행 기계 |
| `autopsy:unfolder` | 전개 포대 | 45 | 개량 `foundry:rocket-plus`, 소형 장비 **전개 장갑판**(탄과 무리를 막는 판) | 기계형 |
| `autopsy:breaker` | 돌파체 | 45 | 돌격병 소형 장비 **충격 흡수 갑판**(근접 피해 −20%), 소형 장비 **전투 자극제**(5초 무적 1회) | 광폭형 → 전투 자극제 |
| `autopsy:walker` | 중보행 포대 | 60 | `armor:top` 선행, 개량 `foundry:construction`(시설 건설 기간 −20%) | 대형 로봇 → 건설 개량 |
| `autopsy:grappler` | 포박체 | 50 | 소형 장비 **호흡 보호구**(숨 고르기가 빠르다. 포박 면역은 포박체와 함께), 소형 장비 **은폐 연막탄** | 은신형 |
| `autopsy:controller` | 통제체 | 60 | `equipment:mind-shield` 연구 열림(정신 교란 저항 소형 장비) | 정신 지휘관 |
| `autopsy:nest_controller` | 둥지 통제체 | 70 | 개량 `foundry:command-link` 2단계(지휘 보너스 +25%p), `story:source-coordinates` RP −20% | 기지 지휘관 |
| `autopsy:overseer` | 주재체 | 80 | 소형 장비 **정신 방호구**(최종 작전용, 의지 +20) | 최상위 정신체 → 정신 방호 |

### 4.2 심문 (생포 → 크레딧·스토리)

- **조건**: 격리 수용실(`containment`, 04 시설, `autopsy:chaser`로 해금) + 그 적의 산 포로. 수용실 하나에 포로 **2명**까지 둘 수 있다[잠정]. 넘치는 포로는 작전 직후 처분(유해로 바뀜) 선택지를 준다.
- **결과**: 연구 크레딧 1개(분야는 적마다 정해짐) + 스토리 단서. 포로는 심문으로 소모된다[원작 추정].
- **심문 가능한 적**: 03 문서 3.3에서 `capturable`이 "가능"인 적만(군중 개체, 기계형, 감염 계열, 보스 대부분은 불가).

| 연구 ID | 대상 | 기본 RP | 크레딧 분야 | 그 밖의 해금 · 스토리 |
|---|---|---|---|---|
| `interrogate:warden` | 지휘 개체 | 40 | `laser` | **G3**(챕터 4 열림) |
| `interrogate:spitter` | 잿빛 사수 | 30 | `armor` | — |
| `interrogate:linker` | 연결체 | 30 | `bio` | 정신 신호 단서(기록) |
| `interrogate:trooper` | 강습체 | 40 | `armor` | — |
| `interrogate:elite_trooper` | 정예 강습체 | 60 | `pulse` | — |
| `interrogate:glider` | 강하체 | 35 | `aero` | — |
| `interrogate:heavy_glider` | 중강하체 | 50 | `aero` | — |
| `interrogate:mimic` | 의태체 | 40 | `bio` | 침투 경로 단서(기록) |
| `interrogate:breaker` | 돌파체 | 50 | `armor` | — |
| `interrogate:controller` | 통제체 | 60 | `pulse` | 근원으로 가는 단서(`story:source-coordinates` RP −20%) |
| `interrogate:nest_controller` | 둥지 통제체 | 70 | `pulse` | G6 보조(`story:source-coordinates` RP −20%, 위와 겹침) |
| `interrogate:overseer` | 주재체 | 80 | `all` | 최종 작전 단서(기록) |

- 정신 계열 연구를 독립 분야로 둘지(원작의 정신 크레딧)는 감응 범위(결정 필요 6, 04 결정 7)에 따른다. 지금은 연결체·통제체가 `bio`/`pulse`를 준다(03 문서 3.3 주석과 같다).

### 4.3 기술 분석 (재료 → 무기·방어구·요격기·시설)

- 무기 단계 연구 하나가 **그때까지 열린 모든 총기의 같은 단계**를 한꺼번에 연다[제안]. 원작은 권총·소총·중화기·저격총을 따로 연구하지만, 우리는 병과가 총기 계열을 정하므로 한 번에 연다(목업 `laser`/`pulse`와 같은 단위). `tier:laser`·`tier:pulse` 연구가 제작법 `craft:weapon_laser`·`craft:weapon_pulse`를 열고, 재고는 "총기 × 단계"(장비 ID `gun_<총기>_<단계>`, 예: `gun_hmg_laser`)로 쌓인다. 제작 비용은 단계마다 같다(레이저 시료 10·합금 10, 펄스 합금 20·핵심 부품 1 [잠정], 구현 26285da 기준. 실행 규칙은 06 문서). 같은 연구가 요격기 무장 부품(`air-laser`, `air-pulse`)도 연다(04 문서 4.7).
- **총기 종류 해금**(결정 35, 02 문서 12.3)[잠정]: 병과 대표 총(돌격소총·펌프 산탄총·저격총·중기관총, 결정 43, 02 문서 12.7)의 재래식은 무한 지급이다. 전투소총·카빈은 처음부터 제작할 수 있다(재래식 시료 8). 나머지 세 총은 기술 분석이 해금 키 `gun:<gunId>`로 연다.

| 총기 | 해금 키 | 여는 연구 | 근거 |
|---|---|---|---|
| 자동 산탄총 | `gun:auto-shotgun` | `analysis:fragments` 무기 파편 분석 | 외계 총기 기구(연사 장치)를 본떠 재래식을 개조 |
| 지정사수 소총 | `gun:dmr` | `analysis:fragments` 무기 파편 분석 | 외계 조준 소자로 반자동 정밀 사격 |
| 경기관총 | `gun:lmg` | `analysis:alloy` 외계 합금 분석 | 가벼운 합금 총열로 이동하며 쏘는 기관총(중화기병의 이동형 대안) |

  `gun:*`는 그 총의 **재래식 제작**을 연다. 레이저·펄스 단계는 위의 단계 연구가 열린 모든 총에 함께 적용된다. 두 분석 모두 기본 RP 25로 초반(챕터 2 무렵)에 끝나므로, 총 선택지가 첫 추락지 회수 뒤 바로 넓어진다.
- 02 문서 5.2의 조건을 따른다: 레이저는 파편 + 합금, **펄스는 노획 무기 필수** + 핵심 부품 + 공명 결정.
- 비행체 부품(원작의 동력원·비행 컴퓨터)은 04 문서 2.4가 제안한 키 `craft:ufo-power`(동력 장치), `craft:ufo-nav`(항법 장치)를 쓴다. 공중전 격추 → 추락지 회수로 얻는다.

### 4.4 연구 크레딧

| 분야 `CreditCategory` | 줄어드는 연구·개량 | 주는 심문 |
|---|---|---|
| `laser` 레이저 계열 무기 | 파편 분석, 레이저 무기, 레이저 관련 개량 | 지휘 개체 |
| `pulse` 펄스 계열 무기 | 노획 무기 분석, 펄스 무기, 전자 교란 분석, 펄스 관련 개량 | 정예 강습체, 통제체, 둥지 통제체 |
| `armor` 방어구 | 합금 분석, 합금 장갑, 최상위 방어구, 방어 계열 개량 | 잿빛 사수, 강습체, 돌파체 |
| `aero` 항공 | 비행체 기술 분석, 동력 장치 분석, 융합 창, 요격기 계열 개량 | 강하체, 중강하체 |
| `bio` 생체 | 모든 해부, 의료·생체 계열 개량 | 연결체, 의태체 |
| `all` 모든 기술 | 전부 (다른 크레딧과 겹침) | 주재체 |

- 크레딧은 연구 정의의 `creditTags`와 겹치는 것마다 50% 감소(3.2 공식). 같은 분야 크레딧을 두 번 얻으면 두 번 적용된다(원작과 같다). 하한 25%.
- 이미 끝난 연구에는 소급하지 않는다. 진행 중인 연구에는 남은 연구량에 즉시 적용한다[제안].

### 4.5 시설·장비 해금

- 연구 완료 효과는 `unlocks` 목록으로 표현한다: 무기 단계(`tier:laser`), 총기 종류(`gun:<gunId>`, 결정 35, 4.3), 정비 본부 제작법(`craft:<id>`, 재료 키 `ItemKey`의 `craft:<partId>` 비행체 부품과는 다른 키 공간), 개량 공방 과제(`foundry:<id>`), 전략층 시설(`facility:<FacilityId>`), 요격기 기체·부품(`part:<id>`, 04 문서 ID), 외계체 기록(`codex:<enemyId>`), 스토리(`chapter:<chapterId>`, 관문 G1~G6이 다음 챕터의 스토리 미션을 연다). 키 형식은 공통 계약 `UnlockId` 주석(main 09c4533)과 같다.
- 연구가 여는 04 시설(`FacilityId`): `containment`(격리 수용실) ← `autopsy:chaser`, `signal-decoder`(통신 해독실) ← `story:signal-decode`, `gate-chamber`(진입 관문실) ← `story:source-coordinates`, `uplink-large`(대형 관제소) ← `analysis:craft`, `power-crystal`(결정 발전실) ← `analysis:ufo-power` + `analysis:rare`. `foundry`(개량 공방)는 04 문서대로 연구 조건이 없다. `psi-lab`(감응 시험실)은 후속 범위(결정 필요 6).
- 연구가 여는 04 요격기 기체·부품: `interceptor-adv` ← `analysis:craft`("비행체 기술 분석"), `air-cannon` ← 개량 과제 `foundry:autocannon`(선행 `analysis:fragments`, 06 문서와 같음), `air-laser` ← `tier:laser`, `air-pulse` ← `tier:pulse`, `air-disruptor` ← `analysis:disruptor`, `air-lance` ← `analysis:lance`, `mod-aim` ← `autopsy:linker`, `mod-dodge` ← `autopsy:spitter`, `mod-track` ← `autopsy:invasion_leader`, `mod-plating` ← `analysis:alloy`, `mod-thruster` ← `autopsy:glider`, `mod-fcs` ← 개량 `foundry:fire-control`.

### 4.6 스토리 관문 연구 G1~G6

관문 연구가 끝나야 다음 **스토리 미션**이 작전실 목록에 나타난다. 일반 미션은 관문과 상관없이 계속 나온다. 사이에 끼는 **전략층 사건**(공중전 격추, 시설 건설, 공포·시간)은 [04 문서 5.2](04-strategy-layer.md)가 정하고, 챕터별 적·보스는 [03 문서 4.1](03-enemies.md)이 정한다.

| 관문 | 끝내는 챕터 → 얻는 스토리 노획물 | 관문 연구 | 추가 조건 (04·06) | 여는 챕터 | 원작 사슬 대응 |
|---|---|---|---|---|---|
| — | (캠페인 시작) | — | — | 1 첫 신호 | — |
| G1 | 1 첫 신호 → **에너지 시료** `artifact:energy-sample` | `story:signal-analysis` 침공 신호 분석 | 연구 후 스토리 비행체 출현 → **첫 공중전 격추** → 추락지(04) | 2 추락 지점 | 첫 연구, 첫 격추 |
| G2 | 2 추락 지점 → **추락선 핵심 잔해** `artifact:crash-core` | `story:wreck-analysis` 추락선 잔해 분석 | `autopsy:chaser`(외계 생체 기초) + 격리 수용실 건설 + `equipment:stun-device` | 3 사냥 | 수용 시설 + 생포 장비 |
| G3 | 3 사냥 → **지휘 개체 포로** `captive:warden` | `interrogate:warden` 지휘 개체 심문 | 격리 수용실 | 4 공포의 밤 | 첫 심문 |
| G4 | 4 공포의 밤 → **외계 통신 장치** `artifact:comm-device` | `story:signal-decode` 외계 통신 해독 | 통신 해독실(`signal-decoder`) 건설 | 5 역추적 | 통신 시설 + 추적 |
| G5 | 5 역추적 → **거점 핵** `artifact:nest-core` | `story:nest-key` 거점 핵 분석 → 제작 **진입 열쇠**(`craft:nest-key`) | 정비 본부에서 진입 열쇠 제작(기술자 조건, 06) | 6 둥지(외계 거점 습격, 철수 불가) | 조각 분석 → 열쇠 제작 → 기지 공격 |
| G6 | 6 둥지 → **둥지 통제 장치** `artifact:nest-device` | `story:source-coordinates` 근원 좌표 계산 | 진입 관문실(`gate-chamber`) 건설 + **자원 대원** 1명 지정 (04 선택안: 그 전에 지휘함 요격) | 7 근원 | 장치 회수 → 특수 시설 → 최종 작전 |

- 관문마다 "연구 + 공중전", "연구 + 시설", "연구 + 제작"을 섞어 원작처럼 기지 운영 전체가 이야기에 엮이게 한다.
- **챕터 6 둥지의 보스는 둥지 통제체(`nest_controller`)** 다(03 문서 4.1, 스토리의 "거점 수호체"). 처치하면 둥지 통제 장치를 얻는다. 생포는 선택이며, 생포하면 장치와 함께 `captive:nest_controller`도 들어온다.
- **자원 대원**(G6)[제안]: 최종 작전 직전 한 대원을 골라 근원 좌표 장치와 연결한다. 그 대원은 최종 작전 분대장으로 고정되고, 전사하면 작전이 실패한다(04 문서 5.2). 원작의 "최종 작전에 특별한 대원 한 명" 구조를 이름과 설정을 바꿔 가져온다. 감응(사이오닉) 시스템을 넣을지는 결정 필요 6.
- 스토리 미션 실패 시 노획물을 얻지 못하므로 관문도 열리지 않는다. 같은 스토리 미션이 다시 목록에 나온다(02 문서 8절, 04 문서 5.2의 재도전 규칙과 같음).
- 스토리 노획물(`artifact:*`)과 지휘 개체 포로는 스토리 미션 **성공**으로 지급한다.

## 5. 개량 공방과 제작

### 5.1 연구 / 개량 / 제작의 분리

| 구분 | 담당 인력 | 동시 진행 | 비용 | 결과 | 규칙 소유 |
|---|---|---|---|---|---|
| 연구 | 과학자 (속도) | **1개** | 시작 재료 + 연구량(일수) | 해금만 한다. 물건은 생기지 않는다 | 이 문서 |
| 개량 공방 | 기술자 (**최소 인원 조건** + 속도) | 여러 개(원작) | 자금 + 재료 + 일수 | **영구 규칙 개선**. 이미 가진 장비에도 소급 | 과제와 선행 연구: 이 문서 5.2 / 실행 규칙: 06 |
| 제작 | 기술자 (**최소 인원 조건**, 할인) | 06 문서 | 자금 + 재료 + 기간 | 장비 수량 +1 | 06 |

- 개량 공방은 04 문서의 시설 `foundry`다(1개만, 연구 조건 없음). 공방이 없으면 개량 과제를 시작할 수 없고, 공방을 철거하면 개량 효과가 꺼진다(04 문서 1.2).
- 연구 크레딧은 개량 과제의 기간에도 적용된다(원작). 개량의 `creditTags`는 5.2 표에 적는다.

### 5.2 개량 공방 과제 [잠정]

자금과 실행 규칙(동시 진행, 기술자 보정, 취소)은 06 문서가 정한다. 장전 시스템(결정 28)의 성장 요소 중 연구 쪽 몫은 급탄 장치·대용량 탄창 두 과제이고, 소형 장비 "확장 탄창"과 계급·병과 능력은 02·06 문서 몫이다. 아래 과제 목록(선행, 재료, 최소 기술자, 기본 일수, 크레딧, 효과)은 이 문서가 소유한다. 사격 체계(결정 21: 연사, 낮은 한 발 피해, 퍼짐 = 기본 퍼짐 × 조준 보정)에 맞춰, **퍼짐을 직접 줄이는 개량은 조준경 계열만** 둔다(퍼짐은 조준의 몫, 02 문서 3.4).

| ID | 이름 | 선행 연구 | 재료 | 최소 기술자 | 기본 일수 | 크레딧 | 효과 |
|---|---|---|---|---|---|---|---|
| `foundry:medkit-plus` | 구급 키트 개량 | `autopsy:mimic` | 시료 40 | 5 | 5 | bio | 구급 키트가 안정화 + 독 해독 + HP 30% 회복 |
| `foundry:scope-plus` | 조준경 개량 | `analysis:fragments` | 파편 15 | 10 | 6 | laser | 조준경 조준 +10 → +15 |
| `foundry:mag-feed` | 급탄 장치 | `autopsy:trooper` | 파편 10, 합금 10 | 10 | 7 | — | 모든 총기 **장전 시간 −20%** (산탄총은 한 발 장전 시간에 적용). 원작 "탄약 절약"의 장전 판(02 문서 3.5 "급탄 장치") |
| `foundry:extended-mag` | 대용량 탄창 | `tier:laser` | 합금 20, 파편 10 | 12 | 8 | laser | 모든 총기 **탄창 +25%** (전지식 탄창). 소형 장비 "확장 탄창"(+50%, 02 문서 3.5)과 겹친다 |
| `foundry:heavy-barrel` | 기관총 냉각 총열 | `autopsy:elite_trooper` | 합금 20, 파편 15 | 12 | 8 | pulse | 기관총의 "오래 쏠수록 퍼짐 증가"가 절반 속도로 오른다 |
| `foundry:salvage` | 정밀 회수 기법 | `analysis:fragments` | 합금 15 | 8 | 6 | — | 폭발 처치 시 파편 손실 100% → 50% (7.1) |
| `foundry:stun-plus` | 제압 충격기 강화 | `equipment:stun-device` | 합금 10, 핵심 1 | 10 | 6 | — | 제압 가능 HP 기준 25% → 40%, 재사용 대기 절반 |
| `foundry:bleed-out` | 응급 지혈 교범 | `autopsy:infector` | 시료 60 | 5 | 5 | bio | 쓰러짐 출혈 시간 +10초 |
| `foundry:rocket-plus` | 로켓 탄두 개량 | `autopsy:unfolder` | 파편 20, 합금 10 | 12 | 8 | — | 중화기병 로켓 반경 +20% |
| `foundry:acid-coating` | 플라스마 분산 코팅 | `autopsy:spitter` | 합금 20 | 10 | 7 | armor | 원거리 피해 −15% |
| `foundry:command-link` | 지휘 체계 분석 | `autopsy:warden` | 핵심 1, 시료 80 | 12 | 8 | — | 분대장 지휘 보너스 +50% (둥지 통제체 해부 후 2단계) |
| `foundry:construction` | 건설 공법 개량 | `autopsy:walker` | 합금 50, 핵심 2 | 30 | 14 | — | 시설 건설 기간 −20% (원작 대형 로봇 → 건설 개량) |
| `foundry:autocannon` | 연속 기관포 | `analysis:fragments` | 파편 20 | 10 | 6 | aero | 요격기 무장 **연속 기관포**(`air-cannon`) 제작 해금 |
| `foundry:fire-control` | 요격기 사격 통제 | `analysis:craft` | 합금 15, `craft:ufo-nav` 1 | 12 | 8 | aero | 요격기 보조 모듈 **사격 통제기**(`mod-fcs`) 제작 해금 |
| `foundry:interceptor-guns` | 요격기 무장 개량 | `analysis:craft` | 합금 30, 공명 결정 5 | 15 | 10 | aero | 요격기 무장 피해 +15% |
| `foundry:air-repair` | 격납고 정비 교범 | `analysis:alloy` | 합금 20 | 8 | 6 | aero | 요격기 수리 기간 −30% (04 문서 "개량 공방 과제로 수리 기간 단축") |

- 최소 기술자·기본 일수는 06 문서가 그대로 쓰는 기준값이다(06 문서 6절). 자금은 06 문서가 정한다(제안: 기본 일수 × 10).

## 6. 전체 연구 트리

### 6.1 재료

이 문서가 재료 키 목록을 소유한다(04 문서 2.4가 이 표를 따른다).

| 재료 | 키 | 얻는 곳 | 계약 |
|---|---|---|---|
| 에너지 시료 | `sample` | 처치 드롭, 미션 보상 | `MaterialId` 있음 |
| 외계 합금 | `alloy` | 추락지·착륙지 잔해, 대형·기계형 처치 | 있음 |
| 핵심 부품 | `core` | 회수·파괴 미션, 보스·지휘급 처치 | 있음 |
| 무기 파편 | `fragment` | `armed` 적 처치 드롭. **폭발 처치 시 파괴**(결정 20) | 추가 |
| 공명 결정 (원작의 공명 결정) | `rare` | 비행체 동력부, 착륙지, 후반 미션·대형 적 | 추가 |
| 비행체 부품 | `craft:ufo-power`(동력 장치), `craft:ufo-nav`(항법 장치) | **공중전 격추 → 추락지**(일부 파손), 착륙지(온전) (04 문서 2.4) | 추가 |
| 유해·잔해 (적별) | `specimen:<enemyId>` | 작전에서 그 적 종류를 **처음 처치할 때 1구** 드롭(지휘급·보스는 매번), 회수 규칙은 7.1 | 추가 |
| 산 포로 (적별) | `captive:<enemyId>` | 제압 → 성공 시 회수, 철수 시 업고 나온 것만(7.2) | 추가 |
| 노획 무기 (적별) | `weapon:<enemyId>` | 생포한 `armed` 적이 들고 있던 무기 | 추가 |
| 스토리 노획물 | `artifact:<id>` | 스토리 미션 성공 (`energy-sample`, `crash-core`, `comm-device`, `nest-core`, `nest-device`) | 추가 |

### 6.2 연구 목록 [잠정]

기본 RP는 시작 속도 5 RP/일 기준이다(3.2). 해부·심문은 4.1·4.2 표가 전체 목록이고, 여기서는 트리의 뼈대만 적는다.

| ID | 이름 | 종류 | 선행 | 시작 재료 | 기본 RP | 크레딧 | 해금 |
|---|---|---|---|---|---|---|---|
| `story:signal-analysis` | 침공 신호 분석 | story | — | `artifact:energy-sample` | 20 | — | **G1** (스토리 비행체 출현) |
| `autopsy:chaser` | 외계 생체 기초 (잿빛 척후체 해부) | autopsy | — | 유해 1 | 20 | bio | `containment`, `equipment:stun-device` 열림, 기록 |
| `equipment:stun-device` | 제압 충격기 | equipment | `autopsy:chaser` | 합금 5 | 25 | — | 제작: 제압 충격기(소형 장비) |
| `analysis:fragments` | 무기 파편 분석 | analysis | — | 파편 10 | 25 | laser | 조준경 개량, 정밀 회수 기법, 연속 기관포 과제(`foundry:autocannon`), 총기 자동 산탄총·지정사수 소총(`gun:auto-shotgun`, `gun:dmr`) |
| `analysis:alloy` | 외계 합금 분석 | analysis | — | 합금 5 | 25 | armor | 강화 방호복 제작, 요격기 `mod-plating`, 격납고 정비 교범, 총기 경기관총(`gun:lmg`) |
| `story:wreck-analysis` | 추락선 잔해 분석 | story | 합금 분석 | `artifact:crash-core` | 40 | — | **G2** |
| `tier:laser` | 레이저 무기 | analysis | 파편 분석, 합금 분석 | 파편 10, 합금 5 | 60 | laser | 네 병과 레이저 무기 제작, 요격기 `air-laser` |
| `armor:alloy` | 외계 합금 장갑 | analysis | 합금 분석, `autopsy:brute` | 합금 20 | 50 | armor | 외계 합금 장갑 제작 |
| `analysis:core` | 핵심 부품 분석 | analysis | 합금 분석 | 핵심 1 | 50 | pulse | 펄스 선행, 개인 보호막 선행 |
| `analysis:craft` | 비행체 기술 분석 | analysis | 합금 분석 | `craft:ufo-nav` 1 | 60 | aero | 상위 요격기 `interceptor-adv`, 대형 관제소 `uplink-large`, 사격 통제·무장 개량 과제 |
| `analysis:ufo-power` | 동력 장치 분석 | analysis | 핵심 부품 분석 | `craft:ufo-power` 1 | 50 | aero | 결정 발전실 `power-crystal` 선행 |
| `analysis:rare` | 공명 결정 분석 | analysis | 핵심 부품 분석 | 공명 결정 5 | 50 | pulse | 펄스 선행, 결정 발전실 `power-crystal` 선행 |
| `story:signal-decode` | 외계 통신 해독 | story | `interrogate:warden` | `artifact:comm-device` | 60 | — | 통신 해독실 `signal-decoder` → **G4**(시설 완공 시) |
| `equipment:personal-shield` | 개인 보호막 | equipment | `autopsy:warden`, 핵심 부품 분석 | 핵심 1 | 50 | armor | 소형 장비 개인 보호막(첫 피격 무효, 45초 재충전) |
| `analysis:captured-weapon` | 노획 무기 분석 | analysis | `tier:laser` | **노획 무기 1** | 70 | pulse | 펄스 선행 |
| `tier:pulse` | 펄스 무기 | analysis | 노획 무기 분석, 핵심 부품 분석, 공명 결정 분석 | 파편 30, 공명 결정 10 | 120 | pulse | 네 병과 펄스 무기 제작, 요격기 `air-pulse` |
| `analysis:disruptor` | 전자 교란 분석 | analysis | `autopsy:warden`, `tier:pulse` | 핵심 1, 파편 10 | 60 | pulse | 요격기 `air-disruptor`(격추 시 추락지 자원 100% 보존) |
| `equipment:mind-shield` | 정신 차폐 장치 | equipment | `autopsy:linker` 또는 `autopsy:controller` | 핵심 1, 공명 결정 5 | 60 | bio | 소형 장비 정신 차폐 장치(정신 교란 시간 −70%, 정신 파동 피해 절반) |
| `armor:top` | 최상위 방어구 [명칭 미정] | analysis | 합금 장갑, `autopsy:walker` 또는 `autopsy:elite_trooper`, 공명 결정 분석 | 합금 40, 공명 결정 10 | 120 | armor | 최상위 방어구 제작 |
| `story:nest-key` | 거점 핵 분석 | story | `story:signal-decode` | `artifact:nest-core` | 80 | — | 진입 열쇠 제작법(`craft:nest-key`) → **G5** |
| `analysis:lance` | 융합 창 | analysis | `story:nest-key`, 비행체 기술 분석 | 공명 결정 10, 핵심 2 | 100 | aero | 요격기 `air-lance`(상위 요격기 전용) |
| `story:source-coordinates` | 근원 좌표 계산 | story | `story:nest-key` | `artifact:nest-device` | 120 | — | 진입 관문실 `gate-chamber` → **G6** |

- 방어구 3단계(기본 방탄복 → 강화 방호복 → 외계 합금 장갑)는 02 문서 5.1과 같다. `armor:top`은 4번째 단계 제안이다(결정 필요 3).

### 6.3 트리 그림

```mermaid
flowchart LR
  subgraph STORY[스토리 관문]
    SA[침공 신호 분석] --> K1((첫 격추)) --> C2((챕터 2))
    C2 --> WA[추락선 잔해 분석]
    AC[외계 생체 기초] --> FC{{격리 수용실}}
    AC --> SD[제압 충격기]
    WA --> C3((챕터 3))
    FC --> C3
    SD --> C3
    C3 --> IW[지휘 개체 심문] --> C4((챕터 4))
    C4 --> SDC[외계 통신 해독] --> F1{{통신 해독실}} --> C5((챕터 5))
    C5 --> NK[거점 핵 분석] --> M1[/진입 열쇠 제작/] --> C6((챕터 6))
    C6 --> SC[근원 좌표 계산] --> F2{{진입 관문실}} --> C7((챕터 7))
    VOL[/자원 대원 지정/] --> C7
  end
  subgraph TECH[기술]
    FR[무기 파편 분석] --> LZ[레이저 무기]
    AL[외계 합금 분석] --> LZ
    AL --> AA[외계 합금 장갑]
    AL --> CO[핵심 부품 분석]
    AL --> CR[비행체 기술 분석]
    CO --> RA[공명 결정 분석]
    CO --> UP[동력 장치 분석]
    LZ --> CW[노획 무기 분석]
    CW --> PU[펄스 무기]
    CO --> PU
    RA --> PU
    PU --> DI[전자 교란 분석]
    AA --> AT[최상위 방어구]
    RA --> AT
    CR --> LA[융합 창]
  end
  AL --> WA
  NK --> LA
  C3 -. 지휘 개체 생포 · 노획 무기 .-> CW
```

(사각형: 연구, 육각형: 04 문서 시설, 평행사변형: 제작·대원 행동, 원: 챕터·공중전 사건)

## 7. 전투와의 연결

### 7.1 처치 전리품과 회수 (결정 27) [잠정]

**사용자 확정(결정 27, 02 문서 4.2)**: 적을 처치하면 그 자리에 연구·제작 재료가 떨어지고, 대원이 지나가며 주우면 **확보**된다. 작전이 끝나면 결과에 따라 회수한다(원작: 성공한 작전은 현장의 유해·노획물을 모두 회수 [2차] 1절).

| 작전 결과 | 가져오는 것 |
|---|---|
| **성공** (목표 달성 후 탈출) | 확보분 + **현장에 남은 전리품 전부**(회수반 수거) + 각성 전 제압된 적(7.2) |
| **철수** (목표 전 탈출) | 확보분 + 업고 나온 포로만 |
| **전멸** | 없음 |

뱀서 전투는 한 작전에 수백 마리를 처치하므로, 전리품이 맵을 덮지 않게 재료 종류마다 떨어지는 규칙을 다르게 둔다(적별 표는 03 문서 3.3).

| 재료 | 떨어지는 규칙 | 폭발 처치 |
|---|---|---|
| 유해 `specimen:<id>` | 그 작전에서 **그 적 종류를 처음 처치할 때 1구**만 떨어진다. 지휘급·보스는 처치할 때마다 1구. (원작은 처치한 수만큼 시체가 나오지만, 군중전에서는 재료가 넘친다) | 남는다 |
| 무기 파편 `fragment` | `armed` 적 처치 시 확률 드롭 | **떨어지지 않는다**(결정 20) |
| 합금 `alloy` | 대형·기계형 처치 시 드롭 | 남는다 |
| 시료·핵심 부품·공명 결정 | 03 문서 3.3의 소·중·대 비율로 드롭, 미션 보상은 별도 | 남는다 |

- **폭발 처치 규칙 (사용자 확정, 결정 20)**: 마지막 피해가 폭발(중화기병 로켓, 수류탄, 이후 폭발 계열 무기)이면 폭발 처치다. 원작대로 **무기 파편만 파괴**되고, 유해와 다른 자원은 그대로 남는다. 02 문서 5.2도 같은 규칙이다.
- 개량 `foundry:salvage`가 폭발 처치 파편 손실을 50%로 줄인다. "화력 대 보상" 선택이 후반에 덜 가혹해진다.
- 성공하면 남은 전리품이 모두 들어오므로, 줍기는 **철수에 대비한 보험**이다. 위험한 작전일수록 먼저 주워 두는 판단이 생긴다.
- 초판의 "유해는 철수해도 받는다" 규칙은 결정 27(철수 = 확보분만)에 맞춰 없앴다. 유해도 다른 전리품처럼 주워야 철수 때 가져온다.

### 7.2 생포 (산 포로와 노획 무기) [제안]

- **제압 충격기**(소형 장비, 연구 `equipment:stun-device` 후 제작): 장착한 대원 근처에 있는 `capturable` 적의 HP가 25% 이하일 때 버튼으로 쓰면 바로 제압한다(쿨타임 20초, 개량하면 40% 이하·쿨타임 절반, 결정 94). 제압된 적은 쓰러진 대원과 같은 방식으로 **그 자리에 쓰러져 있다**. 작전이 **성공**하면 각성 전인 제압된 적은 회수반이 모두 포로로 데려온다(결정 27의 현장 회수와 같은 규칙, 원작도 성공 시 기절한 외계인을 확보한다 [추정]). **철수**할 때는 업어서 후송 지점까지 데려간 포로만 남는다.
  - 쓰러진 대원 업기 규칙(02 문서 6절)을 그대로 쓴다: 업은 대원은 공격하지 못하고 분대가 느려진다. 철수가 걸린 순간 **동료를 업을지, 포로를 업을지**가 새 결정이 된다. 성공이 보이면 포로 곁을 지켜 각성 전에 목표를 끝내는 것이 결정이 된다.
  - 제압된 적에게는 출혈 시간 대신 **각성 시간 60초**[잠정]가 있고, 지나면 다시 깨어난다. 업혀 있는 동안은 각성 시간이 멈춘다(쓰러진 대원의 출혈 시간과 같다).
  - **제압 창**: 연사·퍼짐 구조(결정 21)에서는 HP 25% 이하 구간을 금방 지나쳐 버린다. 그래서 제압 충격기를 가진 대원이 분대에 있으면, `capturable` 적이 HP 25%에 닿는 순간 **0.5초 동안 받는 피해가 1로 고정**되는 "제압 창"을 둔다[제안]. 03 문서가 돌파체에 적은 "제압 창이 짧다"와 같은 개념이다.
- 챕터 3의 포획 목표(HP를 깎고 근처에 머물기)는 스토리 전용 규칙으로 유지하고, 성공하면 포로 1명과 노획 무기를 자동 지급한다. 일반 미션의 생포는 제압 충격기를 쓴다(결정 필요 5).
- **노획 무기**: `armed` 적을 생포하면 포로와 함께 그 무기가 `weapon:<enemyId>`로 들어온다(원작). 처치하면 파편만 나온다. 펄스 연구는 노획 무기가 있어야 하므로, **적어도 한 번은 위험을 감수한 생포**가 필요하다. 챕터 3의 지휘 개체 포획이 첫 기회다.
- 강습체를 생포하면 투척탄 소형 장비 2개를 바로 지급한다(03 문서 3.3, 원작의 외계 수류탄).

### 7.3 미션 종류와 재료

| 미션 | 주 재료 | 비고 |
|---|---|---|
| 회수 (추락지) | 합금, 비행체 부품(일부 파손) | 공중전 격추 → 추락지(04 문서). 전자 교란포 격추면 100% 보존 |
| 회수 (착륙지) | 합금, 비행체 부품(온전), 공명 결정 | 04 문서 2.4 |
| 포획 | 산 포로, 노획 무기 | 지휘급 출현 보장 |
| 파괴 | 핵심 부품, 공명 결정(후반) | 구조물 처치 = 합금 |
| 섬멸 | 보스 유해, 핵심 부품 | |
| 구조 | 시료(적음) + 전략층 보상(신병·과학자·기술자) | 04 문서 3절 |
| 방어 | 시료, 파편 | |

### 7.4 연구 결과가 전투에 보이는 방식

- **무기 단계**: 한 발 피해, 연사 속도, 탄속이 오르고 **퍼짐은 그대로**다(02 문서 3.4). 단계별 탄·총구 외형이 달라진다.
- **퍼짐을 줄이는 연구 결과는 조준 계열뿐**: 조준경(제작), 조준경 개량(개량 공방). 그 밖의 개량은 장전 시간·탄창(급탄 장치, 대용량 탄창), 기관총 퍼짐 증가 속도, 로켓 반경, 피해 감소처럼 퍼짐 이외의 축을 건드린다.
- **장전**(결정 28): 급탄 장치·대용량 탄창은 대원 발밑의 탄창 막대와 장전 원형 표시에 바로 드러난다(02 문서 3.5).
- **런 안 성장 없음**(결정 26): 연구·개량은 런 밖에서 대원과 장비를 강하게 만드는 유일한 축 중 하나다(나머지는 진급과 장비). 그래서 연구 결과는 출격 준비 화면에서 "이번 작전에 적용되는 연구 개량" 목록으로도 보여 준다[제안].
- **해부**: 첫 조우 카드의 약점 문구, (채택 시) 한 발 피해 +5%.
- **방어구·소형 장비**: 대원 외형과 장비 아이콘으로 보인다.

## 8. 연구실 화면과 완료 보고서

### 8.1 연구실 화면 [제안] — 2D, XCOM 분위기, 자체 디자인

원작 UI(배치, 아이콘, 글꼴, 색 구성)는 따라 하지 않는다. "군사 지휘 단말기 + 기지 단면도" 분위기만 가져온다(02 문서 11절). 연구실은 기지 단면도 지상층의 **연구 본부**(04 문서 1.2)를 눌러 들어간다.

```
┌ 연구 본부 ─────────────────────────────────────── 과학자 12 · 연구동 2(인접 1) · 18 RP/일 ┐
│ [전체][생체][심문][기술][스토리]                          │  ┌───── 표본 관찰창 ─────┐      │
│ ▶ 레이저 무기        진행 62%  ███████░░░  남은 1일       │  │  (선택 연구의 픽셀 표본) │      │
│   크레딧: 레이저 −50%                                      │  │  스캔 선이 위→아래로 흐름 │      │
│ ─ 대기열 ─                                                 │  └────────────────────────┘      │
│ 1. 외계 합금 장갑    합금 20  · 예상 3일                   │  연구 책임관 메모:               │
│ 2. 갑주 돌격체 해부    유해 1   · 예상 2일                   │  "파편이 충분합니다. 레이저가    │
│ ─ 착수 가능 ─                                              │   끝나면 장갑을 권합니다."       │
│   공명 결정 분석     공명 결정 5 (보유 2) ⚠ 재료 부족           │                                  │
│ ─ 잠김 ─                                                   │  해금: 네 병과 레이저 무기,      │
│   펄스 무기          선행: 노획 무기 분석                  │        요격기 레이저 포          │
└──────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **목록**: 분야 탭, 상태(진행/대기열/착수 가능/재료 부족/잠김) 순으로 묶는다. 잠긴 연구는 선행 조건을 한 줄로 보여준다. 처음 보는 적의 해부는 실루엣만.
- **표본 관찰창**: 선택한 연구의 대상(적 스프라이트, 잔해, 무기)을 현재 픽셀 스타일로 보여주고 스캔 선 애니메이션을 깐다. 심문은 수용 칸 안의 포로, 스토리는 노획물.
- **연구 책임관 메모**[제안]: 역할만 있는 조언자 한 줄(이름·외형은 미정, 원작 인물을 닮게 하지 않는다). 규칙: 진행 중 연구가 없으면 경고, 크레딧이 적용되는 연구가 있으면 추천, 관문 연구가 착수 가능하면 강조, 격리 수용실이 없는데 G2가 가까우면 건설 안내.
- **예상 일수**는 크레딧·인력이 바뀌면 바로 다시 계산한다. 크레딧이 적용된 연구에 "−50%" 표식.
- 기존 기지 화면(`src/presentation/base/view.ts`의 `research-list`, `ResearchView`)을 확장한다: 상태에 `queued`, `blocked`(재료 부족)를 더하고, `daysLeft`, `credits`, `kind`, `unlocksText`를 붙인다(9.3).

### 8.2 연구 완료 보고서 [제안]

연구가 끝나면 감시 진행을 멈추고 보고서 창을 띄운다. 3~5줄, 건조한 군사 보고서 말투. 모든 문구는 자체 작성이고 [잠정]이다.

- 형식: `연구 완료 — <이름>` / 요약 2~3줄 / `해금:` 목록 / (스토리 관문이면) `다음 단계:` 한 줄.

예시:

> **연구 완료 — 외계 생체 기초**
> 잿빛 척후체는 독립 개체가 아니라 신호 하나에 반응하는 신경 말단에 가깝다. 신호가 끊기면 몇 초 동안 굳는다.
> 생포가 가능하다는 뜻이다. 굳은 개체를 붙잡아 둘 격리 공간이 필요하다.
> 해금: 격리 수용실 건설, 제압 충격기 연구

> **연구 완료 — 레이저 무기**
> 파편 속 집광 소자를 우리 총열에 맞췄다. 탄약 대신 전지를 쓰고, 탄이 빛에 가까운 속도로 날아간다.
> 해금: 네 병과 레이저 무기 제작, 요격기 레이저 포

> **연구 완료 — 지휘 개체 심문**
> 포로는 끝까지 말하지 않았다. 대신 뇌파가 같은 주기를 반복했고, 그 주기는 도심 방향의 송신원과 맞물린다.
> 놈들은 다음 공격 지점을 서로에게 알리고 있다.
> 크레딧: 레이저 계열 −50% · 다음 단계: 다음 습격이 스토리 작전이 된다 (챕터 4)

> **연구 완료 — 노획 무기 분석**
> 생포 개체의 무기는 주인이 살아 있는 동안에만 작동을 멈추지 않는다. 자폭 회로를 우회하는 데 성공했다.
> 남은 것은 같은 출력을 낼 에너지원이다.
> 해금: 펄스 무기 연구(핵심 부품 분석, 공명 결정 분석 필요)

## 9. squad-meta 세션 구현 메모

소유(tasks/03 기준): `src/content/research.ts`(연구 데이터), `src/meta/*`(규칙). 화면은 기지 UI 세션.

### 9.1 콘텐츠 데이터 (`src/content/research.ts`)

```ts
// 연구 정의 [잠정] — 수치는 모두 잠정, 명칭은 자체 명칭
export interface ResearchDef {
  id: ResearchId;              // 예: 'tier:laser', 'autopsy:brute', 'story:signal-analysis'
  name: string;
  kind: ResearchKind;
  desc: string;                // 목록 한 줄 설명
  prereqs: ResearchId[];       // 모두 끝나야 "착수 가능"
  /** 선행 중 하나만 있으면 되는 묶음 (예: mind-shield 는 linker 또는 controller 해부) */
  prereqsAny?: ResearchId[][];
  cost: ResourceBag;           // 시작할 때 내는 재료 (전환 후 재시작 시 다시 내지 않음)
  baseRp: number;              // 기본 연구량 (시작 속도 5 RP/일 기준)
  creditTags: CreditCategory[];
  /** 다른 연구 완료가 이 연구의 RP 를 줄이는 보정 (예: 통제체 심문 → 근원 좌표 계산 −20%) */
  rpDiscounts?: { by: ResearchId; ratio: number }[];
  unlocks: UnlockId[];
  report: string[];            // 완료 보고서 2~3줄 (8.2)
  /** 이 조건을 만족해야 목록에 보인다 (예: 유해 1구 보유, 시설 보유) */
  visibleWhen?: { has?: ResourceBag; facility?: FacilityId };
}
```

- 해부·심문은 03 문서의 적 ID 목록에서 **생성**한다(`autopsyFor(enemyId)`, `interrogationFor(enemyId)`). 03 문서 3.3의 `capturable`이 아니면 심문을 만들지 않고, 유해가 없는 적(`host`, `origin`)은 해부를 만들지 않는다. 적별 RP·해금은 4.1·4.2 표를 덮어쓰기 표로 둔다.
- 데이터 검증(`validate.ts` 방식): 선행 ID 존재, 순환 없음, 모든 `tier:*`·`story:*` 도달 가능, `chapter:*` 해금이 관문 G1~G6 순서대로 하나씩, `facility:*`·`part:*`가 04 문서 ID에 있음, 적 ID가 03 문서 안정 ID에 있음.

### 9.2 캠페인 상태와 규칙 (`src/meta/research.ts`)

```ts
export interface ResearchProgress {
  active: ResearchId | null;
  queue: ResearchId[];                          // 최대 3
  started: Partial<Record<ResearchId, number>>; // 착수(재료 지불)한 연구의 누적 RP
  done: ResearchId[];
  credits: CreditCategory[];                    // 같은 분야 중복 가능
}

export function researchPointsPerDay(staff: ResearchStaffing): number;              // 3.2 공식
export function requiredRp(def: ResearchDef, done: ResearchId[], credits: CreditCategory[]): number;
export function researchStatus(state, id): 'locked' | 'available' | 'blocked' | 'queued' | 'active' | 'done';
export function startResearch(state, id): Result;   // 재료 지불(처음 한 번), active 교체
export function enqueue(state, id): Result;
export function advanceDays(state, days: number, staff: ResearchStaffing): ResearchEvent[]; // 완료 → unlocks 적용, 보고서 이벤트
```

- 순수 함수 + 상태 객체. 시드 무작위성 없음(결정적).
- 완료 효과 적용은 `unlocks`를 해석하는 한 곳(`applyUnlock`)에서만 한다. `tier:*` → `unlockedTiers`, `craft:*` → 정비 본부 제작법, `foundry:*` → 개량 공방 과제, `facility:*` → 전략층 건설 목록, `part:*` → 격납고 기체·부품, `chapter:*` → 다음 스토리 미션.
- 저장: 캠페인 저장에 `research: ResearchProgress`와 확장 재료 인벤토리를 넣는다. `schemaVersion`을 올리고 마이그레이션은 "빈 진행 + 기존 `MaterialId` 3종 유지"(ADR-003). 지금 메타의 단순형 연구(`costItems`)는 `cost`로, 작전 수 진행은 3.3 과도기 규칙으로 옮긴다.
- 테스트: 공식(연구동·인접·크레딧 하한), 전환 시 진행 보존·재료 재지불 없음, 대기열 자동 시작·재료 부족 건너뛰기, 하루 1건 완료, 관문 순서, 폭발 처치 파편 0·유해 유지, 적 ID 생성(`host`·`origin` 해부 없음, 생포 불가 적 심문 없음).

### 9.3 공통 계약(`src/squad/contract.ts`) 추가 제안

**main 09c4533에서 아래 타입이 계약 코드에 들어갔다**(`MissionReport.loot?` 포함). 기존 타입을 바꾸지 않고 추가만 했다. `ResearchKind`의 `'facility'`는 이 문서에서 쓰지 않지만(시설은 `unlocks`로 연다) 계약에 남겨 둔다. `FacilityId`는 04 문서 8.3 계약 추가안의 것을 쓴다.

```ts
// ─── 연구 (docs/design/05-research.md) ───

/** 연구 종류 */
export type ResearchKind = 'autopsy' | 'interrogation' | 'analysis' | 'equipment' | 'facility' | 'story';

/** 연구 ID. 접두사로 종류를 구분한다: autopsy:<enemyId>, interrogate:<enemyId>, analysis:*, tier:*, armor:*, equipment:*, story:* */
export type ResearchId = string;

/** 연구 크레딧 분야 (심문으로 얻음, 관련 연구·개량 50% 단축) */
export type CreditCategory = 'laser' | 'pulse' | 'armor' | 'aero' | 'bio' | 'all';

/** 기본 3종 외 확장 재료. MaterialId 와 합쳐 인벤토리 키로 쓴다 */
export type ExtraMaterialId = 'fragment' | 'rare';

/** 적·노획물별 재료 키. enemyId 는 03 문서의 안정 ID, craft 부품은 'ufo-power' | 'ufo-nav' */
export type ItemKey =
  | MaterialId
  | ExtraMaterialId
  | `${'specimen' | 'captive' | 'weapon' | 'craft' | 'artifact'}:${string}`;

export type ResourceBag = Partial<Record<ItemKey, number>>;

/** 연구 완료 효과 키: tier:<WeaponTier> | gun:<gunId> | craft:<id> | foundry:<id> | facility:<FacilityId> | part:<id> | codex:<enemyId> | chapter:<chapterId> */
export type UnlockId = string;

/** 연구 속도 입력 (전략층이 제공) */
export interface ResearchStaffing {
  scientists: number;
  labs: number;
  /** 상하좌우로 맞닿은 연구동 쌍의 수 */
  labAdjacency: number;
}

/** 런 → 기지: 연구 재료가 되는 노획 보고 (MissionReport 에 선택 필드로 붙인다). 모든 enemyId 는 03 문서의 안정 ID */
export interface RunLoot {
  /** 처치한 적 ID별 수 (기록·외계체 기록용. 유해는 items 의 specimen:* 로 온다) */
  killsByEnemy: Record<string, number>;
  /** 마지막 피해가 폭발이었던 처치 수 (적 ID별, 파편 판정은 런 안에서 이미 끝났고 기록용) */
  explosiveKillsByEnemy: Record<string, number>;
  /** 가져온 포로 적 ID 목록 (성공: 각성 전 제압된 적 전부, 철수: 업고 나온 것만) */
  captives: string[];
  /** 회수한 재료 (성공: 확보분 + 현장 전리품 전부, 철수: 확보분만). 유해 specimen:*, 노획 무기 weapon:* 포함 */
  items: ResourceBag;
}

// MissionReport 확장 (선택 필드라 기존 코드는 그대로 컴파일된다)
//   loot?: RunLoot;
```

- **결정 27에 맞춘 변경**: 회수 규칙(성공·철수·전멸)은 시뮬레이션이 런 끝에 적용해 `captives`·`items`를 확정해서 넘긴다. 유해도 `items`의 `specimen:*`로 온다. 메타는 `killsByEnemy`로 유해를 계산하지 않는다(초판 규칙 폐기). 계약 코드의 `RunLoot` 주석(09c4533)은 이 뜻으로 고치기를 제안한다. 타입 모양은 그대로다.
- 시뮬레이션 쪽 필요 작업(chapter-system 세션): 처치·생포 보고를 **03 문서 안정 ID**로 싣기(코드 내부 `boss` → `invasion_leader`, 지휘 개체 → `warden`), 폭발 피해 여부를 처치 이벤트에 싣기, 제압 충격기·제압 창·포로 업기, 파편 드롭(폭발 처치 0). 계약 추가가 먼저 들어가고 구현은 각 세션이 나눠 한다.
- 화면용 `ResearchView`(기지 UI 소유) 확장 제안: `state`에 `'queued' | 'blocked'`, 필드 `kind`, `daysLeft`, `creditApplied: boolean`, `unlocksText: string[]`, `queuePos?: number`.

## 10. 다른 설계 문서와의 접점 (교차 참조)

| 상대 문서 | 접점 | 상태 |
|---|---|---|
| 적 설계 [03](03-enemies.md) | 안정 ID 24종, `capturable`, `armed`, 처치 전리품, 해부·심문 제안(3.3), 챕터별 보스(4.1). 4.1·4.2 표는 03 3.3을 받아 정리했다. 초판의 가안 ID `boss`/`elite`/`warden`(거점 수호체)는 `invasion_leader`/`warden`/`nest_controller`로 바꿨다. 분대 결정 32(03 결정 13·14·16)에 따라 표시명을 새 외형(잿빛 척후체·추진 척후체·갑주 돌격체·선봉 돌파체·잿빛 사수)으로, 해금 문구를 "플라스마 분산 코팅"·"갑주 보강판"으로 바꿨다(ID·수치 그대로). 계통 스킨 기록은 4.1 | **반영** |
| 전략층 설계 [04](04-strategy-layer.md) | 시설 `FacilityId`(kebab-case), 요격기 기체·부품 ID(4.6·4.7), 비행체 부품 키, 관문 사이 전략층 사건(5.2), 캠페인 시계, `ResearchStaffing` 입력, 남미 권역 보너스 | **반영** |
| 분대 설계 [02](02-squad-system.md) | 무기 단계(5.2), 사격 체계(3.4), 장전(3.5, 결정 28), 경험치·전리품 회수(4.1·4.2, 결정 26·27), 업기(6절), 폭발 처치(5.2, 결정 20), 총기 종류(12.3, 결정 35) | **반영** |
| 제작 설계 [06](06-engineering.md) | 제작·개량 공방의 실행 규칙(기술자, 비용, 기간, 할인, 판매, 급속 선택지). 이 문서는 해금 ID(`craft:*`·`tier:*`·`part:*`·`foundry:*`), 과제 목록(5.2), 재료 키(6.1)를 준다 | **반영** |
| 챕터 데이터 `src/content/chapters.ts` | 스토리 미션 `chapterId`와 관문 G1~G6, 스토리 노획물 지급 | 관문 표(4.6) |

**다른 문서가 맞출 곳** (이 개정으로 생긴 차이):

- 04 문서 2.2의 "참고(05 3.2)" 공식: 기본값 5를 뺀 새 공식(3.2)으로 바꿔야 한다.
- 04 문서 5.2의 G3 연구 ID `interrogate:elite` → `interrogate:warden`. G6 노획물과 1.3 진입 관문실 비용의 "수호체 지휘 장치" → **둥지 통제 장치**(`artifact:nest-device`, 둥지 통제체 `nest_controller`가 지님. `warden`은 이제 지휘 개체의 ID라 혼동을 피한다).
- 06 문서 12절 요청에 대한 답: (1·2) 제작 기간·대기열은 06을 따른다(5.1은 06에 위임). (10) 희귀 원료 키는 `rare`, 표시명 **공명 결정**으로 맞췄다. (11) 거점 진입 장치는 **G5의 진입 열쇠 `craft:nest-key`(선행 `story:nest-key`) 하나**다. 초판의 `craft:locator`(위치 해독 장치, G4)는 쓰지 않는다. G4는 통신 해독실 건설이다(04 5.2와 같다). (16) 비행체 부품 키는 04 제안 `craft:ufo-power`·`craft:ufo-nav`를 채택했다. 06의 `core` 자리를 이 키로 바꾸면 된다.
- 04 문서 4.6·4.7의 해금 칸은 이 문서 4.5의 대응(예: `mod-aim` ← 연결체 해부, `air-cannon` ← 연속 기관포 과제, `air-disruptor` ← 전자 교란 분석, `air-lance` ← 융합 창)으로 채울 수 있다.

## 11. 결정이 필요한 것

1. ~~폭발 처치 규칙~~ → **확정**(결정 20, 2026-12-18): 원작대로 무기 파편만 파괴, 유해와 다른 자원은 남는다. 7.1에 반영.
2. **해부 후 전투 약점 보너스**(한 발 피해 +5%, 원작에 없음): 넣을지, 기록만 열지.
3. **방어구 단계 수**: 3단계(02 문서 그대로) / 4단계(`armor:top` 추가).
4. **연구 시작 재료 지불**: 시작 시 지불(현재 목업과 같음, 이 문서 제안) / 원작처럼 대부분 무료이고 재료는 "보유 조건"만.
5. **생포 방식**: 제압 충격기 + 제압 창 + 포로 업기(이 문서 제안) / 챕터 3식 "근처에 머물기"를 일반 미션에도 쓰기.
6. **최종 작전의 자원 대원과 감응(사이오닉)**: 자원 대원만 두고 감응 시험실·감응 능력은 후속(04 결정 7 권고와 같음) / 감응까지 이번 범위에 넣고 자원 대원 조건을 "감응 대원"으로 바꿈.
7. **무기 단계 연구 단위**: 한 연구로 열린 모든 총기와 요격기 무장의 같은 단계를 연다(제안, 결정 35 구현 26285da도 이 방식) / 원작처럼 무기별로 나눈다.
8. 새 재료·장비 표시명: 유해, 노획 무기, 공명 결정, 스토리 노획물(에너지 시료, 추락선 핵심 잔해, 외계 통신 장치, 거점 핵, 둥지 통제 장치), 각 소형 장비 이름.

### 개정 기록

- 2026-12-18 초판.
- 2026-12-18 개정 1(d075658): 03·04에 맞춘 개정. 다만 04 문서가 같은 시각에 05 초판을 따르도록 바뀌어(1cd6e07) 관문·자원·시설 ID가 엇갈렸다.
- 2026-12-18 개정 2(이 판): 엇갈림을 정리. 04가 따르기로 한 초판의 관문 G1~G6·재료 키(`rare`, `craft:*`)·자원 대원을 유지하고, 다음만 바꿨다.
  - 적 ID를 03 문서 안정 ID로 교체(`boss` → `invasion_leader`, `elite` → `warden`, 거점 수호체 `warden` → `nest_controller`). 해부·심문 표를 03 3.3(생포 가능·무장·전리품·해금 제안) 기준 24종으로 정리.
  - 결정 20(폭발 처치는 파편만 파괴) 확정 표시. 결정 21(연사·낮은 한 발 피해·퍼짐)에 맞춰 개량 과제(탄약 절약 → 급탄 개량, 기관총 냉각 총열 추가, 퍼짐 축소는 조준경 계열만)와 생포 제압 창 조정.
  - 연구 속도 공식에서 기본값 5를 빼고 원작 출처(과학자 1명 = 하루 1포인트)에 맞춰 기본 RP 재조정.
  - 04 문서의 시설 ID(kebab-case), 요격기 기체·부품 ID, 비행체 부품 키(`craft:ufo-power`, `craft:ufo-nav`)에 맞춰 해금 대응을 채움(`analysis:ufo-power`, `analysis:disruptor`, `analysis:lance`, `foundry:fire-control`, `foundry:air-repair` 추가). G6 노획물을 둥지 통제 장치(`artifact:nest-device`)로 이름 변경.
  - 제작 실행 규칙은 06 문서(결정 18)로 넘김. 06 문서(8d7437f)와 계약 코드(09c4533)에 맞춰 해금 키를 `craft:<id>`·`chapter:<chapterId>`로, 희귀 원료 표시명을 공명 결정으로, 진입 열쇠를 `craft:nest-key`로 정리하고 5.2에 최소 기술자·기본 일수 열과 `foundry:autocannon`을 되살림.
- 2026-12-19 개정 3: 결정 26·27·28 반영. 처치 전리품 회수를 결정 27(성공 = 현장 전부, 철수 = 확보분만, 전멸 = 없음)로 다시 쓰고 "철수해도 유해 지급" 규칙을 없앰. 유해는 적 종류별 첫 처치 때만 드롭. 제압된 적도 성공 시 회수. `RunLoot` 의미 정리(유해는 `items`로). 장전 시스템(결정 28)에 맞춰 급탄 개량을 "급탄 장치"(장전 시간 −20%)로 바꾸고 "대용량 탄창"(탄창 +25%) 과제 추가.
- 2026-12-19 개정 4: 분대 결정 32(03 결정 13·14·16) 반영. 표시 문구만 바꿈 — 적 대상명(군집체 → 잿빛 척후체, 도약체 → 추진 척후체, 갑각체 → 갑주 돌격체, 침공 지휘체 → 선봉 돌파체, 산성 사격체 → 잿빛 사수), 개량 "산성 중화 코팅" → "플라스마 분산 코팅", 소형 장비 "갑각 보강판" → "갑주 보강판", 화면 예시와 보고서 문장. 안정 ID·효과·비용은 그대로다. `foundry:acid-coating`은 저장 데이터(완료 과제 목록)에 남는 키라 이름이 어긋나도 **ID를 유지**한다. 4.1에 계통 스킨과 외계체 기록 규칙을 더함.
- 2026-12-19 개정 5: 총기 종류 확장(결정 35, 02 문서 12.3, 구현 main 26285da) 반영. 해금 키 접두 `gun:` 추가 — 무기 파편 분석이 자동 산탄총·지정사수 소총을, 외계 합금 분석이 중기관총을 연다[잠정]. 무기 단계 연구는 열린 모든 총기의 같은 단계를 연다(재고 "총기 × 단계").
- 2026-12-19 개정 6: 결정 43(02 문서 12.7) 반영. 중화기병 기본 총이 중기관총(재래식 무한 지급)이 되어, 외계 합금 분석의 총기 해금을 `gun:hmg` → `gun:lmg`(경기관총, 이동형 대안)로 옮김(구현 main f1962e2). 연구 위치는 그대로.
