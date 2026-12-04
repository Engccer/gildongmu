#!/usr/bin/env python3
"""한소네 7 점검(and-chat-journey: B29 안드로이드 채팅 여정 카드).

공용 대본 `hansone-smoke.py`의 도우미(키 주입·줄 찾기·권한 창·마무리)를 불러 쓴다.

    H7_SCRIPTS=<h7.py가 있는 폴더> python3 android/scripts/hansone-and-chat-journey.py [--apk <app-debug.apk>] [질문]

흐름: 채팅 탭 → (처음이면 「동의하고 시작」) → 「메시지 입력」에 여정 질문 → 전송 → 답변 완료 뒤 질문 헤딩에서 아래로 훑어
카드 줄 순서(제목 → 합계 → 「안내 시작」 → 「길찾기에서 열기」)와 중복 출력을 본다 → 「길찾기에서 열기」 착지 줄 기록 →
채팅 탭으로 돌아와 「안내 시작」 → 측위 중 라벨과 그 뒤 착지 줄 기록 → 「안내 종료」.
판정은 점자·화면 출력 기록(LCD)으로 한다. 안내 음성은 앱 TTS라 기록에 실리지 않을 수 있다(귀로 확인할 몫은 INFO).
실제 주행·승차가 필요한 단계 전환은 보지 않는다. 전화·외부 앱을 여는 줄은 누르지 않고, 권한 창은 대신 허용하지 않는다.
채팅 질문 1건은 서버의 Gemini·ODsay·Tmap을 실제로 부른다(점검당 1건).
종료 코드: 0 통과, 1 실패, 2 시작 조건 미충족, 124 SIGTERM(바깥 timeout).
"""
import importlib.util
import os
import re
import signal
import subprocess
import sys
import time

signal.signal(signal.SIGTERM, lambda *_: sys.exit(124))

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("hansone_smoke", os.path.join(here, "hansone-smoke.py"))
smoke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)  # 기기 지정·h7 불러오기까지 한다(main은 돌지 않는다)
h7 = smoke.h7
record = smoke.record
press = smoke.press
current = smoke.current
find = smoke.find
enter = smoke.enter
norm = smoke.norm

QUESTION = "택시로 서울역까지 가서 지하철 타고 잠실역에서 내려 택시로 올림픽공원까지 가는 길 알려 줘"
FORBIDDEN = ("전화 걸기", "전화번호")
START = "안내 시작"
OPEN = "길찾기에서 열기"
LOCATING = "현재 위치를 확인하는 중"


def lab(line: str) -> str:
    line = re.sub(r"^BT\s+", "", line.strip())
    return re.sub(r"\s+(버튼\s+)?(활성화하려면|전환하려면).*$", "", line)


def doubled(line: str) -> bool:
    head = line.split(",")[0].replace("BT", "").strip()
    return len(head) >= 4 and line.count(head) > 1


def safe_enter(line: str | None, wait: float) -> list[str]:
    if line and any(word in line for word in FORBIDDEN):
        record("FAIL", "대본이 외부 앱 줄에서 엔터를 누르려 했다", line[:40])
        raise SystemExit(1)
    return enter(wait)


def guard() -> bool:
    if smoke.in_app():
        return True
    smoke.dismiss_system_dialogs()
    if smoke.in_app():
        return True
    record("FAIL", "길동무가 맨 앞이 아니다(키를 넣지 않고 멈춤)", smoke.focus())
    return False


def go_chat_tab() -> bool:
    if not find("채팅 탭", first="prev", limit=20):
        return False
    enter(3)
    return True


def ask() -> bool:
    if find("동의하고 시작", limit=10):
        enter(3)
        record("INFO", "AI 동의 화면 통과")
    if not find("메시지 입력", first="prev", limit=16) and not find("메시지 입력", limit=16):
        record("FAIL", "채팅 입력 칸 찾기")
        return False
    enter(2.5)
    press("8 space", wait=1.5, label="한글 입력")
    typed = " ".join(norm(o) for o in h7.type_text(QUESTION, "ko"))
    if "서울역" not in typed:
        record("WARN", "한글 점자 입력 확인 불가", typed[-60:])
    sent = h7.now()  # logcat -T는 기기 시각 문자열을 받는다(맥의 epoch 실수가 아니다)
    out = enter(3)  # 편집창 엔터 = 전송
    record("INFO", "전송 직후 출력", " / ".join(out)[-90:])
    # 답변 완료까지 기다린다(완료 시 질문 헤딩으로 착지한다). 전송 줄과 같은 질문 문장이 착지 줄이다.
    for _ in range(30):
        time.sleep(3)
        lines = [norm(o) for o in h7.lcd(sent)][len(out):]
        if any(QUESTION[:8] in o for o in lines):
            record("PASS", "답변 완료 뒤 질문 헤딩 착지", next(o for o in lines if QUESTION[:8] in o)[:60])
            return True
    record("WARN", "답변 완료 착지를 기록에서 못 봄(계속 진행)")
    return True


def check_card_order() -> list[str] | None:
    """질문 헤딩에서 아래로 훑어 카드 줄을 모은다(「길찾기에서 열기」에서 멈춤)."""
    lines: list[str] = []
    for _ in range(30):
        line = current(press("space 4", label="다음 줄"))
        lines.append(line)
        if OPEN in line:
            break
    print("   줄:", [lab(l)[:50] for l in lines], flush=True)
    start = next((i for i, l in enumerate(lines) if START in l and "버튼" in l or lab(l) == START), None)
    opened = next((i for i, l in enumerate(lines) if OPEN in l), None)
    if start is None or opened is None:
        record("FAIL", "카드 버튼 두 개 도달", f"안내 시작 {start}, 길찾기에서 열기 {opened}")
        return None
    record("PASS" if opened == start + 1 else "FAIL", "「안내 시작」 다음 줄이 「길찾기에서 열기」", f"{start}->{opened}")
    totals = lines[start - 1] if start >= 1 else ""
    title = lines[start - 2] if start >= 2 else ""
    record("PASS" if re.search(r"\d+\s*분", totals) else "WARN", "「안내 시작」 앞 줄이 합계", lab(totals)[:70])
    record("INFO", "합계 앞 줄(카드 제목 또는 못 찾음 줄)", lab(title)[:70])
    dup = [l for l in lines if doubled(l)]
    record("PASS" if not dup else "FAIL", "카드 줄 중복 출력 없음", " / ".join(lab(d)[:40] for d in dup))
    return [lab(l) for l in lines[:start] if lab(l)]


def check_open_in_directions(card: list[str]) -> None:
    """착지 줄은 길찾기 여정 결과의 첫머리다. 변형이 하나면 제목 없이 못 찾음 줄이나 합계라, 카드의 「안내 시작」 앞 줄 가운데 하나로 시작하면 통과(카드와 결과는 같은 문장 함수). 입력 칸에 앉으면 실패."""
    line = find(OPEN, first="prev", limit=6)
    if not line:
        return record("FAIL", "「길찾기에서 열기」 다시 찾기")
    out = safe_enter(line, 5)
    landed = current(out) or current(press("space 1-2-3", label="현재 줄 다시 읽기"))
    record("INFO", "「길찾기에서 열기」 뒤 출력", " / ".join(out)[-100:])
    record("PASS" if any(lab(landed).startswith(c) for c in card) else "FAIL", "「길찾기에서 열기」 뒤 착지 줄(기대: 카드의 결과 줄)", lab(landed)[:70])


def check_start() -> None:
    if not go_chat_tab():
        return record("FAIL", "채팅 탭으로 돌아가기")
    line = find(START, limit=40) or find(START, first="prev", limit=40)
    if not line:
        return record("FAIL", "카드 「안내 시작」 다시 찾기")
    since = h7.now()
    out = safe_enter(line, 1.5)
    busy = [o for o in out if LOCATING in o]
    record("INFO" if busy else "WARN", "측위 중 라벨(「현재 위치를 확인하는 중입니다.」)", " / ".join(busy)[:60] or " / ".join(out)[-80:])
    time.sleep(8)
    smoke.dismiss_system_dialogs()
    after = [norm(o) for o in h7.lcd(since)]
    record("INFO", "「안내 시작」 뒤 출력", " / ".join(after)[-140:])
    landed = current(press("space 1-2-3", label="현재 줄 다시 읽기"))
    record("PASS" if landed else "FAIL", "「안내 시작」 뒤 커서 착지 줄", lab(landed)[:70])
    dup = [o for o in after if doubled(o)]
    record("PASS" if not dup else "FAIL", "시작 뒤 같은 내용 두 번 출력 없음", " / ".join(d[:40] for d in dup))


def run() -> None:
    started = h7.now()
    h7.launch(f"{smoke.PACKAGE}/.MainActivity", wait=5)
    if not guard():
        return
    smoke.close_release_notice(started)
    if not go_chat_tab():
        return record("FAIL", "채팅 탭 찾기")
    record("PASS", "채팅 탭 도달")
    if not ask() or not guard():
        return
    card = check_card_order()
    if card is None or not guard():
        return
    check_open_in_directions(card)
    if guard():
        check_start()


def main() -> int:
    args = sys.argv[1:]
    global QUESTION
    if "--apk" in args:
        i = args.index("--apk")
        apk = args[i + 1]
        del args[i:i + 2]
        subprocess.run(["adb", "install", "-r", apk], check=True, timeout=300)
    if args:
        QUESTION = args[0]
    window = smoke.focus()
    if window == "?":
        print("adb로 한소네를 찾지 못했습니다.")
        return 2
    if smoke.TERMINAL_MODE in window:
        print("한소네가 터미널 모드입니다(위원장 사용 중일 수 있음). 시험하지 않습니다.")
        return 2
    try:
        run()
    finally:
        smoke.cleanup()
    fails = [r for r in smoke.results if r[0] == "FAIL"]
    print(f"\n결과: {len(smoke.results) - len(fails)}개 통과·기록, {len(fails)}개 실패")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
