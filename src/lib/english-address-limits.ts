/**
 * `/api/address/english` 한 요청의 상한(서버 검증과 웹 요청이 같은 값을 쓴다).
 * 주소 하나가 변환 한 번이라 개수가 곧 비용이다(위원장 판정 2026-12-28 「한 번에 10번을 넘지 않는다」).
 * 변환 한 번은 juso 호출 1건이고, juso에 없는 주소만 NCP 1건이 더 나간다.
 * ⚠ iOS 미러: GildongmuKit `EnglishAddresses.swift`.
 */
export const ENGLISH_ADDRESS_MAX_COUNT = 10;
export const ENGLISH_ADDRESS_MAX_LENGTH = 100;
