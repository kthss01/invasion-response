# 2026-12-26 소형 장비 다시 만들기 (field-gear)

근거: `docs/design/19-modern-squad-combat.md` 6절, 작업 10. 브랜치 `claude/field-gear-6e1708`.
사용자: "부수장비도 폭탄 말고는 아직 다른거 잘 모르겟어 방패 같은것도 고민해보고 … 유용하게 폭탄도 크게 유용해보이진 않았어".

장비 24종의 표, 방패·폭탄의 규칙과 잰 값은 설계 6절에 있다. 여기에는 어디를 고쳤는지와 까닭만 적는다. 이름과 수치는 모두 [잠정].

## 한 일

| 명세 | 어디 |
|---|---|
| 들고 서는 방패 둘 (자리, 막기, 닳기, 다시 들기, 저절로 밀기, 강타) | `simulation/shield.ts` (새 파일), `balance.ts` `gear.shield` |
| 폭탄이 무기 단계와 분대 레벨을 따라 자람 | `simulation/items.ts` `blastGrowth`·`throwRadius`, `balance.ts` `items.blast` |
| 겹치는 장비 정리, 옛 저장 옮기기 | `content/items.ts` `MERGED_ITEMS`, `meta/save.ts` |
| 추진 보조 장치를 분대 도약으로 | `simulation/gear.ts` `startThrust`·`updateThrust` |
| 버튼 장비가 한 일을 이벤트로 | `itemResult` (`gear.ts` `GearTally`) |
| 지금 쓰면 좋은 때의 판단과 결과 글 | `presentation/tactical/itemAdvice.ts`, `itemResults.ts` |
| 단추의 빛, 까닭, 결과, 방패 내구 | `tacticalControls.ts`, `tactical.css` |
| 처음 드는 장비의 무전 | `guide/ruleGuide.ts` |
| 장비 창의 "언제 쓰나" 그림과 한 문장 | `content/gearGuide.ts`, `loadout/view.ts` `gearBox`, `stage/scenes/gear*.ts` |
| 전장의 방패 그림과 효과, 아이콘, 품목 모형 | `presentation/shieldView.ts`, `gearView.ts`, `itemIcons.ts`, `gearModels.ts` |
| 테스트 모드 카드 `gear-shield` | `sandbox/scenarios.ts` |

## 결정과 까닭

- **수류탄이 약해 보인 까닭은 피해가 아니라 넓이였다.** 피해 성장을 8%에서 14%로 올려도 처치 수가 그대로였다. 그래서 피해는 8%로 두고 넓이를 키웠다.
- **언제 던지느냐도 컸다.** 봇이 적 6명에 바로 던지면 한 번에 11~12명, 단추가 빛날 때만 던지면 15~17명이다. 빛나는 기준은 폭발 넓이에 맞춰 함께 오른다.
- **자동 투척의 자리가 틀려 있었다.** 화면으로 보다가 찾았다. 적이 24명을 넘으면 앞의 24명만 후보로 봐 드문 쪽으로 던졌다(`densestEnemy`). 고르게 뽑게 고치니 한 번에 22~24명이 됐다.
- 갑주 방패는 새 연구를 만들지 않고 옛 갑주 보강판의 해금 키를 이어받았다. `content/research.ts`는 base-pace가 맡으므로 고치지 않았다.
- 방패는 초반에 거의 깨지지 않는다(D3 0번). 위협 7~9에서는 1분에 0.7~1.3번 깨지고 시간의 74~88% 동안 들고 있다.
- 막을 때마다 나는 소리는 초당 여러 번 나서 넣지 않았다. 깨질 때와 다시 들 때만 난다.

## 재는 법

```
node scripts/gear-throws.mjs --advice --cells D3,F6,G7 --seeds 2
node scripts/gear-throws.mjs --cells F6,G7 --seeds 2 --old only
```

`--advice`는 단추가 빛날 때만 쓰고, `--gear riot_shield,flashbang,…`로 대원마다 들 장비를 바꾼다. 칸마다 40초에서 끊는다.

## 확인

- `scripts/e2e-gear.mjs`: 새 카드 `gear-shield`와 `shift-gadgets`·`shift-gear`·`gear-brood`에서 방패, 수류탄, 섬광탄, 연막, 장갑판, 억제제를 쓰고 화면을 눈으로 봤다. `scripts/e2e-loadout.mjs`: 장비 창이 1366×768과 1024×768에 스크롤 없이 들어간다.
- 단위 시험: `tests/shield.test.ts`(새로)와 장비·쿨타임·저장·장면·품목 그림·소리·장비 창. 전체 시험은 돌리지 않았다(합친 뒤 총괄이 한 번).
- 장면 24장은 여섯 순간씩 뽑아 봤다.

## 남은 것

- 난이도 전체에 준 영향은 재지 못했다. 수류탄이 세지고 새 캠페인에 방패가 하나 들어가므로, 합친 뒤 난이도 시뮬레이션을 한 번 보는 것이 좋다.
- 방패가 막을 때의 전용 소리, 실제 사람이 해 본 느낌.
