package space.dodoplanet.gildongmu.guide

import space.dodoplanet.gildongmu.kit.BeaconDest
import space.dodoplanet.gildongmu.kit.TransitLabel
import space.dodoplanet.gildongmu.kit.WalkHealthSummary
import space.dodoplanet.gildongmu.kit.models.WalkLineKind

/** iOS `BeaconModel.Status`. `denied`·`unavailable`은 사용자가 할 조치가 남은 상태 — 시작 실패 행이 문장·해결 버튼을 든다. */
enum class GuideStatus {
    idle, tracking, denied, unavailable;

    val isFailure: Boolean get() = this == denied || this == unavailable
}

/** 현재 실패의 해결 수단(iOS `FailResolution`). 권한 거부 → 설정, 대략 위치 → 정확한 위치 재요청. */
enum class FailResolution { none, settings, precise }

/** 안내 방식 = 거리의 기준: 간략=직선(비콘), 상세=경로 추종. */
enum class GuideMode { brief, detail }

/** 종료 화면의 종류(3-state 정직성 — 확정·추정·중지를 뭉개지 않는다). */
enum class SessionEndKind { arrived, presumed, stopped }

/**
 * 화면이 읽는 상태(spec §2). 리듀서 내부 상태는 모델의 `private var`이고, 커밋 지점마다 이 값을 `update`한다.
 * `hasScreen`·`isActive`도 이 값에서 유도한다(동반 변경에 기대지 않는다).
 */
data class WalkGuideUiState(
    val status: GuideStatus = GuideStatus.idle,
    /** 시작 Task 진행 중(권한 대기 등) — 거부 게이트가 본다. */
    val starting: Boolean = false,
    val destinationLabel: String = "",
    /** 목적지의 라틴 표기(iOS `destinationRoman`). 제목 줄의 병기(E94 넷째 웨이브 3)가 읽는다. */
    val destinationRoman: String? = null,
    /** 상태 1줄 — **항상 발화 원문**(전경 복귀 상환이 그대로 발화한다). */
    val statusText: String = "",
    /** 상태 행이 주기 예고인가 — 화면이 "다음 안내," 라벨을 붙이는 근거. */
    val statusIsNextPreview: Boolean = false,
    val mode: GuideMode = GuideMode.brief,
    val offRoute: Boolean = false,
    /**
     * E69 래치: 이 이탈 회차에 자동 판정이 손을 들었다(자동 조회 실패·경로 없음·신선도 미달 / 예산 소진으로 요청 무시 / 벗어난 채 30초 정지).
     * 실패 문장을 회차에 한 번만 말하게 가른다. 화면은 읽지 않는다(버튼은 제목 줄 경로 새로고침으로 합쳐졌다, E75).
     */
    val rerouteGaveUp: Boolean = false,
    /** 직전 `offRoute` 해제가 경로 커밋(자동 채택·재조회)이었는가 — 시트의 제목 착지 판정. */
    val offRouteEndedByReroute: Boolean = false,
    /** 최종 접근(문 앞 직선 안내) 중인가 — 경로 새로고침이 물러나는 국면. */
    val inFinalApproach: Boolean = false,
    /** 경로 새로고침 채택 세대 — 증가가 이벤트(시트가 첫 정보 행에 착지, 실패는 오르지 않아 커서가 버튼에 남는다). */
    val differentRouteAdoptedSeq: Int = 0,
    /** 경로 기준 잔여 거리·시간 1줄(상세 전용). */
    val remainingText: String? = null,
    /** 하단 2행(상세 전용). */
    val liveTopText: String? = null,
    val liveNextText: String? = null,
    /** 미디어 볼륨 0 — 안내 소리가 나지 않는다(iOS `soundDegraded`의 안드로이드 축). */
    val soundDegraded: Boolean = false,
    /** 오디오 포커스 거절 지속. */
    val focusDenied: Boolean = false,
    val ttsUnavailable: Boolean = false,
    /** 재생 수단 죽음. */
    val isSilenced: Boolean = false,
    /** 띠바 거리(10m 양자화). */
    val bandDistanceMeters: Int? = null,
    /** 종료 화면(도착·추정·중지) — null이면 화면 없음. `stop()`은 건드리지 않고 닫기·새 세션만 지운다. */
    val arrivalDest: BeaconDest? = null,
    val endKind: SessionEndKind = SessionEndKind.arrived,
    /** `.stopped` 종료 화면의 첫 문장(중지 사유). */
    val endText: String = "",
    /** 걸음·칼로리 요약(3-state: 표본 ∧ 72걸음 이상 → 값 / 그 밖 null — 행 부재). */
    val arrivalHealth: WalkHealthSummary? = null,
    /** 종료 화면이 체중 입력 권유 두 줄을 내는가(E31 — `WalkHealth.shouldShowWeightPrompt`). 렌더와 [닫기] 계상이 같은 값을 읽는다. */
    val weightPromptShown: Boolean = false,
    /** 조망 목록(상세 전용). */
    val routeStepDescriptions: List<String>? = null,
    /** 조망의 "지금 이 구간" 표식. 이탈·불확실·최종 접근에선 null(근거 없는 표식은 거짓 정밀). */
    val currentStepIndex: Int? = null,
    /** 조망의 경유지 구획 행(stepIndex, 문장). */
    val routeWaypointRow: Pair<Int, String>? = null,
    val failResolution: FailResolution = FailResolution.none,
    /** 시작 실패 전이 세대 — 실패 행의 착지 키(재컴포지션이 아니라 실패 전이에만 착지). */
    val failSeq: Int = 0,
    /** 시작 실패 행을 어느 줄의 시작 버튼 아래 그릴지(E42 줄 종류). */
    val lastStartLine: WalkLineKind? = null,
    /** 세션 목적지 좌표(M4b — 제목 메뉴 "장소 상세"·주변 확인 앵커). 추적 중에만. */
    val dest: BeaconDest? = null,
    /** 미도착 경유지 라벨(M4b — "{C}, 경유지 변경" 버튼 라벨이 곧 상태). */
    val waypointLabel: String? = null,
    /** 조망의 "대안 경로 보기" 노출(상세 ∧ 다른 줄 있음, iOS `alternativePreviewAvailable`). */
    val alternativePreviewAvailable: Boolean = false,
    /** 대안 프리뷰가 열려 있는가(Idle 아님) — 프리뷰 페이지 헤더가 모델 문장을 다시 읽는 근거. */
    val altPreviewOpen: Boolean = false,
    /** 대안 프리뷰 준비됨 — 전환 버튼은 이때만(조회 중·실패에 죽은 버튼 금지). */
    val altPreviewReady: Boolean = false,
    /** 프리뷰 단계 문장(준비됨에서만, "지금 이 구간" 표식 없음). */
    val altPreviewSteps: List<String>? = null,
    /** 낡음 폴백 재조회 진행 중 — 전환 버튼 라벨에 "조회 중" 병기. */
    val isSwitchingVariant: Boolean = false,
    /** 경로 조회를 기다리는 중(시작·재획득) — 안내 시트 착지 대기(E57 §3.3). */
    val awaitingRoute: Boolean = false,
    /** 전환 채택 성공 세대 — 증가가 이벤트(시트가 조망·프리뷰를 닫고 제목에 착지). */
    val variantAdoptedSeq: Int = 0,
    /** 지금 세션의 수단(M5) — 시트 제목 헤딩·현재 도로 줄이 본다. 세션 밖에선 walk. */
    val sessionKind: GuideSessionKind = GuideSessionKind.walk,
    /** 자동차 "현재 도로, {이름}"(E56). 이름을 모르면 null(줄 없음). */
    val currentRoadText: String? = null,
    /** 종료 화면을 남긴 세션의 수단 — 자동차면 「여기서 도보 안내 시작」이 선다(K2 §6.4). 종료 화면이 없으면 null. */
    val arrivalSessionKind: GuideSessionKind? = null,
    /** 시작 실패 행을 어느 수단의 시작 버튼 아래 그릴지(M5 — 도보는 `lastStartLine`이 줄까지 가른다). */
    val lastStartKind: GuideSessionKind? = null,
    /**
     * 승차 전 도보(A25)·환승 도보(E73)의 승차역 라벨(iOS `prewalkTarget`, ko·en 쌍). null이 아니면 이 도보 세션은 대중교통 안내의 앞 구간이다 — 종료
     * 화면을 남기지 않고 잊힌 세션 안전망이 돌지 않으며, 시트가 「승차역 도착」 선언(`declarePrewalkArrival`)을 보일 자리다.
     */
    val prewalkTarget: TransitLabel? = null,
    /** 열린 출구 대기 창의 출구 번호(E84, iOS `exitHoldActive`·`exitHoldLine`). null = 창 없음. 시트의 「N번 출구로 나가기」 줄과 「출구로 나왔어요」가 읽을 값. */
    val exitHoldExit: String? = null,
) {
    val isTracking: Boolean get() = status == GuideStatus.tracking

    /** 경로 새로고침(E75)이 서는 국면 — 상세 안내 중 ∧ 최종 접근 전. 조회 중에도 선다(사라졌다 돌아오면 커서가 버튼을 잃는다). */
    val canRequestDifferentRoute: Boolean get() = isTracking && mode == GuideMode.detail && !inFinalApproach

    /** 안내 화면이 존재해야 하는가 — 추적 중이거나 세션 뒤에 남은 종료 화면이 있을 때. */
    val hasScreen: Boolean get() = isTracking || arrivalDest != null
}
