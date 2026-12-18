# 외계인 침공 2D 뱀서류 레퍼런스 및 에셋 조사
- 조사일: 2026-12-18 KST
- 상태: 공개 페이지 조사 완료 / 에셋 선정·다운로드·압축 파일 검사·실제 적용 미실시
- 적용: [사용자 결정](../decisions/2026-12-18-alien-invasion-2d.md), [기획](../design/01-alien-invasion-2d.md), [구현 명세](../tasks/02-alien-invasion-2d-theme.md)

## 1. 참고 작품 (직접 복제하지 않을 원리)
| 작품 / 출처 | 공개 설명에서 확인한 특성 | 적용할 설계 원리(제안) |
| --- | --- | --- |
| [XCOM 2 — 2K 공식](https://store.2k.com/game/buy-xcom-2-pc) | 저항군, 여러 적 종족, 임무·장비 연구와 개발 | 외계 침공의 압박감, 장비 기술 성장, 병과별 전투 역할. 턴제/엄폐/명중률 UI는 제외 |
| [XCOM 2 — Steam](https://store.steampowered.com/app/268500/XCOM_2/) | 불리한 전황에서 저항군을 재건한다는 설정 | 독자적인 인류 방위 세계관의 분위기 참고만 |
| [Alien Swarm: Reactive Drop — Steam](https://store.steampowered.com/app/563560/) | 탑다운 사격, 여러 병과·외계 생명체, 임무 전투 | 실루엣이 구별되는 외계 군집 및 역할 분화. 협동/수동 조준은 베껴오지 않음 |
| [Deep Rock Galactic: Survivor — Steam](https://store.steampowered.com/app/2321470/) | 싱글플레이 자동 사격, 외계 군집, 무기 강화 및 임무 목표 | 이동 기반 전투와 추가 보상의 선택; 자원 연구·위험 보상을 후속 후보로 |
| [Brotato — Steam](https://store.steampowered.com/app/1942280/) | 적 웨이브와 장비/성장 선택 | 짧은 런에서 빌드 차별화; 기존 프로젝트 조사와 연결 |
원작의 내부 엔진·코드나 실제 플레이/성능은 이번 조사에서 검증하지 않았다. XCOM의 상표, 캐릭터, UI·세계관·게임 추출 모델/팬아트는 프로젝트 에셋 후보가 아니다.

## 2. 2D 에셋 후보 (제작자/공개 배포 페이지 우선)
| 우선순위 | 링크 및 저자 | 확인된 구성/형식 | 표시 라이선스 | 적용 후보와 확인할 점 |
| --- | --- | --- | --- | --- |
| A | [Top-down Alien Bug Sprites — W_K_Studio](https://whiteknightstudios.itch.io/top-down-bug-sprites) | 2D 탑다운 외계 곤충 PNG, 무료 선택 가능 | CC0 1.0 | 일반 적의 실루엣 후보. 걷기 애니메이션 제공은 미확인이므로 정적 스프라이트 전제 |
| A | [Top-down Alien Bug Sprites #2 — W_K_Studio](https://whiteknightstudios.itch.io/top-down-alien-bug-sprites-2) | 외계 곤충 PNG 2개, 무료 선택 가능 | CC0 1.0 | 동일 제작자 적 변형 후보. 프레임 구조와 투명 여백은 실제 검사 |
| A | [Futuristic Tanks and Soldiers Topdown Pixel Art — aztrakatze](https://aztrakatze.itch.io/futuretanknsoldier) | 병사 3종(대기/이동), 탱크 4종, 드론 3종, 아이템/배경. Aseprite 제작, 다운로드 ZIP | CC BY 4.0 표시 | 병과·지원 드론 후보. 제작자는 구매 후 사용 및 재배포 시 출처 표시를 기재; 가격/조건·ZIP 내 라이선스를 확인하고 조건이 충돌하면 제외 또는 문의. 파일 포맷/프레임 크기 미확인 |
| A(대안) | [Free 2D Topdown Shooter Pack — 2DPIXX / Godot Asset Store](https://store.godotengine.org/asset/twodpixx/free-2d-topdown-shooter-pack/) | 도시 타일 121종, 회전형 병사·로봇 PNG 스프라이트 시트(걷기/사격/피격 및 일부 폭발) | [2차 목록](https://getassetpack.com/asset/oga-topdown-shooter-pack-0) CC BY 4.0 표시 | 비픽셀 플랫 스타일 시 대체 검토. 원 배포본 LICENSE를 확인하기 전 미채택. 크기가 큰 시트는 오프라인 축소 |
| B | [Sci-Fi Facility Asset Pack — MurphysDad](https://murphysdad.itch.io/sci-fi-facility) | 4방향 방호복/캐릭터, 시설 바닥, 벽, 애니메이션 장식·컴퓨터 | CC0 1.0 | 시설 맵·소품 후보. 표지의 별도 폰트는 포함되지 않음 |
| B | [Kenney Top-down Shooter — GDevelop](https://gdevelop.io/asset-store/free/kenney-top-down-shooter-kenney-top-down-shooter) | 병사·로봇을 포함한 40개 에셋(스프라이트/타일) | CC0 표시 | 빠른 임시 구현 대안. 원작자 파일/라이선스 재확인, GDevelop 전용 런타임 불필요 |
| B | [Pixel Shmup — Kenney](https://kenney-assets.itch.io/pixel-shmup) | 항공기·지형·UI 등 128+ 픽셀 스프라이트 | CC0 1.0 | 지원 장비나 공중 연출에 한해 검토. 플레이어용 보병 팩은 아님 |
| C | [Top-down Alien Bugs Sprites #3 — W_K_Studio](https://whiteknightstudios.itch.io/top-down-alien-bugs-3) | 개별 PNG, 페이지 최저 $1 | CC0 1.0 | 초기 필요 없음. 결제는 사용자 승인 전 하지 않음 |

위 표는 공개 설명과 라이선스 표시 비교이며 크기·색감·사용권·품질 완전 검증 아님. 특히 픽셀 병사와 플랫 곤충을 그대로 혼합하면 시각적 일관성이 깨질 수 있다. 최우선은 한 스타일로 자체 제작하거나 적합한 2D 팩 하나를 선정한 뒤 나머지는 보조로 사용. 무료 후보와 원본 자체 도형으로도 구현을 진행할 수 있다.

## 3. 에셋 채택 기준 및 권리
- 공개 저장소/정적 사이트는 원본과 변환 파일이 접근 가능하므로 단순히 무료 다운로드 가능하다는 이유로 커밋하지 않는다.
- [Creative Commons FAQ](https://creativecommons.org/faq/)는 CC 허가에 제3자 권리 확인이 필요할 수 있음을 설명한다. [CC0](https://creativecommons.org/publicdomain/zero/1.0/) 또는 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)의 재배포·수정·표기 조건을 원본 배포자의 파일과 비교한다.
- 실제 채택 때 제작자, 정식 다운로드 페이지, 확인일, 파일별 권리, 원본 라이선스 전문/링크, 변경 사항, 파일 해시, 재배포 허용 여부를 `public/assets/ATTRIBUTION.md` 등에 기록하고 필요 시 UI 크레딧도 제공. 공식/팬 제작 XCOM 모델은 채택하지 않는다.
- 아트 방식: 2D 탑다운 PNG(투명), 스프라이트 시트/타일셋. 원본 모델·FBX·GLB·3D 런타임은 필수로 쓰지 않는다. 정적 에셋만 가능하면 이동 bob/간단 플래시 등 자체 연출 적용, 애니메이션 프레임을 꾸며내지 말 것.
- 에셋 무결성·프레임·투명도 및 1280×720 화면에서 250개 적의 식별도를 실제로 검사한 후 결정. 출처 미확인 에셋이 필요하거나 시각 스타일이 맞지 않으면 자체 창작으로 대체한다.
