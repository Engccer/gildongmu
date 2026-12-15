# CHANGELOG

`gildongmu-mcp` 서버의 버전별 변경 이력. 날짜는 npm 발행일(KST) 기준이다.

도구는 REST 카탈로그에서 자동 생성되므로 `gildongmu` CLI와 버전·기능이 동조한다. 아래는 **도구 관점**으로 정리한 것이고, 명령 관점 이력은 [CLI CHANGELOG](https://github.com/Engccer/gildongmu/blob/main/packages/cli/CHANGELOG.md)를 본다.

형식은 [Keep a Changelog](https://keepachangelog.com/ko/1.1.0/)를 따르고 버전은 [유의적 버전](https://semver.org/lang/ko/)을 따른다.

---

## [Unreleased]

### 추가
- **`nearby-overview` 도구에 술집이 나온다.** `bullets`에 `kind: "bar"`가 카페 다음에 온다.

### 변경
- **`nearby-overview` 도구가 `lang`을 받는다.** `en`이면 가까운 역의 노선 이름 영문(`lineEn`)이 함께 온다. 한국어 필드는 그대로다.

## [0.13.0] - 2026-11-28

CLI와 버전을 맞춘다. 도구와 응답은 바뀌지 않았다(바뀐 것은 CLI `chat` 명령의 답변 모델이다).

## [0.12.0] - 2026-10-05

`route_walk`의 한국어 안내 문장이 바뀌므로 0.x 관례에 따라 minor로 올린다.

### 변경
- **`route_walk` 응답의 한국어 안내 문장이 앱과 같은 새 문장이 됐다**(MCP 서버가 `wording=2`를 붙인다). 회전과 그 뒤 할 일을 두 문장으로 끊고(`왼쪽으로 도세요. 그 후 …`), 횡단보도는 걷던 방향을 기준으로 시계 방향과 건너는 길 이름을 함께 말한다(`서울도시 건축전시관 앞에서 9시 방향으로 도세요. 그 후 세종대로를 건너세요.`). 이어진 횡단보도는 경로선으로 확실히 나뉠 때 하나씩 나눠 말한다. `lang: "en"` 문장은 그대로다.
- `route_transit` 응답의 대안 경로가 **이유가 있는 경로만** 실린다. `highlight`에 `leastWalk`·`busOnly`·`subwayOnly`가 더해졌다(종전 `fastest`·`fewestTransfers`). `displayIndex`는 옛 축(`fastest`·`fewestTransfers`)이 없는 대안에만 실리고 새 축만 가진 대안에도 붙으므로, 대안 이름은 `highlight`를 먼저 본다.
- `route_transit` 응답에 경로별 `summary.walkMeters`(도보 거리 m)·`vehicle`(`bus`·`subway`, 한 수단만 타는 경로에만)과 결과의 `requeryAxes`가 additive로 실린다. `requeryAxes`는 앱 화면의 재조회 버튼("버스만 타는 경로 찾기")용 신호이고, 이 도구에는 그 재조회 입력이 없다.
- `station_meta`가 `lang: "en"`이면 영문 운영기관 `operatorEn`을 additive로 싣는다.
- `places_search` 응답에서 지하철역 장소의 `nameRoman`이 로마자 음차(`Yeouidoyeok 5hoseon`) 대신 영문 역명(`Yeouido Station, Line 5`)이다.
- `route_car` 응답의 안내 문장에서 1km 이상 거리를 km로 말한다(`삼일대로를 따라 1.606km 이동`). 1km 미만은 종전처럼 m다.

## [0.11.0] - 2026-09-23

기본 동작(`route_walk`의 기본 경로)이 바뀌므로 0.x 관례에 따라 minor로 올린다.

### 추가
- `route_walk` 도구가 `variant` 인자를 받는다. `shortest`면 최단 경로(서버 2026-09-23부터 ko는 카카오 최단, 카카오 장애 시 Tmap 최단, en은 Tmap 최단). 생략하면 앱 화면 첫 줄과 같은 경로 종류다.

### 변경
- **`route_walk`의 기본 경로가 앱 화면 첫 줄과 같은 경로 종류가 됐다.** `variant`를 생략하면 ko는 최단 경로(종전 큰길 우선)이고, `accessible: "true"`는 종전처럼 계단 회피 경로, `lang: "en"`은 종전처럼 Tmap 추천 경로다. 서버의 무파라미터 기본 응답은 바뀌지 않았다(MCP 서버가 `variant=shortest`를 붙인다).

## [0.10.0] - 2026-09-02

### 추가
- **`lang` 입력을 `route_walk`·`route_transit`·`station_meta`·`station_timetable`·`subway_arrival`·`nearby_subway`에도 노출한다**(종전 `places_search`·`route_car`뿐). `en`이면 영문 안내 문장과 `*En` 필드(`lineNameEn`·`messageEn`·`linesEn`·`terminusEn` 등)가 함께 실린다 — 한국어 필드는 조인 키라 그대로 남는다. 영어권 에이전트가 한국어 문장만 받던 상태를 닫는다.
- `station_metro_facilities`도 `lang`을 받는다(2026-09-02) — `en`이면 음성유도기 항목의 영문 노선명 `parts.lineEn`이 additive로 실린다. `station_facilities`(코레일)에는 `lang`이 없다. 서버가 그 라우트에서 영문을 만들지 않으므로 받을 수 있는 척하지 않는다.
- `route_transit` 응답의 지하철 구간에 **급행 정차역 집합 `expressStops`·`expressStopIds`**(급행 운행이 있는 노선에만 — 현재 9호선)와 **출구 번호 `exit`**(`board`·`alight`, 역 밖 진입·하차 구간에만)가 additive로 실린다. 조회 실패·미지 노선은 필드 부재.

### 변경
- `route_transit` 응답 지하철 환승 구간의 `quickExit`가 **`transfer`**(ODsay 빠른환승 문) 하나만 싣는다. 엘리베이터·계단 최근접 문은 최종 하차 구간에만 남는다 — 환승역에서 환승 통로 대신 출구 옆 문을 고르던 결함의 수정.

## [0.9.0] - 2026-08-25

### 추가
- **`nearby-overview`** 도구: 좌표 1km 안을 한눈에 보기(대중교통·식당·카페·아이 놀 곳·문화 행사·무장애 관광지 6불릿, 불릿마다 가까운 곳 거리순 명명). 조각별 실패는 응답 안에 플래그로 남는다.
- `route-walk`·`route-car` 도구에 경유지 1개 **`via`**(`위도,경도`). 응답 `waypoint.stepIndex`가 경유지 도착 뒤 첫 단계다. `route-transit`에 `via`를 주면 대중교통은 경유지를 지원하지 않는다는 정직 응답(`unsupported: "waypoint"`).
- `route-transit` 응답의 지하철 구간에 **하차역 빠른하차**(`quickExit`: 엘리베이터·계단 최근접 칸·문)와 도보 구간의 거리·도착 지점 이름.
- `station-timetable` 응답의 노선별 **`coverage`**(`ok`·`noTrains`·`unknown`·`unavailable`). 0행 노선도 목록에 남고 `ok`만 `directions`가 비지 않는다.

### 변경
- 1km 이상 거리 표기를 소수 km 원값으로(`6.285km`), 자동차 총거리 1km 미만은 미터.
- `nearby-walk`의 제공 지역 판정을 국경 폴리곤으로 올렸다(국외 좌표가 "등록된 횡단보도 없음"으로 답하던 문제 해소).

## [0.8.0] - 2026-08-02

### 변경
- `nearby-bus`가 0건일 때 **미제공 지역과 반경 밖을 구분**해 응답한다. 조회 반경이 약 700m 고정이라 0건 대부분은 미제공이 아니라 정상적인 반경 밖이었다.
- `nearby-subway`가 0건이면 **최근접 역과 거리**를 함께 반환한다.
- `nearby-bike`·`nearby-events`에 지역별 미제공 표기를 더했다.

### 수정
- 심야에 `nearby-subway`가 근처 역을 통째로 누락하던 문제. 이제 역은 항상 반환하고 운행 상태를 4가지(운행 중·운행 종료·조회 실패·정보 없음)로 구분한다.
- 좌표 인자를 빠뜨렸을 때 "서비스 지역 밖"으로 잘못 응답하던 문제. 빈 값이 좌표 0으로 해석되고 있었다.

## [0.7.0] - 2026-08-01

### 추가
- `nearby-congestion`: 서울 실시간 인구 혼잡도.
- `nearby-events`: 오늘 진행 중인 근처 문화행사(서울).
- `route-walk`에 계단 회피 인자를 더했다. 무계단 경로가 없으면 기본 경로와 함께 그 사실을 응답에 싣는다.
- `route-transit` 구간에 운행 시간 밖 표기를 더했다.

## [0.6.1] - 2026-07-30

### 수정
- `serverInfo.version`이 실제 설치 버전이 아니라 `0.5.0`을 보고하던 문제.
- `route-car` 안내에서 거리 `0`이 중복 표기되던 문제.

## [0.6.0] - 2026-07-29

### 추가
- 대한민국 밖 좌표에 서비스 지역 밖 마커를 실어 응답한다(오류 아님). 좌표가 필요 없는 도구는 전 세계에서 그대로 동작한다.

## [0.5.0] - 2026-07-28

### 추가
- `nearby-walk-infra`: 보행 인프라(음향신호기·횡단보도·점자블록). 도구 24종이 됐다.

### 변경
- **기본 API 주소가 `https://gildongmu.dodoplanet.space`로 바뀌었다.**

## [0.4.0] - 2026-07-22

### 추가
- `station-timetable`: 도시철도역 첫차·막차.
- `station-metro-facilities`에 음성유도기·엘리베이터 보강 그룹, `station`에 배차간격을 더했다.

## [0.3.0] - 2026-07-21

### 추가
- `route-walk`: 도보 경로 브리핑.

## [0.2.0] - 2026-07-20

### 제거
- **`attractions-search` 도구를 제거했다**(호환성 깨짐). 장소 검색이 정확도순으로 바뀌면서 중복이 됐다. `places-search`를 대신 쓴다.

## [0.1.0] - 2026-07-16

첫 공개 발행.

- stdio MCP 서버. REST 카탈로그에서 도구를 자동 생성하므로 CLI와 항목이 1:1로 대응한다.
- 장소·주소 검색, 내 주변 7종, 역 정보·실시간 도착, 버스 노선, 경로 브리핑, 날씨·공기질, 현재 위치 정위, 무장애 관광지.
- 계정·토큰 없이 공개 REST API를 호출한다.

[0.8.0]: https://www.npmjs.com/package/gildongmu-mcp/v/0.8.0
[0.7.0]: https://www.npmjs.com/package/gildongmu-mcp/v/0.7.0
[0.6.1]: https://www.npmjs.com/package/gildongmu-mcp/v/0.6.1
[0.6.0]: https://www.npmjs.com/package/gildongmu-mcp/v/0.6.0
[0.5.0]: https://www.npmjs.com/package/gildongmu-mcp/v/0.5.0
[0.4.0]: https://www.npmjs.com/package/gildongmu-mcp/v/0.4.0
[0.3.0]: https://www.npmjs.com/package/gildongmu-mcp/v/0.3.0
[0.2.0]: https://www.npmjs.com/package/gildongmu-mcp/v/0.2.0
[0.1.0]: https://www.npmjs.com/package/gildongmu-mcp/v/0.1.0
