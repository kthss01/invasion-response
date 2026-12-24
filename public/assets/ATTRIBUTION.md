# 그래픽·에셋 출처 기록

- 최종 갱신: 2026-12-18 KST (Claude Code, 외계인 침공 테마 P1 B안 에셋 적용)
- 이 파일은 배포 사이트(`/invasion-response/assets/ATTRIBUTION.md`)에도 함께 공개된다.

## 크레딧

- **Sci-Fi Facility Asset Pack** by Murphy's Dad (https://murphysdad.itch.io/sci-fi-facility) — CC0 1.0. 요원 캐릭터 색 치환, 바닥 장식으로 일부 사용.
- 그 밖의 그래픽(외계체·보스·에너지 시료·방어 드론·펄스 탄·바닥 아스팔트·효과)은 이 프로젝트의 자체 제작물이다.

## 외부 에셋 (사용자 승인: 2026-12-18 "B안 다운로드 승인")

| 파일 (`public/assets/` 기준) | 제작자 | 원 배포 페이지 | 확인일 | 라이선스 | 표기 의무 | 수정 내용 | SHA-256 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `sprites/guard_white_spritesheet.png` (64×112, 16px 셀) | Murphy's Dad | https://murphysdad.itch.io/sci-fi-facility | 2026-12-18 | CC0 1.0 ([전문](https://creativecommons.org/publicdomain/zero/1.0/)) | 없음(권장) | 파일은 원본 그대로. 실행 시 흰색 `#ffffff`→`#9fd0ff`, 회색 `#afafaf`→`#4f86c6` 색 치환. 0~3행(4방향 걷기)만 사용 | `071e3d0d752b628e369d6a9b254a8468cd5c00d832647ed8e796f74504ae11ae` |
| `tiles/tileset.png` (64×80) | Murphy's Dad | 위와 같음 | 2026-12-18 | CC0 1.0 | 없음(권장) | 파일은 원본 그대로. 금속 바닥판 1칸(2열 2행)만 바닥 장식으로 반투명하게 사용. 벽 조각은 장애물로 보일 수 있어 미사용 | `c817f7b30343133dc98d103f2f6760e42d9c86a1e4e601984f8c195d1b1cafaf` |
| `tiles/doodads_spritesheet.png` (96×80) | Murphy's Dad | 위와 같음 | 2026-12-18 | CC0 1.0 | 없음(권장) | 파일은 원본 그대로. 초록 얼룩(외계 오염 흔적)·위험 줄무늬·방사능/경고 표지·환기구·파편 칸만 바닥 장식으로 반투명하게 사용. 붉은 혈흔·상자 미사용 | `4a8bc6b7bec3363414a2306592642af306d7640b2f1b46b265daaef152eabf62` |

검사 기록 (원본은 저장소 밖 임시 폴더에서 확인):
- 받은 파일: `sci-fi-facility-asset-pack.zip` 28,870바이트, SHA-256 `ca1bec0df8c8ff34d685ce81dc0ca89f94e45ac57e898c7b5aded383d5d26dcc`. itch.io "Name your own price"를 $0로 받음(결제·후원·계정 생성 없음).
- 압축 안 `README.txt`: "CC0 license", "use this however you like!", 제작자 표기는 권장이나 필수 아님.
- 압축 안 PNG 31장 모두 RGBA, 투명 배경(알파 0/255), 16px 격자, 장당 4~23색. 채택한 3장만 저장소에 넣었다.
- 표지 이미지의 폰트는 팩에 포함되지 않았고 사용하지 않는다.
- Kenney Pixel Shmup(B2)은 필요하지 않아 받지 않았다.

## 자체 제작 그래픽

| 대상 | 제작 | 형식 | 위치 |
| --- | --- | --- | --- |
| 군집체, 도약체, 갑각체, 침공 지휘체, 에너지 시료, 방어 드론, 펄스 탄 | 이 프로젝트의 코드(Canvas 2D 벡터 실루엣) | 실행 시 아트 1px = 월드 2단위로 래스터화 → 팔레트 양자화 → 1px 검은 외곽선. 16방향을 미리 굽는 픽셀 스프라이트(이미지 파일 없음) | `src/presentation/shapes.ts`, `src/presentation/sprites.ts`, `src/content/visuals.ts` |
| 바닥 아스팔트(잡티·이음매), 차선, 효과(충격파·처치·피격) | 이 프로젝트의 코드 | 실행 시 생성 | 같은 위치, `src/presentation/renderer.ts` |
| 장소별 전장 바닥(도로·건물 터·차·잔해·숲·농지·외계 구조물)과 안개·빛 | 이 프로젝트의 코드 | 실행 시 구획 단위로 생성 (이미지 파일 없음) | `src/presentation/terrain/` |
| 이미지 로딩 실패 시 폴백 그래픽 | 이 프로젝트의 코드 | 같은 실루엣을 벡터로 직접 그림 | 같은 위치 |

외부 에셋·원작 게임 자료·팬아트·생성형 이미지는 위 표 외에 쓰지 않았다.

## 외부 에셋을 추가할 때 지킬 것

후보와 권리 검토는 [에셋 조사](../../docs/research/alien-invasion-2d-assets.md)와 [에셋 후보 검증](../../docs/research/asset-vetting-claude.md)에 있다. 새 파일은 사용자 승인 후에만 받는다(다운로드·구매 포함).

- 추가하는 파일마다 위 표에 한 줄씩 남긴다(제작자, 원 배포 페이지, 확인일, 라이선스, 표기 의무, 수정 내용, SHA-256).
- 로딩 URL은 `import.meta.env.BASE_URL` 기준 상대 경로(`src/content/visuals.ts`의 `IMAGE_ASSETS`). 루트 절대 경로 금지.
- 로딩 실패 시 게임은 자체 그래픽으로 계속 진행돼야 한다(`sprites.ts` 폴백).
- CC BY 계열은 화면 크레딧과 이 파일 양쪽에 표기한다. XCOM 상표·캐릭터·UI·추출 모델·팬아트는 채택하지 않는다.
