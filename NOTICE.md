# NOTICE: 라이선스와 출처

## 코드

이 저장소의 소스 코드(웹·iOS·CLI·MCP·스크립트)는 [MIT 라이선스](LICENSE)로 배포한다. 연구·상업 이용·수정·재배포 모두 자유이며, 저작권 고지와 라이선스 문구만 유지하면 된다.

## 저장소에 번들된 데이터

아래 파일은 코드가 아니라 **외부 기관이 제공한 데이터의 가공본**이며 MIT가 아니라 **각 원출처의 이용 조건**을 따른다. 재배포·재가공 시 출처 표시를 유지한다. 각 파일은 `scripts/` 아래 빌드 스크립트로 원본에서 재생성할 수 있다.

| 파일 | 내용 | 원출처 | 이용 조건 | 재생성 |
|---|---|---|---|---|
| `src/lib/data/osm-walk-nodes.json` | 전국 횡단보도·점자블록 노드 | © [OpenStreetMap](https://www.openstreetmap.org/copyright) 기여자 | **ODbL 1.0**. 이 파일은 OSM에서 파생한 데이터베이스(Derivative Database)이며 같은 ODbL 1.0으로 제공한다 | `scripts/build-osm-walk-nodes.mjs` |
| `src/lib/data/osm-walk-junctions.json` | 서울 일대(bbox 37.413~37.715, 126.764~127.184) 도로·보행로 교차점과 갈래 방위 | © [OpenStreetMap](https://www.openstreetmap.org/copyright) 기여자(BBBike 서울 추출본 경유) | **ODbL 1.0**. OSM에서 파생한 데이터베이스(Derivative Database)이며 같은 ODbL 1.0으로 제공한다 | `scripts/build-osm-walk-junctions.mjs` |
| `src/lib/data/korea-boundary.json` (+ 바이트 동일 사본 `ios/GildongmuKit/Sources/GildongmuKit/Resources/korea-boundary.json`) | 대한민국 국경(영해 경계) 링 — 서비스 커버리지 판정용 | © [OpenStreetMap](https://www.openstreetmap.org/copyright) 기여자 | **ODbL 1.0**. OSM에서 파생한 데이터베이스(Derivative Database)이며 같은 ODbL 1.0으로 제공한다 | `scripts/build-osm-walk-nodes.mjs` |
| `src/lib/data/audio-signals.json` | 서울 시각장애인용 음향신호기 위치 | 서울특별시, 서울 열린데이터광장 OA-15543 | 공공누리 제1유형(출처표시) | `scripts/build-audio-signals.mjs` |
| `src/lib/data/seoul-walk-network.json` | 서울 보행 네트워크의 횡단보도 위치·교차점과 갈래 방위(2020년 기준 구축) | 서울특별시 공공데이터, 서울 열린데이터광장 [OA-21208](https://data.seoul.go.kr/dataList/OA-21208/S/1/datasetView.do) 서울시 자치구별 도보 네트워크 공간정보 | 공공누리 제1유형(출처표시). 결과를 노출할 때 "서울특별시 공공데이터"를 사용한 결과임을 표시한다(열린데이터광장 이용약관 제10조③) | `scripts/build-seoul-walk-network.mjs` |
| `src/lib/data/seoul-place-names-en.json` | 서울 장소 이름의 영어 표기(한글 이름 키 → 영어, 13,741개) | 서울특별시 공공데이터, 서울 열린데이터광장 [OA-2475](https://data.seoul.go.kr/dataList/OA-2475/S/1/datasetView.do) 서울시 외국어 표기사전 | 이용허락범위 제한 없음(제3저작권자 없음). 결과를 노출할 때 "서울특별시 공공데이터"를 사용한 결과임을 표시한다(열린데이터광장 이용약관 제10조③). 앱은 이 이름이 보이는 검색 결과와 장소 상세 화면 끝에 출처 문장을 둔다 | `scripts/build-seoul-place-names-en.mjs` |
| `src/lib/data/voice-guides.json` | 서울 지하철역 음성유도기 위치 | 서울교통공사, 공공데이터포털 [15100171](https://www.data.go.kr/data/15100171/fileData.do) | 이용허락범위 제한 없음 | `scripts/build-voice-guides.py` |
| `src/lib/providers/data/congestion-areas.json` | 서울 실시간 도시데이터 영역의 구성 지점 좌표 | 서울특별시, 서울 열린데이터광장 실시간 도시데이터(OA-21285) | 공공누리 제1유형(출처표시) | `scripts/build-congestion-areas.mjs` |
| `src/lib/data/subway-stations.json` | 전국 도시철도역 좌표·노선 | 국가철도공단, 공공데이터포털 전국도시철도역사정보표준데이터 [15013205](https://www.data.go.kr/data/15013205/standard.do)(제공 형태가 "기관 자체 다운로드"라 파일 자체는 레일포털 data.kric.go.kr `detail.do?id=32`에서 받는다. 두 페이지는 같은 데이터셋이며 공공데이터포털이 등록 정본) | 이용허락범위 제한 없음·무료(공공데이터포털 표기, 2026-08-17 확인). ⚠ 레일포털 자체 이용약관에는 데이터셋별 라이선스 표기가 없고 "포털 사전 승낙 없는 영리행위 금지"(제15조②) 조항이 있으나 이는 포털 회원 서비스 조항이고, 데이터의 이용조건은 공공데이터포털 등록 조건(제한 없음)이 정본이다 | `scripts/build-subway-stations.py` |
| `src/lib/data/subway-quick-exit.json` | 서울 지하철 1~8호선 빠른하차 칸·문 | 서울교통공사, 공공데이터포털 [15143840](https://www.data.go.kr/data/15143840/openapi.do) | 이용허락범위 제한 없음 | `scripts/build-subway-quick-exit.mjs` |
| `src/lib/data/crosswalks.json` | 전국 횡단보도 위치·차로 수·연장 | 지방자치단체(소관 국토교통부·경찰청), 공공데이터포털 전국횡단보도표준데이터 [15028201](https://www.data.go.kr/data/15028201/standard.do) | 이용허락범위 제한 없음·무료(공공데이터포털 파일데이터 탭 표기, 2026-08-23 확인) | `scripts/build-crosswalk-seed.mjs` |
| `src/lib/providers/data/tago-cities.json` | TAGO 버스 도시코드 목록 | 국토교통부, 공공데이터포털 [15098534](https://www.data.go.kr/data/15098534/openapi.do) | 이용허락범위 제한 없음 | `scripts/build-tago-cities.mjs` |

⚠ **OSM 파생 파일을 공공데이터 파일과 한 파일로 병합하지 말 것.** 병합본은 ODbL상 파생 데이터베이스가 되어 공공데이터 쪽 조건과 충돌한다. 두 계열은 런타임에서만 합친다.

⚠ 저장소에 **넣지 않은** 데이터도 있다. 행정안전부 도로명주소 내비게이션용 DB는 인수 조건에 국외 반출 금지 조항이 있어 GitHub·Vercel 어디에도 올리지 않았다(`docs/BACKLOG.md` 참조). 유사 프로젝트를 시작할 때 공공기관 자료를 파일로 내려받아 저장소에 넣으려면 승인 화면·보안각서의 반출·재배포 조항을 먼저 읽는다.

## 런타임에 호출하는 외부 서비스

카카오·네이버·SK open API(Tmap)·ODsay·공공데이터포털·서울 열린데이터광장·Deepgram·Gemini·Perplexity 등은 각 서비스의 이용약관 아래 **사용자가 직접 발급한 키**로 호출한다. 이 저장소는 그 데이터를 저장하거나 재배포하지 않는다. 각 키의 발급처와 조건은 [`.env.example`](.env.example)과 [`CLAUDE.md`](CLAUDE.md) "API 키 현황"에 있다.

## 이름과 아이콘

"길동무"라는 이름, 앱 아이콘, App Store 등록, `gildongmu`·`gildongmu-mcp` npm 패키지명, `gildongmu.dodoplanet.space` 도메인은 이 프로젝트를 식별하는 것이라 MIT 라이선스의 대상이 아니다. 코드를 가져다 새 서비스를 만들 때는 다른 이름·아이콘·번들 ID·패키지명을 쓴다. 바꿔야 할 자리는 [`docs/FORKING.md`](docs/FORKING.md)에 있다.

## 서드파티 라이브러리

npm 의존성은 `package.json`·`package-lock.json`에, iOS 의존성은 `ios/Gildongmu.xcodeproj`에 선언돼 있고 각자의 라이선스(MIT·Apache-2.0·BSD·ISC 등)를 따른다.
