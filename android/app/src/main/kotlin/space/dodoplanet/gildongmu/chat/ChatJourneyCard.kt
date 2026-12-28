package space.dodoplanet.gildongmu.chat

import android.content.Context
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import space.dodoplanet.gildongmu.AppConfig
import space.dodoplanet.gildongmu.R
import space.dodoplanet.gildongmu.a11y.mergedRow
import space.dodoplanet.gildongmu.a11y.tapTarget
import space.dodoplanet.gildongmu.directions.CardOriginFix
import space.dodoplanet.gildongmu.directions.DirectionsJourneyPrefill
import space.dodoplanet.gildongmu.directions.DirectionsPrefill
import space.dodoplanet.gildongmu.directions.DirectionsPrefillRole
import space.dodoplanet.gildongmu.directions.journeyMissingLines
import space.dodoplanet.gildongmu.directions.journeyTotalsLine
import space.dodoplanet.gildongmu.directions.journeyVariantHeading
import space.dodoplanet.gildongmu.directions.resourceStrings
import space.dodoplanet.gildongmu.guide.GuideSession
import space.dodoplanet.gildongmu.guide.JourneyPlan
import space.dodoplanet.gildongmu.i18n.AppLocale
import space.dodoplanet.gildongmu.i18n.appLocalized
import space.dodoplanet.gildongmu.kit.BeaconDest
import space.dodoplanet.gildongmu.kit.JourneyCardFreshness
import space.dodoplanet.gildongmu.kit.NearbyCoord
import space.dodoplanet.gildongmu.kit.RecentEndpoint
import space.dodoplanet.gildongmu.kit.RecentRoute
import space.dodoplanet.gildongmu.kit.RecentSearchStore
import space.dodoplanet.gildongmu.kit.RoutePoint
import space.dodoplanet.gildongmu.kit.journeyCardFreshness
import space.dodoplanet.gildongmu.kit.journeyLineQualifiers
import space.dodoplanet.gildongmu.kit.models.JourneyChatPayload
import space.dodoplanet.gildongmu.location.LocationException
import space.dodoplanet.gildongmu.place.LocalPlaceRowNav
import space.dodoplanet.gildongmu.storage.SharedPreferencesStore

/**
 * 채팅 여정 카드(B29, iOS `JourneyChatCardView`, spec `2026-12-05-android-chat-journey-card-design.md`).
 *
 * 읽기 순서: 제목 → (지정한 역으로 못 찾았으면) 그 사실 줄 → 합계 → 「안내 시작」 → 「길찾기에서 열기」. 줄마다 한 접근성 객체다.
 * - 문장은 길찾기 결과 화면과 같은 함수다. 싣는 계획은 추천 순서 첫 변형(`variants[0]`)과 첫 출구다(E70-b D10).
 * - 제목은 헤딩이 아니다(D15) — 턴 점프는 질문 헤딩이 맡는다. 구획 헤딩도 두지 않는다(카드는 한 장이다).
 * - 측위를 기다리는 동안 버튼을 비활성으로 만들지 않는다(포커스가 버튼에 남아야 한다). 상태 설명 「현재 위치를 확인하는 중입니다.」가
 *   신호이고(iOS는 라벨 전환) 재진입은 `busy` 가드가 막는다.
 * - 측위는 카드의 컴포지션 범위에서 돈다 — 카드가 화면을 떠나면(탭 이탈·대화 폐기) 취소돼 뒤늦은 시작·탭 전환·재조회가 없다(iOS S1).
 */
@Composable
fun JourneyChatCard(payload: JourneyChatPayload, key: String) {
    val variant = payload.result.variants.firstOrNull() ?: return // 서버는 변형 없는 결과를 카드로 보내지 않는다 — 깨진 재료는 빈 카드 대신 그리지 않는다
    val context = LocalContext.current
    val res = context.resources
    val strings = remember(res) { resourceStrings(res) }
    val lang = remember(res) { AppLocale.current(res) }
    val nav = LocalPlaceRowNav.current
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    val env = remember(context, nav) { AppJourneyCardEnv(context.applicationContext) { prefill -> nav?.openDirections(prefill) } }
    val locating = strings.get("directions.locating")
    val lines = journeyLineQualifiers(payload.result, payload.board, payload.alight)
    val egress = variant.egress?.options?.firstOrNull()

    Column(
        Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp)
            .border(1.dp, MaterialTheme.colorScheme.outline, RoundedCornerShape(8.dp))
            .padding(12.dp),
    ) {
        Text(
            journeyVariantHeading(variant, payload.board, payload.alight, lines, strings),
            Modifier.fillMaxWidth().mergedRow("journey-card-title-$key"),
            style = MaterialTheme.typography.bodyLarge,
            fontWeight = FontWeight.SemiBold,
        )
        journeyMissingLines(payload.result, payload.board, payload.alight, strings).forEachIndexed { i, line ->
            Text(line, Modifier.fillMaxWidth().mergedRow("journey-card-missing-$key-$i"), style = MaterialTheme.typography.bodyMedium)
        }
        Text(
            journeyTotalsLine(variant, egress, aboard = false, strings, lang),
            Modifier.fillMaxWidth().mergedRow("journey-card-totals-$key"),
            style = MaterialTheme.typography.bodyMedium,
        )
        Button(
            onClick = {
                if (!busy) {
                    busy = true
                    val notice = appLocalized(res, R.string.android_journey_cardStaleRequery)
                    scope.launch {
                        try { startJourneyFromCard(payload, env, notice) } finally { busy = false }
                    }
                }
            },
            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp).tapTarget().alpha(if (busy) 0.5f else 1f).testTag("journey-card-start-$key")
                // 라벨만 바뀐 포커스 노드는 TalkBack이 다시 읽지 않는다 — 안드로이드 관용구는 상태 설명(길찾기 조회 버튼과 같다).
                .semantics { if (busy) stateDescription = locating },
        ) { Text(strings.get("beacon.start")) }
        OutlinedButton(
            onClick = { if (!busy) openJourneyInDirections(payload, env) },
            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp).tapTarget().alpha(if (busy) 0.5f else 1f).testTag("journey-card-open-$key"),
        ) { Text(appLocalized(res, R.string.android_journey_openInDirections)) }
    }
}

/** 카드 동작이 닿는 바깥(앱은 [AppJourneyCardEnv], JVM 테스트는 페이크). */
interface JourneyCardEnv {
    /** 안내가 이미 있으면 거부 통지를 내고 true — 측위·재조회 전에(iOS S3). */
    fun refuseIfOccupied(): Boolean

    /** 기기 위치를 새로 잰다(`force`, 수동 위치를 지나지 않는다). 실패는 사유로 돌려준다. 취소는 그대로 던진다. */
    suspend fun deviceFix(): CardOriginFix

    fun nowMs(): Double

    /** 도착지 전화번호를 목적지 전화번호부에 적는다(E90 — 마지막 단계 안내 시트의 「전화 걸기」가 찾는다). */
    fun notePhone(payload: JourneyChatPayload)

    /** 카드의 결과로 이어 안내를 시작한다(최근 경로를 남기고 시작). */
    fun begin(plan: JourneyPlan, payload: JourneyChatPayload)

    fun openDirections(prefill: DirectionsPrefill)
}

/** 카드가 세션에 넘기는 계획 — 첫 변형·첫 출구, 지금 탄 열차 출발은 다루지 않는다(M5 §7-8 `aboard = null`). */
fun journeyCardPlan(payload: JourneyChatPayload): JourneyPlan? = payload.result.variants.firstOrNull()?.let { v ->
    JourneyPlan(variant = v, egress = v.egress?.options?.firstOrNull(), destLabel = payload.destLabel, destRoman = payload.destRoman, dest = BeaconDest(payload.dest.lat, payload.dest.lng), aboard = null)
}

/**
 * 길찾기 탭 프리필(iOS `openInDirections(requery:)`). `realOrigin`이 null이면 카드의 결과를 재조회 없이 세우고(「길찾기에서 열기」),
 * 아니면 같은 여정을 그 기기 위치에서 다시 조회하며 사유를 조회 시작 때 한 번 말한다(낡은 카드·수동 위치 카드의 「안내 시작」).
 */
fun journeyCardPrefill(payload: JourneyChatPayload, realOrigin: CardOriginFix?, requeryNotice: String?): DirectionsPrefill =
    DirectionsPrefill(
        DirectionsPrefillRole.to, payload.destLabel, payload.dest.lat, payload.dest.lng, payload.destRoman,
        journey = DirectionsJourneyPrefill(
            board = payload.board, alight = payload.alight,
            result = if (realOrigin == null) payload.result else null,
            manualOrigin = payload.manualOrigin, realOrigin = realOrigin, requeryNotice = requeryNotice,
        ),
    )

/** 「길찾기에서 열기」(D14): 도착지·갈아탈 역·카드의 결과를 넘긴다(재조회 없음). */
fun openJourneyInDirections(payload: JourneyChatPayload, env: JourneyCardEnv) {
    env.notePhone(payload)
    env.openDirections(journeyCardPrefill(payload, realOrigin = null, requeryNotice = null))
}

/**
 * 「안내 시작」(D13·D16·E70-b2 ⑤): 안내 중이면 거부로 끝. 아니면 기기 위치를 새로 재 카드의 출발 좌표·조회 시각과 견주고, 신선하고 수동 위치 카드가 아니면
 * 카드의 결과로 이어 안내를 시작한다. 그 밖(낡음·이동·측위 실패·수동 위치 카드)은 시작하지 않고 길찾기 탭에서 같은 여정을 그 기기 위치로 다시 조회한다.
 * 전송이 아니라 AI 동의와 무관하다.
 */
suspend fun startJourneyFromCard(payload: JourneyChatPayload, env: JourneyCardEnv, requeryNotice: String) {
    val plan = journeyCardPlan(payload) ?: return
    if (env.refuseIfOccupied()) return
    val fix = env.deviceFix()
    currentCoroutineContext().ensureActive() // 측위 중 카드가 사라졌으면 아무것도 하지 않는다
    val point = (fix as? CardOriginFix.Fix)?.coord?.let { RoutePoint(it.lat, it.lng) }
    val freshness = journeyCardFreshness(payload.origin, payload.queriedAt, point, env.nowMs())
    // 수동 지정 위치에서 조회한 카드는 신선해도 그 결과로 시작하지 않는다(첫 구간부터 실제 위치와 어긋난다).
    if (freshness != JourneyCardFreshness.fresh || payload.manualOrigin) {
        env.notePhone(payload)
        env.openDirections(journeyCardPrefill(payload, fix, requeryNotice))
        return
    }
    env.begin(plan, payload)
}

/**
 * 앱 환경 — 기기 측위는 위치 스토어를 직접 부른다: 안내는 실좌표에서 시작하므로 수동 위치를 지나는 `EffectiveLocation`으로는 판정할 수 없다
 * (`AppSourceGuardTest` 허용 목록의 사유, `GuideSession.kt`와 같다). 여정 시작 호출부는 이 파일의 한 자리다(`GuideJourneyGuardTest`).
 */
private class AppJourneyCardEnv(private val app: Context, private val open: (DirectionsPrefill) -> Unit) : JourneyCardEnv {
    override fun refuseIfOccupied(): Boolean = GuideSession.refuseStartIfOccupied()

    override suspend fun deviceFix(): CardOriginFix = try {
        val c = AppConfig.locationStore.currentCoordinate(force = true)
        CardOriginFix.Fix(NearbyCoord(c.lat, c.lng))
    } catch (e: CancellationException) {
        throw e
    } catch (e: LocationException) {
        CardOriginFix.Failed(e.kind)
    }

    override fun nowMs(): Double = System.currentTimeMillis().toDouble()

    override fun notePhone(payload: JourneyChatPayload) =
        AppConfig.placePhoneBook.note(payload.destLabel, payload.dest.lat, payload.dest.lng, payload.destPhone)

    override fun begin(plan: JourneyPlan, payload: JourneyChatPayload) {
        // 카드로 시작한 여정도 최근 경로에 남긴다(iOS `recordJourneyRecentRoute` — 출발은 현재 위치라 null, 갈아탈 역 포함).
        RecentSearchStore(SharedPreferencesStore(app)).recordRoute(
            RecentRoute(
                null, RecentEndpoint(payload.destLabel, payload.dest.lat, payload.dest.lng, labelRoman = payload.destRoman), null,
                boardStation = payload.board, alightStation = payload.alight,
            ),
        )
        notePhone(payload)
        GuideSession.startJourney(plan)
    }

    override fun openDirections(prefill: DirectionsPrefill) = open(prefill)
}
