# 작업 10 — 현대전 분대 개편

- 작성: 2026-12-26, 총괄 세션
- 규칙: [19 문서](../design/19-modern-squad-combat.md). 결정 108~121
- 브랜치: `feature/modern-squad`. 세션마다 이 브랜치에서 갈라져 나가고 총괄이 여기로 합친다. **`main`에는 사용자가 말할 때만 합친다**

## 1. 나누기

| 묶음 | 세션 | 맡는 것 | 고치는 파일 (여기 밖은 꼭 필요한 줄만) | 상태 |
|---|---|---|---|---|
| 1차 | class-rules | 2절 병과 7종, 스킬 찍기, 의무병 드론, 돌격병 | `content/classes.ts`, `simulation/abilities.ts`, `meta/promotion.ts`, `meta/save*.ts`, `presentation/skilltree/`, 병과별 `Record<ClassId>` | 합침 (2026-12-26) |
| 1차 | guns | 3절 총기 | `content/guns.ts`, `balance.ts`의 `squadWeapons`, `simulation/weapons.ts`·`gunStats.ts`, `fx/weaponFx.ts`, 장비 화면의 총 부분 | 합침 (2026-12-26) |
| 1차 | squad-support | 4절 분대 스킬 | `content/squadSpecialties.ts`, `simulation/squadSkill.ts`, `fx/squadSkillFx.ts`, 분대 스킬 HUD | 합침 (2026-12-26) |
| 1차 | ground-growth | 5절 지원 화기, 강화, 줍는 물건 | `content/survivorShift.ts`, `simulation/shift*.ts`, `presentation/shift/` | 합침 (2026-12-26) |
| 1차 | field-gear | 6절 소형 장비 | `content/items.ts`, `simulation/items.ts`·`gear.ts`, `presentation/gearView.ts`, 전투 장비 단추 | 합침 (2026-12-26) |
| 1차 | civilians | 7절 시민 | `simulation/bystanders.ts`와 구조 목표, `presentation/bystanderView.ts`, `content/rescueMission.ts` | 합침 (2026-12-26) |
| 1차 | base-pace | 9절 건설·연구 | `content/facilities.ts`·`research.ts`, `meta/research.ts`·`base.ts`·`facilities/`, 기지·연구 화면 | 합침 (2026-12-26) |
| 1차 | squad-roster | 8절 분대 인원, 편대 안내 | `content/squads.ts`, `meta/squads.ts`·`fatigue.ts`·`air.ts`, `presentation/squads/`·`hangar/`·`loadout/`의 편성 부분 | 합침 (2026-12-26) |
| 1차 | crash-maps | 12절 추락 현장, 불시착, 선체 안 | `content/debrisMission.ts`·`interiors.ts`, `src/interior/`, 추락지 작전 정의, `presentation/terrain/`·`interiorView.ts`, 공중전 결과 → 작전 연결 | 합침 (2026-12-26) |
| 2차 | class-art | 새 병과의 전장 모습, 초상화, 기지 그림 | `presentation/portrait/`·`soldier/` | 합침 (2026-12-31) |
| 2차 | skill-show | 10절 스킬이 보이게 | `fx/callout.ts`·`classFx.ts`, `renderer.ts`의 순서 | 합침 (2026-12-31) |
| 2차 | smooth | 11절 끊김 | 그리기와 갱신 전반 | **고침** 2026-12-31, `feature/smooth` ([일지](../worklogs/2026-12-31-smooth.md)) |

## 2. 모두 지킬 것

- 응답, 주석, 커밋, 문서는 한국어. 코드 이름은 영어.
- 시험은 바꾼 것 위주. 전체 검사는 합친 뒤 총괄이 한 번 한다. 성공은 요약만 보고 실패만 자세히 본다.
- 설계와 디자인을 우선하고 지나친 검증은 하지 않는다. 난이도 시뮬레이션은 1분 안팎으로 몇 번만.
- 그림, 화면, 효과는 Agent 도구에서 `model: "fable"`로 맡긴다. 같은 파일을 동시에 고치지 않는다.
- `content/balance.ts`, `simulation/state.ts`, `squad/contract.ts`, `simulation/simulation.ts`는 여럿이 만진다. 자기 줄만 더하고 정렬이나 이름 바꾸기를 하지 않는다.
- **저장 형식 번호는 class-rules만 올린다.** 다른 세션은 없어도 되는 필드로 더하고, 없으면 기본값으로 읽는다.
- `simulation`·`air`·`core`·`meta`·`content`에서 DOM, `Math.random`, `Date.now`를 쓰지 않는다.
- 게임을 공개 주소에서 조작해 이길 수 있는 디버그 명령을 만들지 않는다. 에셋을 내려받지 않는다. 원작의 이름, 그림, 소리를 옮기지 않는다.
- 그 자리에서 정할 수 있는 이름과 수치는 정하고 [잠정]으로 적는다. 19 문서는 **자기 절만** 고친다. `docs/README.md`, `ROADMAP.md`, 결정 파일, 이 문서는 총괄이 고친다.
- 작업 일지는 `docs/worklogs/2026-12-26-<세션 이름>.md` 하나.
- 기능마다 커밋하고 자기 브랜치를 푸시한다. `main`과 `feature/modern-squad`에는 직접 푸시하지 않는다. 강제 푸시와 `git stash`를 쓰지 않는다.
- 끝나면 바뀐 것, 확인한 것, 확인하지 못한 것, 19 문서와 다르게 한 것을 짧게 보고한다.
