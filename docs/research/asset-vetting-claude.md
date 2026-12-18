# 외계인 침공 2D 에셋 후보 검증 (Claude)
- 조사일: 2026-12-18 KST
- 작성: Claude (side session)
- 상태: **공개 페이지 검증 완료 / 사용자 승인 대기** — 다운로드·구매·계정 생성은 하지 않았다. 압축 파일 내부(LICENSE 파일, 실제 프레임 크기, 투명 여백)는 확인하지 못했다.
- 대상: [외계인 침공 2D 에셋 조사](alien-invasion-2d-assets.md) 2절 후보
- 관련: [사용자 결정](../decisions/2026-12-18-alien-invasion-2d.md), [테마 적용 작업 명세](../tasks/02-alien-invasion-2d-theme.md)

## 0. 검증 방법과 한계
- 각 원 배포 페이지의 본문, `More information` 표(Asset license 행), 다운로드 목록(파일명·크기), 댓글 중 제작자 답글을 읽었다. 대표 이미지는 브라우저 화면으로만 보고 스타일을 판단했다.
- 페이지에 적히지 않은 값(프레임 크기, 프레임 수, 해상도 등)은 **[미확인]**으로 둔다. 스타일 판단은 썸네일 관찰에 기반한 것으로 확정값이 아니다.
- OpenGameArt(`opengameart.org`)는 자동 조회에서 HTTP 403을 반환해 2DPIXX 팩의 OGA 원본 페이지를 읽지 못했다.
- `https://kenney-assets.itch.io/top-down-shooter`는 404였다. Kenney Top-down Shooter는 kenney.nl 원 페이지와 GDevelop 목록으로 확인했다.
- 가격·라이선스 표시는 제작자가 언제든 바꿀 수 있다. 다운로드 직전에 다시 확인하고 확인일을 `ATTRIBUTION` 기록에 남긴다.

## 1. 후보별 검증 표

### 1-1. 라이선스·가격·권리

| 후보 (원 배포 페이지) | 가격 | 표시 라이선스 (원문) | 본문·제작자 추가 조건 | 재배포·수정 | 출처 표기 | 판정 |
| --- | --- | --- | --- | --- | --- | --- |
| [Top-down Alien Bug Sprites — W_K_Studio](https://whiteknightstudios.itch.io/top-down-bug-sprites) | Name your own price ($0 가능) | "Creative Commons Zero v1.0 Universal" | 본문 "Can be used Commercially". 제작자 댓글 답글도 CC0·상업 사용 가능 취지 | CC0이므로 허용. 페이지에 별도 금지 문구 없음 | 요구 없음 (권장 표기는 2-3절) | **사용 가능** |
| [Top-down Alien Bug Sprites #2 — W_K_Studio](https://whiteknightstudios.itch.io/top-down-alien-bug-sprites-2) | Name your own price | "Creative Commons Zero v1.0 Universal" | 본문 "use however you like" | CC0이므로 허용 | 요구 없음 | **사용 가능** |
| (참고) [Top-down Alien Bugs Sprites #3 — W_K_Studio](https://whiteknightstudios.itch.io/top-down-alien-bugs-3) | **최소 $1.00 USD** (구매해야 다운로드) | "Creative Commons Zero v1.0 Universal" | 본문 "License CC0" | CC0이므로 허용 | 요구 없음 | 결제 필요 → 이번 추천에서 제외 |
| [Futuristic Tanks and Soldiers Topdown Pixel Art — aztrakatze](https://aztrakatze.itch.io/futuretanknsoldier) | Name your own price | "Creative Commons Attribution v4.0 International" | 본문 USAGE: "Don't redistribute this asset pack anywhere without credit." / "Feel free to use in your game after purchasing." 제작자 댓글: 결과물 공유 시 "our team name" 표기 요청 | CC BY 4.0은 재배포·수정 허용이지만, 본문은 "구매 후 사용"을 조건처럼 적었다. $0 다운로드가 "구매"에 해당하는지 [미확인] | 필요. 단 표기할 **팀 이름이 페이지에 없음** [미확인] | **보류** — 라벨과 본문 조건이 어긋남. 유료 결제 또는 제작자 문의로 해소 전 미채택 |
| [Free 2D Topdown Shooter Pack — 2DPIXX (Godot Asset Store)](https://store.godotengine.org/asset/twodpixx/free-2d-topdown-shooter-pack/) | 무료 ("Download (3.60 MB)") | "Creative Commons Attribution 4.0" | "this is not a public domain release. Proper attribution is required" | CC BY 4.0: 재배포·수정·상업 이용 허용, 표기·라이선스 링크·변경 표시 필요 | **필수**. 페이지의 Attribution Note: "Jana Ochse (2DPIXX), www.2dpixx.de" | **사용 가능 (표기 의무)**. OGA 원본 페이지와 ZIP 내 LICENSE는 [미확인] |
| [Sci-Fi Facility Asset Pack — MurphysDad](https://murphysdad.itch.io/sci-fi-facility) | Name your own price | "Creative Commons Zero v1.0 Universal" | 본문 "use this however you like!", "Crediting to Murphy's Dad is appreciated but not necessary". 표지 이미지의 폰트는 팩에 미포함(별도 제작자) | CC0이므로 허용 | 요구 없음 (권장) | **사용 가능**. 표지 폰트는 사용 금지 |
| [Top-down Shooter — Kenney](https://kenney.nl/assets/top-down-shooter) (보조: [GDevelop 목록](https://gdevelop.io/asset-store/free/kenney-top-down-shooter-kenney-top-down-shooter)) | 무료 (기부 안내 후 "Continue without donating" 가능) | "CC0 License" | 원 페이지에 추가 조건 문구 없음 | CC0이므로 허용 | 요구 없음 | **사용 가능** |
| [Pixel Shmup — Kenney](https://kenney-assets.itch.io/pixel-shmup) (원: [kenney.nl](https://kenney.nl/assets/pixel-shmup)) | Name your own price / kenney.nl 무료 | "CC0 1.0 Universal" | itch 본문: 상업 포함 모든 프로젝트 사용 가능, 허락 불필요, 표기 불필요(권장) | CC0이므로 허용 | 요구 없음 (권장) | **사용 가능** |

> 공통: itch.io 페이지 `Content` 행에 W_K_Studio 3종, aztrakatze, Pixel Shmup 모두 "No generative AI was used"가 표시돼 있다. 이는 제작자 자기 표시이며 검증한 사실이 아니다.

### 1-2. 구성·형식·스타일

| 후보 | 다운로드 파일 (페이지 표시) | 구성 | 프레임 크기 / 애니메이션 | 아트 스타일 (썸네일 관찰) |
| --- | --- | --- | --- | --- |
| W_K Bug #1 | `Bugs topdown.png` 282 kB | 썸네일상 곤충형 외계 생물 약 9종 (3×3 배치) [수량 미확인] | 프레임 크기 [미확인]. 애니메이션 **없음**(댓글에서 요청에 "시도해 보겠다"는 답만 있음) | 고해상도 렌더/페인트풍, 어두운 갑각·붉은/노란 무늬. **픽셀아트 아님** |
| W_K Bug #2 | `bugz.png` 403 kB, `Bug Sheet.png` 385 kB | 썸네일상 4행×3열 약 12종(색 변형 포함) [수량 미확인]. 두 파일의 차이 [미확인] | 프레임 크기 [미확인]. 애니메이션 언급 없음 → 정적 전제 | #1과 같은 고해상도 렌더풍. "removed green outer glow" 업데이트 |
| aztrakatze | `tanknsoldier.zip` 93 kB | 탱크 4(애니메이션), 병사 3(idle·walk), 보너스 드론 3·아이템 3(애니메이션), 장애물 포함 배경 | 프레임 크기·프레임 수 [미확인]. Aseprite 제작이나 .ase 포함 여부 [미확인]. 사격·사망 애니메이션 언급 없음 | 작은 저해상도 **픽셀아트**, 귀여운(치비) 비율, 보라·주황 계열 |
| 2DPIXX | ZIP 3.60 MB (파일명은 2차 목록 기준 `2dpixx_-_free_2d_topdown_shooter_pack.zip` [원본 미확인]) | 도시 타일 121종, 병사 시트 3장, 전투 로봇 시트 4장 | 타일 264×264 px, 병사 프레임 275×275 px(Walk·Shoot·Hit), 로봇 프레임 750×750 px(Walk·Shoot·Hit·Explode). "Rotatable (Flat Direction)" = 한 방향 그림을 회전해 쓰는 방식. 프레임 수 [미확인] | **벡터 기반 플랫 렌더 PNG**, 고해상도. 회색 금속 바닥 타일, 거미형 다리 로봇. 원래 테마는 "post-apocalyptic" |
| MurphysDad | `sci-fi-facility-asset-pack.zip` 28 kB | 스파이·방호복(Hazmat) 캐릭터 4방향 이동 + "confusion" 스프라이트, 정지 캐릭터 여러 종, 시설 벽·바닥 타일, 애니메이션 오브젝트(컴퓨터, 전기 게이트, 발광 구체, 버튼), 메뉴 오버레이, 장식물 | 타일·스프라이트 크기 [미확인] (28 kB로 보아 저해상도). 프레임 수 [미확인] | 레트로 **픽셀아트**, 회색 금속 시설 타일, 경고 표시 |
| Kenney Top-down Shooter | ZIP 크기 [미확인] | 580 에셋(2016-01-28 공개). GDevelop 부분집합 기준 캐릭터 Hitman·Man Blue/Brown/Old·Robot·Soldier·Survivor·Woman Green·Zombie, 상자·통·나무 등 소품, 무기 3, 바닥(아스팔트·콘크리트·잔디·나무 바닥 등) | 타일 64×64 (GDevelop 타일맵 이름 기준) [원본 미확인]. 캐릭터 자세·애니메이션 [미확인] | **플랫(벡터풍)**, 밝은 색, 일상·도시 소재. 외계 생물 없음 |
| Kenney Pixel Shmup | `kenney_pixelshmup.zip` 124 kB | 128+ 스프라이트: 항공기, 지형, UI, 타일시트와 개별 스프라이트 | **16×16** (kenney.nl 표시). 애니메이션 [미확인] | **픽셀아트** 16px, 비행기·우주선 중심. 보병 없음 |

## 2. 추천 조합

필요 범위: 플레이어 요원 1종, 일반 적 3종 실루엣(추격형·고속형·중장형), 보스 1종, 바닥 타일. 원칙: 한 스타일로 통일하고, 모자라는 부분은 같은 스타일로 자체 제작한다.

### 2-1. 추천안 A (1순위) — 고해상도 플랫/렌더 계열: 2DPIXX + W_K 곤충

| 역할 | 에셋 | 처리 |
| --- | --- | --- |
| 플레이어 요원 | 2DPIXX 병사 (275 px, Walk·Shoot·Hit) | 오프라인으로 축소(예: 48~64 px 높이 [잠정]). 회전형이라 이동 방향 회전에 맞음. 헬멧·색은 자체 리컬러 가능(CC BY 변경 표시) |
| 추격형 적 | W_K #1 또는 #2 중 몸통이 둥글고 다리가 짧은 개체 | 정적 1장. 걸음 흔들림·크기 펄스는 코드 연출 |
| 고속형 적 | W_K #2 중 가늘고 긴 개체 | 정적. 작게 축소, 이동 잔상은 코드 연출 |
| 중장형 적 | W_K #1 중 붉은 집게·큰 갑각 개체 | 정적. 크게 축소, 피격 플래시 코드 연출 |
| 보스 | 2DPIXX 전투 로봇 (750 px, Walk·Shoot·Hit·Explode) — "외계 전쟁 기계"로 재해석, 또는 W_K 개체를 크게 키워 자체 리컬러 | 로봇안은 폭발 애니메이션까지 있어 연출 비용이 낮다. 테마 적합성(인류측 로봇처럼 보임)은 사용자 판단 필요 |
| 바닥 타일 | 2DPIXX 도시 타일 중 회색 금속 바닥 (264 px) | 축소 후 반복 배치. 1280×720 화면에서 적 250마리 식별도 확인 필요 |
| 자체 제작 | 투사체·XP 보석·UI 아이콘, (필요 시) 보스 | 기존 Canvas 도형 유지 |

- 권리: CC BY 4.0(2DPIXX) + CC0(W_K). 2DPIXX 표기 의무를 크레딧과 `ATTRIBUTION` 기록에 넣으면 된다.
- 위험: 2DPIXX는 외곽선이 분명한 플랫 벡터이고 W_K는 어둡고 세밀한 렌더풍이다. **완전히 같은 스타일은 아니다.** 다운로드 뒤 같은 배율로 나란히 놓고 비교해, 어긋나면 W_K 대신 2DPIXX 스타일로 외계 생물을 자체 제작한다(대체안 A′).
- 장점: 외계 적 실루엣까지 권리가 확인된 에셋으로 채울 수 있는 유일한 조합이다.

### 2-2. 추천안 B (대안) — 레트로 픽셀 계열: MurphysDad + 자체 픽셀

| 역할 | 에셋 | 처리 |
| --- | --- | --- |
| 플레이어 요원 | MurphysDad Hazmat 캐릭터 (4방향 이동) | 방호복 요원으로 사용. 사격 애니메이션 없음 → 총구 섬광 등 코드 연출 |
| 일반 적 3종 | **자체 제작** (같은 해상도·팔레트의 픽셀 외계 생물) | 추격형·고속형·중장형 실루엣을 직접 그림 |
| 보스 | **자체 제작** | |
| 바닥 타일 | MurphysDad 시설 바닥·벽 타일 | 그대로 사용 |
| 보조 | Kenney Pixel Shmup 16 px 중 드론·폭발 계열 일부 [적합성 미확인] | 해상도가 MurphysDad와 맞을 때만 |

- 권리: 전부 CC0. 가장 깔끔하다.
- 단점: 적·보스를 모두 자체 제작해야 해 작업량이 크다. MurphysDad 원래 테마가 잠입(stealth)이라 캐릭터가 전투원처럼 보이지 않을 수 있다 [실물 미확인].

### 2-3. 제외·보류
- **aztrakatze**: 라이선스 라벨(CC BY 4.0)과 본문 조건("after purchasing", 팀 이름 표기)이 어긋나고 팀 이름이 없다. 사용하려면 사용자가 결제 금액을 정하거나 제작자에게 문의해야 한다. 스타일도 치비 픽셀이라 A·B 어느 쪽과도 맞지 않는다.
- **Kenney Top-down Shooter**: 권리는 깔끔(CC0)하지만 밝은 일상·좀비 테마이고 외계 소재가 없다. 추천안 A의 바닥 대체 후보로만 남긴다.
- **W_K Bug #3**: 최소 $1 결제가 필요해 이번 추천에서 뺐다.

## 3. 다운로드할 파일 목록 (사용자 승인 대기)

> **상태: 사용자 승인 대기.** 아래 파일은 아직 받지 않았다. 승인 후 받아도 원본은 저장소 밖 임시 폴더에서 먼저 검사(LICENSE 파일, 프레임 크기, 투명도)하고, 채택한 파일만 변환해 커밋한다.

### 3-1. 추천안 A
| # | 파일명 | 출처 URL | 예상 크기 | 라이선스 |
| --- | --- | --- | --- | --- |
| A1 | `Bugs topdown.png` | https://whiteknightstudios.itch.io/top-down-bug-sprites | 282 kB | CC0 1.0 |
| A2 | `bugz.png` | https://whiteknightstudios.itch.io/top-down-alien-bug-sprites-2 | 403 kB | CC0 1.0 |
| A3 | `Bug Sheet.png` | https://whiteknightstudios.itch.io/top-down-alien-bug-sprites-2 | 385 kB | CC0 1.0 |
| A4 | 2DPIXX Free 2D Topdown Shooter Pack ZIP (파일명 `2dpixx_-_free_2d_topdown_shooter_pack.zip` [미확인]) | https://store.godotengine.org/asset/twodpixx/free-2d-topdown-shooter-pack/ (OGA 원본 추정 https://opengameart.org/content/topdown-shooter-pack-0 [미확인]) | 3.60 MB | CC BY 4.0, 표기: Jana Ochse (2DPIXX), www.2dpixx.de |

합계 약 4.7 MB. itch.io의 "Name your own price"는 $0 다운로드를 전제로 했으며, 결제 여부와 금액은 사용자가 정한다.

### 3-2. 추천안 B
| # | 파일명 | 출처 URL | 예상 크기 | 라이선스 |
| --- | --- | --- | --- | --- |
| B1 | `sci-fi-facility-asset-pack.zip` | https://murphysdad.itch.io/sci-fi-facility | 28 kB | CC0 1.0 (표지 폰트 미포함) |
| B2 (선택) | `kenney_pixelshmup.zip` | https://kenney-assets.itch.io/pixel-shmup | 124 kB | CC0 1.0 |

### 3-3. 크레딧 문구 초안 (채택 시)
- 2DPIXX (필수): `Free 2D Topdown Shooter Pack by Jana Ochse (2DPIXX), www.2dpixx.de — CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). 축소·리컬러 등 변경함.`
- W_K_Studio (권장): `Top-down Alien Bug Sprites #1·#2 by W_K_Studio — CC0 1.0`
- MurphysDad (권장): `Sci-Fi Facility Asset Pack by Murphy's Dad — CC0 1.0`
- Kenney (권장): `Pixel Shmup by Kenney (kenney.nl) — CC0 1.0`

## 4. 사용자 확인 필요
1. 추천안 A(2DPIXX+W_K, 외계 적까지 에셋으로 해결)와 B(MurphysDad+자체 픽셀, 전부 CC0) 중 어느 방향인지.
2. 3절 파일 다운로드 승인 여부. itch.io에서 $0로 받을지, 제작자 후원 금액을 낼지.
3. 보스를 2DPIXX 로봇으로 재해석할지, 자체 제작할지.
4. aztrakatze 팩을 계속 고려할지 (결제·문의 필요).
