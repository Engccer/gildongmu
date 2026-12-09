import { z } from "zod";

/**
 * 서버 전용 환경변수 검증.
 *
 * 모든 키는 선택(optional)이다 — 환경변수 없이도 dev 서버는 뜨고, 키가 없는 기능은
 * 게이트(`hasXKey()`)가 가린다. 가짜 데이터로 대신하지 않는다(장소 검색은 키가 없으면 실패하고,
 * 데모가 필요하면 `PLACES_PROVIDER=mock`을 명시한다).
 *
 * 키 체계 주의 (2025년 NCP Maps 개편 이후):
 * - NCP Maps (Geocoding/Directions/Static Map): 신규 "Maps" 상품의
 *   Client ID/Secret. REST 헤더 x-ncp-apigw-api-key-id / x-ncp-apigw-api-key.
 * - JS SDK(Dynamic Map): NCP_MAPS_CLIENT_ID만 ncpKeyId 파라미터로 사용
 *   (NEXT_PUBLIC_ 프리픽스로 노출해도 되는 유일한 값 — 도메인 화이트리스트가 보호).
 * - 네이버 지역 검색: developers.naver.com 별도 체계.
 *   헤더 X-Naver-Client-Id / X-Naver-Client-Secret.
 */
const envSchema = z.object({
  // developers.kakao.com — 카카오 로컬/모빌리티 REST API (KakaoAK 헤더)
  KAKAO_REST_API_KEY: z.string().min(1).optional(),

  // developers.naver.com — 지역(Local) 검색 API
  NAVER_LOCAL_CLIENT_ID: z.string().min(1).optional(),
  NAVER_LOCAL_CLIENT_SECRET: z.string().min(1).optional(),

  // NCP Maps (신규 상품) — Geocoding/Directions 등 REST API
  NCP_MAPS_CLIENT_ID: z.string().min(1).optional(),
  NCP_MAPS_CLIENT_SECRET: z.string().min(1).optional(),

  // 한국관광공사 TourAPI 4.0 — data.go.kr serviceKey (Decoding 버전을 넣을 것)
  TOUR_API_KEY: z.string().min(1).optional(),

  // data.go.kr 계정 단일 인증키 (TOUR_API_KEY와 같은 값). 한국철도공사
  // 편의시설(B551457) 등 비-관광 data.go.kr 서비스 공용.
  DATA_GO_KR_API_KEY: z.string().min(1).optional(),

  // Deepgram — 음성 받아쓰기(STT) 서버 키 (Authorization: Token 헤더)
  DEEPGRAM_API_KEY: z.string().min(1).optional(),

  // 서울 열린데이터광장 일반 인증키 — 따릉이(bikeList) 등 openapi.seoul.go.kr 계열
  SEOUL_OPEN_DATA_KEY: z.string().min(1).optional(),

  // 서울 열린데이터광장 "실시간 데이터 인증키" — 일반키와 별도 계열.
  // 지하철 실시간 도착(swopenapi.seoul.go.kr) 전용. 일반키로는 ERROR-338.
  SEOUL_SUBWAY_REALTIME_KEY: z.string().min(1).optional(),

  // ODsay 대중교통 길찾기 — api.odsay.com apiKey (서버 전용).
  // ⚠ URL 인코딩된 키를 재인코딩하면 깨짐(data.go.kr serviceKey와 동형).
  ODSAY_API_KEY: z.string().min(1).optional(),

  // 행안부 도로명주소 검색 API — business.juso.go.kr confmKey (서버 전용).
  // 검색 응답에 공식 영문 주소(engAddr)·우편번호(zipNo)가 포함된다.
  JUSO_CONFM_KEY: z.string().min(1).optional(),

  // openapi.sk.com: Tmap 보행자(+자동차) 경로안내, appKey 헤더 인증.
  TMAP_APP_KEY: z.string().min(1).optional(),

  // Google Gemini — 채팅 function-calling 엔진(서버 전용). 유료 API.
  GEMINI_API_KEY: z.string().min(1).optional(),

  // OpenAI — 베르길리우스 「말로 묻기」 답변 모델 GPT-6.1 Terra·GPT-6 Luna(E82, 서버 전용). 유료 API, 월 지출 상한은 OpenAI 콘솔에서 건다.
  // 길동무 전용 키만 읽는다. 공용 OPENAI_API_KEY로 폴백하지 않는다.
  // 키 없으면 `/api/vergilius/providers`에 openai·openai-luna가 없다(앱 설정의 선택지에서 빠진다).
  GILDONGMU_OPENAI_API_KEY: z.string().min(1).optional(),

  // Anthropic — 베르길리우스 「말로 묻기」 답변 모델 Claude Opus 5.5·Sonnet 5.5·Haiku 5.5(서버 전용). 유료 API, 지출 상한은 Anthropic 콘솔에서 건다.
  // 키 없으면 `/api/vergilius/providers`에 claude-opus·claude-sonnet·claude-haiku가 없다.
  ANTHROPIC_API_KEY: z.string().min(1).optional(),

  // Perplexity Search — 채팅 실시간 웹 검색 도구(서버 전용). 유료 API.
  // dodo-planet과 공유 키. 키 없으면 search_web 도구 미노출(회귀 0).
  PERPLEXITY_API_KEY: z.string().min(1).optional(),

  // Google Cloud TTS Chirp 3 HD 서버 합성 — /api/tts 라우트.
  // 미설정 시 502 → 클라이언트 온디바이스 낭독 폴백(문서화된 경로라 게이트 함수 없음).
  GOOGLE_CLOUD_TTS_API_KEY: z.string().min(1).optional(),

  // Google Places API (New) — 장소 상세 영업시간 한 줄(E24, 웹·iOS 장소 상세).
  // gildongmu-prod 키 `gildongmu-places`(Places API만 허용). 예산 상한은 GCP 쿼터가 강제.
  GOOGLE_PLACES_API_KEY: z.string().min(1).optional(),

  // 네이버 지도 앱 딥링크의 appname 파라미터 (필수 권장)
  NEXT_PUBLIC_APP_IDENTIFIER: z.string().default("space.dodoplanet.gildongmu"),
});

export const env = envSchema.parse({
  KAKAO_REST_API_KEY: process.env.KAKAO_REST_API_KEY,
  NAVER_LOCAL_CLIENT_ID: process.env.NAVER_LOCAL_CLIENT_ID,
  NAVER_LOCAL_CLIENT_SECRET: process.env.NAVER_LOCAL_CLIENT_SECRET,
  NCP_MAPS_CLIENT_ID: process.env.NCP_MAPS_CLIENT_ID,
  NCP_MAPS_CLIENT_SECRET: process.env.NCP_MAPS_CLIENT_SECRET,
  TOUR_API_KEY: process.env.TOUR_API_KEY,
  DATA_GO_KR_API_KEY: process.env.DATA_GO_KR_API_KEY,
  DEEPGRAM_API_KEY: process.env.DEEPGRAM_API_KEY,
  SEOUL_OPEN_DATA_KEY: process.env.SEOUL_OPEN_DATA_KEY,
  SEOUL_SUBWAY_REALTIME_KEY: process.env.SEOUL_SUBWAY_REALTIME_KEY,
  ODSAY_API_KEY: process.env.ODSAY_API_KEY,
  JUSO_CONFM_KEY: process.env.JUSO_CONFM_KEY,
  TMAP_APP_KEY: process.env.TMAP_APP_KEY,
  GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  GILDONGMU_OPENAI_API_KEY: process.env.GILDONGMU_OPENAI_API_KEY,
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
  PERPLEXITY_API_KEY: process.env.PERPLEXITY_API_KEY,
  GOOGLE_CLOUD_TTS_API_KEY: process.env.GOOGLE_CLOUD_TTS_API_KEY,
  GOOGLE_PLACES_API_KEY: process.env.GOOGLE_PLACES_API_KEY,
  NEXT_PUBLIC_APP_IDENTIFIER: process.env.NEXT_PUBLIC_APP_IDENTIFIER,
});

/**
 * E18 건물 주출입구 승격 스위치. 켜는 순간 정식판 세 플랫폼에 닿으므로(서버 판정)
 * 위원장 확인 뒤에만 production에 `1`로 등록한다. Blob 읽기 자격은 프로젝트 연결이 준다.
 */
export function hasNaviEntrances(): boolean {
  return process.env.NAVI_ENTRANCES === "1";
}

/**
 * E82 나들이 아파트 단지 원천(도로명주소 건물 자료 조각, Blob `navi-apartments/v1/`) 스위치. 실험판 나들이의 옵트인
 * `apartments=1`에만 닿는다. 조각 업로드와 함께 위원장 승인 뒤에만 production에 `1`로 등록한다.
 */
export function hasNaviApartments(): boolean {
  return process.env.NAVI_APARTMENTS === "1";
}

/** 카카오 로컬 API 사용 가능 여부 */
export function hasKakaoKey(): boolean {
  return Boolean(env.KAKAO_REST_API_KEY);
}

/** 네이버 지역 검색 API 사용 가능 여부 */
export function hasNaverLocalKeys(): boolean {
  return Boolean(env.NAVER_LOCAL_CLIENT_ID && env.NAVER_LOCAL_CLIENT_SECRET);
}

/** NCP Maps REST API 사용 가능 여부 */
export function hasNcpMapsKeys(): boolean {
  return Boolean(env.NCP_MAPS_CLIENT_ID && env.NCP_MAPS_CLIENT_SECRET);
}

/** TourAPI(한국관광공사) 사용 가능 여부 */
export function hasTourApiKey(): boolean {
  return Boolean(env.TOUR_API_KEY);
}

/** data.go.kr 공용 인증키(철도공사 편의시설 등) 사용 가능 여부 */
export function hasDataGoKrKey(): boolean {
  return Boolean(env.DATA_GO_KR_API_KEY);
}

/** Deepgram 음성 받아쓰기(STT) 사용 가능 여부 */
export function hasDeepgramKey(): boolean {
  return Boolean(env.DEEPGRAM_API_KEY);
}

/** 서울 열린데이터광장(따릉이 등) 사용 가능 여부 */
export function hasSeoulOpenDataKey(): boolean {
  return Boolean(env.SEOUL_OPEN_DATA_KEY);
}

/** 서울 지하철 실시간 도착(swopenapi) 사용 가능 여부 */
export function hasSeoulSubwayRealtimeKey(): boolean {
  return Boolean(env.SEOUL_SUBWAY_REALTIME_KEY);
}

/** ODsay 대중교통 길찾기 사용 가능 여부 */
export function hasOdsayKey(): boolean {
  return Boolean(env.ODSAY_API_KEY);
}

/** 행안부 도로명주소 검색 API 사용 가능 여부 */
export function hasJusoKey(): boolean {
  return Boolean(env.JUSO_CONFM_KEY);
}

/** Tmap 보행자 경로안내 사용 가능 여부 */
export function hasTmapKey(): boolean {
  return Boolean(env.TMAP_APP_KEY);
}

/** 도보 길찾기 사용 가능 여부 — 기본 카카오, 폴백 Tmap. 어느 한쪽 키만 있어도 동작. */
export function hasWalkRouteKey(): boolean {
  return hasKakaoKey() || hasTmapKey();
}

/**
 * 로케일별 도보 길찾기 게이트(E16 축3). **비-ko는 Tmap 단독**이다 — 비-ko 안내 문장은 Tmap의
 * 구조화 `turnType`에서만 만들 수 있고 카카오는 완성 한국어 문장만 준다.
 * ⚠ 페이지·라우트가 같은 함수를 써야 한다 — split-brain이면 수단 목록엔 있는데 조회는 502다.
 */
export function hasWalkRouteKeyFor(lang: "ko" | "en"): boolean {
  return lang === "ko" ? hasWalkRouteKey() : hasTmapKey();
}

/** 자동차 경로 브리핑(ko) 사용 가능 여부 — 기본 Tmap, 폴백 카카오모빌리티. 어느 한쪽 키만 있어도 동작. */
export function hasCarRouteKey(): boolean {
  return hasTmapKey() || hasKakaoKey();
}

/** Google Gemini 채팅 API 사용 가능 여부 */
export function hasGeminiKey(): boolean {
  return !!env.GEMINI_API_KEY;
}

/** OpenAI(베르길리우스 「말로 묻기」 답변 모델, E82) 사용 가능 여부 */
export function hasOpenAiKey(): boolean {
  return Boolean(env.GILDONGMU_OPENAI_API_KEY);
}

/** Anthropic(베르길리우스 「말로 묻기」 답변 모델 Claude, E82) 사용 가능 여부 */
export function hasAnthropicKey(): boolean {
  return Boolean(env.ANTHROPIC_API_KEY);
}

/** Perplexity 웹 검색 API 사용 가능 여부 */
export function hasPerplexityKey(): boolean {
  return !!env.PERPLEXITY_API_KEY;
}

/** Google Places 영업시간 게이트(E24). 키 없으면 라우트가 `{hours:null}`로 침묵. */
export function hasGooglePlacesKey(): boolean {
  return Boolean(env.GOOGLE_PLACES_API_KEY);
}
