package space.dodoplanet.gildongmu.guide

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.view.accessibility.AccessibilityManager

/** 전경 판정 입력: 앱 Activity STARTED 플래그(`GuideSession.setForeground`). 화면 꺼짐은 백그라운드다(E53 — 잠금·다른 앱을 가르지 않는다). */
class AndroidGuideEnvironment(context: Context) : GuideEnvironment {
    private val accessibility = context.getSystemService(AccessibilityManager::class.java)

    @Volatile var foreground = false
    override fun isForeground(): Boolean = foreground

    /** 음성이나 점자로 되돌려 주는 접근성 서비스가 켜져 있는가. 자동 클릭·비밀번호 관리 같은 서비스는 창을 읽지 않으므로 세지 않는다. */
    override fun isScreenReaderOn(): Boolean = accessibility.isEnabled && accessibility
        .getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_SPOKEN or AccessibilityServiceInfo.FEEDBACK_BRAILLE).isNotEmpty()
}
