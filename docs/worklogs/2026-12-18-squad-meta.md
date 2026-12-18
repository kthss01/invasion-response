# 2026-12-18 분대 메타(작업 B: 기지·미션·저장) 구현

- 담당: Claude Code (메타 세션), 기준: [tasks/03 작업 B](../tasks/03-squad-system.md), [설계](../design/02-squad-system.md) 3.2·3.3절 포함, [결정](../decisions/2026-12-18-squad-system.md), 공통 계약 `src/squad/contract.ts`(791337f 기준: 8계급·장교, 대원 능력치·사격 기록. 메타 쪽에서 계약은 바꾸지 않았다)
- 모든 명칭과 수치는 **[잠정]**이다. 원작 명칭(병과·능력·장비·시설·인물)은 쓰지 않았다.

## 만든 것

| 파일 | 내용 |
|---|---|
| `src/content/classes.ts` | 계급 8단계 경험치 기준(표시명은 `content.ts`의 `RANK_NAMES`), 병과별 진급 성장(조준·체력·의지·기동력)과 병과 특성, 신병 능력치 범위, 능력 48개(4병과 × [일병 고정 1 + 상병~대위 2택 × 5 + 소령 고정 1]), 병과별 별명, 모집 비용·명단 상한·시작 인원 |
| `src/content/items.ts` | 무기 단계 재고(레이저·펄스), 방어구 3종, 소형 장비 4종(구급 키트·수류탄·조준경·방탄 조끼), 노획물(노획한 외계 무기), 효과 수치(시뮬레이션용), 시작 재고 |
| `src/content/research.ts` | 연구 5종(정밀 광학, 강화 방호 소재, 집속 광선 무기, 외계 합금 가공, 펄스 에너지 응용 — 노획 무기 2개 소모), 분대 확장 I·II(장교 조건), 장교 훈련 과제 3종, 시작 자원 |
| `src/content/missions.ts` | 스토리 미션 7개(챕터 id 연결), 일반 미션 생성 규칙(3개), 노획물 보상, 위협도 변화, 권역 4개·지역 15개(id 보유), 작전명 목록 |
| `src/content/names.ts` | 자체 성·이름 목록 |
| `src/meta/*` | 캠페인 상태·규칙·저장 (아래 API) |
| `tests/meta-*.test.ts` | 콘텐츠 17, 캠페인·진급·장비·장교 24, 미션·결과 반영 17, 저장 13 = **71개** |
| `eslint.config.js` | 결정성 제한 대상에 `src/meta/**` 추가, 저장 어댑터 `src/meta/storage.ts`만 예외 (2줄) |

## 공개 API (`src/meta/index.ts`)

규칙 함수는 입력 캠페인을 **바꾸지 않고** `MetaResult` = `{ ok: true, campaign, ...추가값 } | { ok: false, error: MetaError }`를 돌려준다. 오류 문구는 `META_ERROR_TEXT[error]`.

| 분류 | 함수 | 설명 |
|---|---|---|
| 캠페인 | `newCampaign(seed, { rosterSize? }) → CampaignState` | 신병 6~8명, 자원·재고, 분대 4칸, 미션 목록 |
| 병영 | `recruit(c) → { soldier }` | 시료 25 [잠정] |
| | `dismissSoldier(c, id)` | 해고(장비는 재고로, 추모 등록 없음) |
| | `findSoldier(c, id)`, `toDeployed(record)` | |
| 진급 | `pendingAbilityChoices(soldier) → AbilityDef[]` | 고를 능력 2개 (가장 낮은 미선택 2택 계급) |
| | `pendingAbilityRanks(soldier)`, `nextRankXp(soldier)` | |
| | `chooseAbility(c, soldierId, abilityId)` | |
| | `classAssignmentWeights(roster)` | 첫 진급 병과 가중치(표시·검증용) |
| 장비 | `equip(c, soldierId, 'weapon'｜'armor'｜'item', value｜null, itemSlot=0)` | weapon 값은 무기 단계, null=기본값/해제 |
| 정비소 | `craft(c, itemId, count=1)`, `craftableItems(c)` | |
| | `itemUnlocked(c, item)`, `weaponTierUnlocked(c, tier)` | |
| 연구실 | `listResearch(c) → { def, state }[]`, `researchState(c, def)`, `startResearch(c, id)` | state: done/active/available/locked |
| 훈련 시설 | `upgradeSquadSize(c) → { size }`, `nextSquadUpgrade(c)`, `squadUpgradeRankMet(c, u)`, `squadUpgradeRankName(u)` | |
| | `listTraining(c) → { def, state }[]`, `purchaseTraining(c, id)`, `trainingEffects(c)`, `hasRank(c, rank)` | state: done/available/locked |
| 장교 | `squadLeader(squad)` | 출격 분대에서 가장 높은 장교(소위 이상), 없으면 null |
| 표시 | `effectiveStats(soldier)` | 장비 효과를 더한 조준·체력·기동력·의지·방어(%) |
| 작전실 | `listMissions(c) → MissionOffer[]`, `nextStoryMission(c) → { def, playable }｜null`, `campaignComplete(c)` | |
| 출격 | `chooseMission(c, missionId, squadIds) → { launch: RunLaunch, threatDelta }` | |
| 결과 | `applyMissionReport(c, report) → { debrief: MissionDebrief }` | 디브리핑 요약(경험치, 진급 `PromotionNotice`(능력치 상승·배정 병과·자동 능력·별명), 전사, 부상, 회복, 자원, 노획물, 분실 장비, 연구 완료, 위협도, 스토리) |
| | `abandonActiveMission(c)` | 런 도중 새로고침 복구용 |
| 저장 | `save(c, port?) → SaveResult`, `load(port?) → LoadResult` | 기본 포트는 브라우저 localStorage |
| | `createCampaignSavePort({ storage?, now? })` → `{ load, save, reset }` | |
| | `parseSave(raw)`, `serializeSave(c, updatedAt)`, `validateCampaign`, `MIGRATIONS`, `SCHEMA_VERSION`, `SAVE_KEY`, `BACKUP_KEY` | |

`LoadResult.status`: `success`(+ `repaired`, `migratedFrom`) / `missing` / `invalid` / `futureVersion` / `unavailable`.
`SaveResult`: `{ ok: true, bytes }` 또는 `{ ok: false, reason: 'unavailable'｜'quota'｜'futureVersion'｜'error' }`.

### 화면·통합 쪽 사용 순서 (작업 A·C 참고)

1. 타이틀: `load()` → `success`면 이어하기, `missing`이면 `newCampaign(seed)`. `invalid`·`futureVersion`이면 경고 후 사용자가 고르게 하고, 초기화는 `createCampaignSavePort().reset()`(원본은 `BACKUP_KEY`로 보존).
2. 불러온 캠페인에 `activeMission`이 있으면(런 도중 새로고침) `abandonActiveMission`으로 정리한다.
3. 기지 행동마다 결과의 `campaign`으로 상태를 바꾸고 `save()`.
4. 출격: `chooseMission` → `save()` → `launch`로 `createRunState(seed, balance, launch)`.
5. 런 종료: `applyMissionReport(campaign, report)` → `save()` → `debrief`로 디브리핑 화면.

## 규칙 요약 [잠정]

- **신병·능력치**: 이등병(`rookie`)으로 시작. 조준 60~70, 체력 90~110, 기동력 210~230 wu/s, 의지 30~45, 방어 0(시드마다 다름). 사격·명중 수는 작전마다 누적(명중 ≤ 사격으로 보정).
- **병과 배정**: 첫 진급(일병) 때 네 병과 중 무작위, 가중치 `1 / (1 + 명단의 그 병과 인원)`(적은 병과 우대). 병과 특성을 더한다(돌격 체력 +10·기동 +15, 중화기 체력 +10·기동 −20·방어 +5, 저격 체력 −10, 지원 기동 +5).
- **진급**: 경험치 = min(처치, 60) + 결과 보너스(성공 30, 철수 10, 전멸 0). 계급 기준 40/120/250/420/650/950/1350(일병~소령). **작전당 최대 1계급**(남은 경험치는 이월). 진급마다 병과 성장 범위만큼 조준·체력·의지·기동력 상승(조준·의지 상한 100).
- **능력**: 일병 = 병과 기본 능력 자동, 상병~대위 = 2택 1(고르지 않아도 출격은 막지 않는다), 소령 = 병과 최종 능력 자동(설계 3.2). 병장이 되면 병과별 별명이 붙는다.
- **장교**: 소위(4) 이상. 추모 명단에 `officer: true`로 남는다. 분대장·지휘 보너스는 시뮬레이션(작업 A)·화면(작업 C) 몫이다.
- **장비**: 재래식 무기·기본 방탄복은 무한 지급. 레이저·펄스 무기는 "단계 재고" 하나로 어느 병과든 자기 무기 종류를 쓴다(병과가 종류, 재고가 단계). 장착하면 재고에서 빠지고, 교체·해제하면 돌아온다. 출격 중인 대원은 장비를 바꿀 수 없다.
- **연구 → 제작**: 연구는 비용을 먼저 내고 작전마다 1 진행, 한 번에 하나. 레이저는 스토리 2 이후, 펄스는 레이저 + 스토리 3 이후 + **노획한 외계 무기 2개**(포획·회수 작전 성공마다 1개, 설계 5.2의 노획 조건).
- **분대 확장**(장교 훈련 시설): 5명(시료 60·합금 15, 소위 이상 보유), 6명(시료 100·합금 40·핵심 2, 대위 이상 보유) — 설계 3.2.
- **장교 훈련 과제**(설계 3.2의 나머지): 야전 재활 과정(부상 기간 −1, 최소 1, 소위), 선발 입대 과정(새 신병이 일병으로 입대: 병과 배정·기본 능력, 소위), 전투 사후 분석(처치 경험치 상한 +20, 중위). 한 번 이수하면 끝까지 유지된다.
- **분대장**: 출격 분대에서 계급이 가장 높은 장교. 같은 계급이면 출격 순서가 앞선 대원. 지휘 보너스 수치·적용은 시뮬레이션 몫이다.
- **실효 능력치**: 방어구·소형 장비 효과(체력, 피해 감소 → 방어 %, 조준, 기동력)를 더한 값은 표시용 `effectiveStats`로만 계산한다. 런에 넘기는 `DeployedSoldier`는 기본 능력치이고, 시뮬레이션이 `findItem(id).effect`를 직접 더한다(이중 적용 방지). 무거운 방어구는 기동력이 준다(강화 방호복 −5, 외계 합금 장갑 −10).
- **미션**: 목록 = 다음 스토리 미션(챕터 데이터가 있을 때만) + 일반 3개(원작처럼 세 곳, `SUPPORTED_MISSION_KINDS` 안, **서로 다른 권역**의 지역). 지역·권역은 id를 가진 데이터(`REGIONS`, `AREAS`, `findRegionByName`)라 전략층이 지역 공포(고르지 않은 곳 +2, 같은 권역 +1, 고른 곳 감소)를 넣을 때 그대로 쓸 수 있다. 일반 미션을 고르면 나머지 일반 미션이 사라지고 그 `threatOnIgnore`(난이도 1·2 → 1, 3 → 2) 합만큼 위협도 상승. 스토리 미션을 고르면 일반 미션은 남는다. 일반 미션이 다 떨어지면 결과 반영 때 새로 만든다.
- **결과 반영**: 출격하지 않은 부상자 회복 1 진행 → 전사자 처리(명단 삭제, 추모 등록, 장착 장비 분실) → 생존자 기록·경험치·부상(1 + 쓰러진 횟수 + 받은 피해/100, 1~5작전)·진급 → 자원(성공: 보상 + 수거, 철수: 수거만, 전멸: 없음) → 노획물(성공한 포획·회수) → 위협도(철수 +1, 전멸 +2, 일반 미션 성공 −1, 0 미만 없음) → 스토리 진행 → 연구 진행 → 기록 → 목록 갱신.
- **결정성**: 캠페인은 `(seed, rngCounter)`만 저장하고 무작위가 필요할 때마다 섞은 시드로 `core/rng.ts`의 `Rng`를 새로 만든다. 저장·불러오기 뒤에도 같은 결과가 나온다(테스트로 확인).
- **저장**: 키 `survivors-lab:save:campaign`, `schemaVersion: 2`, `contentVersion: 'squad-meta-1'`. 순차 마이그레이션 표 `MIGRATIONS`: 1 → 2는 장교 훈련 과제 `training`과 요격기 명단 자리 `interceptors`(계약의 `InterceptorRecord[]`, 지금은 항상 빈 배열)를 더한다. 여러 단계 연쇄는 가상의 2 → 3으로 테스트했다. 전략층·연구 확장도 같은 방식으로 필드를 더한다. 미래 버전은 읽지도 덮어쓰지도 않는다. 손상된 저장은 덮어쓰기 전에 `BACKUP_KEY`로 옮긴다. 알 수 없는 장비·연구·능력 ID는 지우지 않고 `campaign.quarantine`에 격리한다(능력이 빠지면 그 계급은 다시 고를 수 있다). 저장소 예외(차단, 용량 초과)는 던지지 않고 결과로 알린다. 명단 20명·기록 100개·추모 40명 기준 64KiB 미만 확인.

## 검증

- `npm run check` 통과: lint, vitest 전체 187개(메타 71개 포함), 빌드.
- `src/meta/probe.ts`에 `Math.random`·`localStorage`를 넣으면 lint 오류, `src/meta/storage.ts`는 예외임을 stdin lint로 확인.
- 화면 연결은 작업 C·A 범위라 브라우저 확인은 하지 않았다.

## 결정과 근거 (사용자 확인 필요, 모두 [잠정])

1. **작전당 1계급 제한**: XCOM: EU의 진급 감각을 따른 것이다([추정], 원작 규칙 미검증). 뱀서 특성상 처치 수가 많아 처치 경험치에 상한 60을 뒀다.
2. **무기 단계 재고를 병과 공용으로**: 계약 `Loadout.weaponTier`가 단계만 가지므로, 신병이 진급해 병과가 바뀌어도 무기 재고를 바꿀 필요가 없도록 했다. 원작은 무기 종류별로 따로 제작한다.
3. **연구 시간 단위 = 작전 수**: 기지에 날짜 개념이 없어 작전을 시간 단위로 썼다.
4. **스토리 미션 선택 시 일반 미션 유지**: "하나만 고를 수 있다"는 일반 미션끼리의 규칙으로 해석했다.
5. **런 도중 새로고침 = 전원 무사 철수**(`abandonActiveMission`): 관대한 처리다. 엄격하게(전원 전사 등) 바꿀지는 사용자 결정.
6. **일반 미션 성공 시 위협도 −1**: 설계 8절의 원작 규칙(대응한 지역 공포 감소)을 단일 위협도로 옮겼다. 원작의 "고르지 않은 곳 +2, 같은 권역 +1"은 전략층(지역·위성) 설계 전까지 `threatOnIgnore`(난이도 1·2 → 1, 3 → 2)로 단순화했다.
7. **소령 계급 능력은 고정 1개**: 설계 3.2 표의 "병과 최종 능력"을 고정으로 해석했다. 일병도 고정(병과 기본 능력)이라 2택은 상병~대위 5계급이다.
8. **챕터 4~7 chapterId 가안**: `ch4-night-of-fear`, `ch5-backtrace`, `ch6-nest`, `ch7-source`. 시뮬레이션이 챕터를 추가할 때 이 id를 쓰면 스토리 미션이 자동으로 열린다. 다른 id를 쓰면 `src/content/missions.ts`를 맞춘다.
9. **챕터 1은 섬멸(eliminate) 종류**로 표시(설계 8절: "지휘체 처치 → 탈출").
10. **표시명 원본은 `content.ts`**: 병과·계급·무기 단계·자원·미션 종류 이름은 작업 C가 `content.ts`에 둔 것을 쓰고, 메타 콘텐츠에는 규칙 데이터만 둔다(중복 정의 없음).
11. **계약 변경: `RunLaunch.campaignMods?`(`CampaignMods.bleedOutBonusSec?`)**: 장교 훈련 과제 "출혈 시간 연장"(분대 설계 3.2)을 런에 전달할 입력이 없었다. 총괄 세션이 선택 필드 추가를 승인했다(2026-12-18). 선택 필드라 기존 런 코드는 그대로 동작하고, 메타는 보정 값이 0보다 클 때만 필드를 채운다. 앞으로 캠페인 보정(파운드리 개량 등)은 이 객체에 선택 필드로 더한다.

## 미완료 / 후속

- 위협도 최대치의 결과(캠페인 패배 여부)는 미결정(설계 10절 4). `THREAT.display = 10`은 표시 기준일 뿐 규칙이 없다.
- 능력 40개와 장비 효과는 **ID·설명·수치 데이터만** 있다. 실제 효과 적용은 시뮬레이션(작업 A)이 ID로 해석해야 한다.
- 일반 미션의 런 구성(목표 수치·스폰)은 시뮬레이션이 `kind`·`difficulty`·`threat`로 만든다(일반 미션에는 `chapterId`가 없다).
- 멀티탭 동시 저장(storage 이벤트 감지)은 하지 않았다(ADR-003: 지원 대상 아님, 후속 안내).
- 캠페인 엔딩(스토리 7 완료) 처리 화면은 작업 C·A 범위. 메타는 `campaignComplete(c)`와 `debrief.campaignComplete`만 제공한다.
- 훈련 과제 "출혈 시간 연장"(`training_bleed_control`, +10초 [잠정])은 메타가 `RunLaunch.campaignMods.bleedOutBonusSec`로 넘긴다. 런에서 출혈 시간에 더하는 일은 시뮬레이션(챕터 시스템 세션)에 요청했다.
- 전략층(지역 공포·위성·월말 보고·요격 공중전·자금·기지 건설)은 설계 04 문서가 나온 뒤 범위다. 캠페인 상태에는 요격기 명단 자리만 있다.
- 폭발 처치 시 자원 드롭 감소(설계 5.2)는 시뮬레이션 규칙이다.
- 사용자 결정 18(XCOM식 장비 제작: 기술자 수 기준·속도, 자금 + 외계 자원 조합, 시간이 걸리는 제작, 파운드리, 회색 시장, 환불)은 제작 설계 문서(06, 작성 예정)가 나오면 반영한다. 지금 제작은 데이터 레시피 구조다: `ItemDef.craftCost`(자원) + `ItemDef.research`(해금 연구)로 정의하고 `craft(c, itemId, count)`가 즉시 재고를 더한다. 06이 나오면 레시피에 기술자 조건·자금·노획물 비용·제작 시간을 필드로 더하고, 진행 중 제작 목록을 저장 형식 마이그레이션으로 추가하면 된다.
- 사용자 결정 17(XCOM식 연구: 과학자·연구 시설이 속도를 정하고, 노획물·외계 시체·포로로 해부·심문·기술 분석 연구를 열고, 연구가 제작·시설·다음 스토리를 연다)은 연구 설계 문서(05, 작성 예정)가 나오면 반영한다. 지금 연구는 "작전 수 = 시간, 한 번에 하나, 노획물 소모(`costItems`), 스토리 진행 조건"의 단순형이고, 연구가 스토리를 여는 규칙은 아직 없다.
- 공통 계약 변경: 결정 11 참고.
