/**
 * 역 이름 조회에 붙이는 역 좌표 쿼리(A87·A88). 서버가 같은 이름의 다른 도시 역을 거른다. 좌표를 모르면 빈
 * 문자열이다(채팅 카드). React·seed 비의존이라 클라이언트가 import해도 seed가 번들에 실리지 않는다.
 */
export function stationNearQuery(near: { lat: number; lng: number } | undefined): string {
  return near ? `&lat=${near.lat}&lng=${near.lng}` : "";
}
