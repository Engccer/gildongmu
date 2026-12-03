# 영어 채팅 답의 요금 표기와 도구 결과의 영문 필드 (E94, 2026-12-02)

모델 전환 판정이 아니라 지시문 한 줄과 도구 결과 필드 추가의 실호출 확인이다. 하네스는 `npm run eval:ab`이고, 케이스에 `locale`을 지정할 수 있게 했다(지정이 없으면 종전처럼 한국어). 모델은 정식판 선택지 둘(`gpt-6.1-terra@none`, `gemini-3.6-flash`)이다. 위치는 서울시청이다.

## 1. 요금 표기 (웹 점검 W11)

영어 용어표는 통화를 「1,550 won」으로 적는다(`docs/PATTERNS.md` 「영어 문구는 용어표를 따른다」). 지시문에 영어일 때만 싣는 한 줄을 더했다.

> - 금액은 "1,550 won"처럼 숫자 뒤에 won을 붙여 적는다.

한국어와 다른 언어의 지시문은 바이트 단위로 그대로다(`system-instruction.test.ts`가 잠근다). 그래서 한국어 회귀 묶음은 다시 돌리지 않았다.

| 판 | 결과 파일 | 실행 | ₩ 또는 KRW | won |
|---|---|---|---|---|
| 전(한 줄 없음) | `2026-12-02-e94-chat-fare-before.json` | 3케이스 × 2모델 × 2회 = 12 | 12 (Terra는 「₩1,550」, Gemini는 「1,550 KRW」) | 0 |
| 후(한 줄 있음) | `2026-12-02-e94-chat-fare-after.json` | 3케이스 × 2모델 × 3회 = 18 | 0 | 18 |

케이스: `91` 서울역에서 경복궁까지 지하철 요금(말한 출발지), `92` 강남역까지 대중교통 요금(현재 위치), `93` 남산서울타워까지 버스 요금. 답에 나온 금액은 모두 도구 값에 있었다.

## 2. 채팅 도구 결과의 영문 필드

영어 대화일 때 네 도구가 번역표(`src/lib/data-terms-en.ts`)의 영문 필드를 더해 준다. 투영은 라우트 `lang=en`과 같은 함수이고, 한국어 원문 필드는 그대로 둔다.

| 도구 | 더하는 필드 |
|---|---|
| `get_nearby_events` | `categoryEn`, `districtEn` |
| `get_bus_arrivals` | 도착마다 `routeTypeEn` |
| `get_bus_route` | `routeTypeEn` |
| `get_station_facilities` | 서울교통공사 `nameEn`, `parts.restroomTypeEn`, `parts.lineEn` |
| `get_nearby_overview` | 역 `lineEn`, 행사 `categoryEn`·`districtEn` (`e94c-data`의 `withOverviewTermsEn`, 실호출 없이 단위 테스트만) |

결과 파일 `2026-12-02-e94-chat-tool-terms-en.json`(4케이스 × 2모델 × 2회 = 16).

- 두 모델 모두 버스 종류, 시설 이름, 화장실 종류, 자치구를 영문 필드의 낱말로 말했다(「Trunk bus」, 「Airport bus」, 「Elevator」, 「Jung-gu」 등).
- 도구가 주지 않은 영문 분류나 종류를 지어낸 답은 없었다.
- Gemini는 버스 노선 답에서 영문 뒤에 한국어 원문을 괄호로 붙였다(「Trunk Bus (간선버스)」, 2회 중 2회). 정류소 이름의 괄호 한글은 종전 로마자 병기다.
- Gemini는 「blue bus」처럼 도구에 없는 색을 덧붙였다(2회 중 2회). 이번 변경 전에도 있을 수 있는 사전지식 덧붙임이라 이 기록에서는 판정하지 않는다.
- Gemini 답 하나(`94` 2회차)가 「thought」로 시작하는 계획 글을 답 앞에 그대로 내보냈다. 이번 변경과 무관한 모델 동작이다.
