#!/usr/bin/env python3
"""한소네 7 점자 점검: 받아쓰기 중에 도착한 검색 결과의 통지·착지 보류(A78)와 「음성 검색」 바로가기(A79 회귀).

본체 점자 키를 주입하고 점자·화면 출력 기록(LCD)으로 판정한다. 음성은 판정하지 않는다. 도구·전제·도우미는
`hansone-and-common.py`의 것을 그대로 쓴다.

    H7_SCRIPTS=<h7.py가 있는 폴더> python3 android/scripts/hansone-and-dictation.py [--cleanup]

A78: 받아쓰기를 켠 채 편집창에 「서울역」을 넣어 검색한다(녹음은 끝낼 때까지 이어진다). 녹음 중에는 「검색 결과」 출력이
없어야 하고, 받아쓰기를 끝내면(말하지 않았으므로 새 검색 없음) 그때 「검색 결과」가 나온다. 실제 받아쓰기 인식은 두 번이다
(A78 한 번, 바로가기 한 번). A79의 새 소식 창 경로는 앱 데이터를 지워야 해서 다루지 않는다(위원장 실기기 확인 항목).
종료 코드: 0 통과, 1 실패, 2 시작 조건 미충족.
"""
import importlib.util
import os
import sys
import time

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("hansone_common", os.path.join(here, "hansone-and-common.py"))
c = importlib.util.module_from_spec(spec)
spec.loader.exec_module(c)
h7 = c.h7


def check_hold_during_dictation() -> None:
    if not c.find("받아쓰기 시작", first="prev", limit=20):
        return c.record("FAIL", "A78 받아쓰기 시작 버튼 찾기")
    c.enter(4)
    # 녹음 중에는 낭독이 없다. 라벨을 다시 읽어 녹음이 시작됐는지 본다(시작 실패면 이 점검은 판정할 수 없다).
    label = c.current(c.press("space 1", label="라벨 읽기")) + " " + c.current(c.press("space 4", label="라벨 읽기"))
    if "받아쓰기 중지" not in label:
        return c.record("BLOCKED", "A78 기기에서 받아쓰기가 시작되지 않음", c.masked(label)[:80])
    if not c.find("장소 검색", first="prev", limit=8):
        return c.record("FAIL", "A78 녹음 중 편집창 찾기")
    c.enter(2.5)
    c.press("8 space", wait=1.5, label="한글 입력")
    h7.type_text("서울역", "ko")
    during = c.enter(8)
    # 쥔 결과는 착지하지 않으므로 커서가 편집창에 남는다. 편집 상태를 벗어나야 줄 이동이 된다.
    during += c.press("f4", wait=2, label="편집 끝")
    if not c.find("받아쓰기 중지", first="next", limit=8):
        return c.record("FAIL", "A78 녹음이 이어지지 않음(「받아쓰기 중지」 없음)", " / ".join(during)[-80:])
    leaked = [o for o in during if "검색 결과" in o]
    c.record("FAIL" if leaked else "PASS", "A78 녹음 중 「검색 결과」 출력 없음", c.masked(leaked[0]) if leaked else "")
    after = c.enter(8)
    joined = " / ".join(after)
    released = next((o for o in after if "검색 결과" in o), None)
    c.record("PASS" if released else "FAIL", "A78 받아쓰기를 끝내자 「검색 결과」 출력", c.masked(released or joined[-80:]))
    landed = c.current(after)
    c.record("INFO", "A78 끝낸 뒤 커서 줄", c.masked(landed)[:60])


def check_voice_shortcut() -> None:
    since = h7.now()
    c.launch(f"{c.PACKAGE}.action.VOICE_SEARCH")
    out = [c.norm(o) for o in h7.lcd(since)]
    line = next((o for o in out if "받아쓰기 중지" in o), None) or c.find("받아쓰기 중지", first="next", limit=10)
    if line:
        c.record("PASS", "A79 회귀: 새 소식 확인 뒤 바로가기 「음성 검색」은 받아쓰기를 켠다", line)
        if c.find("받아쓰기 중지", first="prev", limit=4):
            c.enter(4)
    else:
        c.record("FAIL", "A79 회귀: 바로가기 「음성 검색」 뒤 「받아쓰기 중지」 없음", " / ".join(out)[-100:])


def main() -> int:
    window = c.focus()
    if window == "?":
        print("adb로 한소네를 찾지 못했습니다.")
        return 2
    if c.TERMINAL_MODE in window:
        print("한소네가 터미널 모드입니다.")
        return 2
    if c.PACKAGE not in h7.sh("pm", "list", "packages", c.PACKAGE):
        print("길동무가 설치돼 있지 않습니다.")
        return 2
    c.mic_was_granted = c.mic_granted()
    try:
        if sys.argv[1:] != ["--cleanup"]:
            if not c.mic_was_granted:
                h7.sh("pm", "grant", c.PACKAGE, c.MIC)
            c.launch()
            if not c.go_search_tab():
                c.record("FAIL", "검색 탭 찾기")
            else:
                check_hold_during_dictation()
                check_voice_shortcut()
    except c.ForeignApp as e:
        c.record("INFO", "다른 앱이 앞에 있어 키 입력을 멈춤(다른 세션 사용 중일 수 있음)", str(e))
    finally:
        c.cleanup()
    print("\n결과")
    for status, name, detail in c.results:
        print(f"  {status}  {name}  {detail}")
    if any(n.startswith("다른 앱이 앞에") for _, n, _ in c.results) or any(st == "BLOCKED" for st, _, _ in c.results):
        return 2
    return 1 if any(s == "FAIL" for s, _, _ in c.results) else 0


if __name__ == "__main__":
    sys.exit(main())
