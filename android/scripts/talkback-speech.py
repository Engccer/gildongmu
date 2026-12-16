#!/usr/bin/env python3
"""가상 기기의 톡백이 말한 문장을 기록에서 읽는다. 준비 절차는 android/README.md §2 「화면 읽기 프로그램 자동 점검」.

    python3 android/scripts/talkback-speech.py on|off        톡백 켜기·끄기
    python3 android/scripts/talkback-speech.py tab [횟수]     탭 키로 초점을 옮기며 그때마다 말한 문장 출력
    python3 android/scripts/talkback-speech.py since <초>     최근 N초 동안 말한 문장 출력

톡백 쓸기 제스처는 주입되지 않는다(`input swipe`·톡백 키보드 단축키 모두 무반응, 톡백 15 실측 2026-11-20).
그래서 이동은 탭 키(입력 초점)로만 한다: 단추·링크 같은 조작 대상만 지나고 본문 글줄은 건너뛴다.
대상 기기는 ANDROID_SERIAL(기본 emulator-5554)이다. 실기기 한소네에는 쓰지 않는다.
"""
import os
import re
import subprocess
import sys
import time

SERIAL = os.environ.get("ANDROID_SERIAL", "emulator-5554")
SERVICE = "com.google.android.marvin.talkback/com.google.android.marvin.talkback.TalkBackService"
QUIET = 0.5
POLL = 0.1


def adb(*args: str) -> str:
    result = subprocess.run(["adb", "-s", SERIAL, *args], capture_output=True, text=True, timeout=30, errors="replace")
    if result.returncode != 0:
        sys.exit(f"adb 실패: {' '.join(args)}\n{result.stderr.strip()}")
    return result.stdout


def now(offset: int = 0) -> str:
    """기기 현재 시각(또는 `offset`초 전)을 logcat 형식 `MM-DD HH:MM:SS.mmm`으로 돌려준다."""
    if offset:
        cmd = f"set -- $(date '+%s %N'); date -d \"@$(($1 - {offset}))\" '+%m-%d %H:%M:%S.'\"$2\""
        return adb("shell", cmd).strip()[:18]
    return adb("shell", "date", "'+%m-%d %H:%M:%S.%N'").strip()[:18]


def spoken(since: str) -> list[str]:
    """`since`(기기 시각) 뒤에 톡백이 음성 합성기로 넘긴 문장들. 기록 수준이 VERBOSE여야 남는다."""
    # 톡백의 자세한 기록은 양이 많아 꼬리표 필터가 줄을 놓친다. 기기에서 먼저 걸러 받는다.
    log = adb("shell", "logcat -d -t 30000 | grep 'Speaking fragment' || true")
    pattern = r'^(\d\d-\d\d [\d:.]+) .*?Speaking fragment text="(.*?)", utteranceId'
    return [text for stamp, text in re.findall(pattern, log, re.M) if stamp >= since]


def wait_spoken(since: str, timeout: float, quiet: float = QUIET) -> list[str]:
    """낭독이 나온 뒤 `quiet`초 동안 새 문장이 없으면 끝낸다. 낭독이 없으면 `timeout`까지 기다린다."""
    deadline = time.monotonic() + timeout
    heard: list[str] = []
    last_change = 0.0
    frag_re = re.compile(r'^(\d\d-\d\d [\d:.]+) .*?Speaking fragment text="(.*?)", utteranceId', re.M)
    queued_re = re.compile(r"^(\d\d-\d\d [\d:.]+) .*?Queued speech item", re.M)
    stopped_re = re.compile(r"^(\d\d-\d\d [\d:.]+) .*?No next item, stopping speech queue", re.M)
    while True:
        checked = time.monotonic()
        # 대기열에 다음 조각이 남아 있으면(앞 조각 재생 중) 0.5초 침묵으로 끊지 않고 상한까지 기다린다.
        log = adb("shell", "logcat -d -t 30000 | grep -F -e 'Speaking fragment' -e 'Queued speech item' -e 'stopping speech queue' || true")
        current = [text for stamp, text in frag_re.findall(log) if stamp >= since]
        queued_at = max((s for s in queued_re.findall(log) if s >= since), default="")
        stopped_at = max((s for s in stopped_re.findall(log) if s >= since), default="")
        busy = bool(queued_at and queued_at > stopped_at)
        if current != heard:
            heard = current
            last_change = time.monotonic()
        elif heard and not busy and checked - last_change >= quiet:
            return heard
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return heard
        time.sleep(min(POLL, remaining))


def wait_until(predicate, timeout: float) -> bool:
    """`predicate()`가 참이 될 때까지 최대 `timeout`초 기다린다."""
    deadline = time.monotonic() + timeout
    while True:
        if predicate():
            return True
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return False
        time.sleep(min(POLL, remaining))


def talkback_bound() -> bool:
    out = adb("shell", "dumpsys", "accessibility")
    return bool(re.search(r"Bound services:\{[^}]*TalkBack", out))


def set_talkback(enabled: bool) -> None:
    adb("shell", "settings", "put", "secure", "enabled_accessibility_services", SERVICE if enabled else '""')
    adb("shell", "settings", "put", "secure", "accessibility_enabled", "1" if enabled else "0")
    if enabled:
        # "TalkBack on" 뒤 첫 화면 낭독까지 1초 안팎 공백이 있어 완료 조건이 불분명하므로 유지한다.
        time.sleep(6)
    else:
        wait_until(lambda: not talkback_bound(), 6.0)


def main() -> None:
    command = sys.argv[1] if len(sys.argv) > 1 else ""
    if command in ("on", "off"):
        set_talkback(command == "on")
    elif command == "tab":
        for _ in range(int(sys.argv[2]) if len(sys.argv) > 2 else 1):
            since = now()
            adb("shell", "input", "keyevent", "TAB")
            print(" | ".join(wait_spoken(since, 2.5)) or "(말 없음)", flush=True)
    elif command == "since" and len(sys.argv) > 2:
        print("\n".join(spoken(now(int(sys.argv[2])))) or "(말 없음)")
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main()
