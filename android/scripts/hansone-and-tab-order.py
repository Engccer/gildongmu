#!/usr/bin/env python3
"""한소네 7 점검(and-tab-order: E68 설정 「탭 순서」, spec docs/superpowers/specs/2026-12-05-and-tab-order-design.md).

실험판 앱(`space.dodoplanet.gildongmu.dev`, 설정 줄은 실험판에만 있다)을 연다. 공용 대본 `hansone-smoke.py`(키 주입·줄 찾기)와
`hansone-and-rows.py`(로터 「작업」 단위)의 도우미를 불러 쓴다.

    H7_SCRIPTS=<h7.py가 있는 폴더> python3 android/scripts/hansone-and-tab-order.py [--apk <app-experimental.apk>]

판정(점자·화면 출력 기록 LCD):
- 새 기본 순서: 탭 줄이 채팅 → 검색 → 길찾기 → 내 주변이다(저장값이 없을 때).
- 설정의 「탭 순서」 줄 → 탭 순서 화면: 각 줄이 탭 이름 한 번만 출력된다.
- 「내 주변」 줄의 작업 메뉴가 맨 위로 → 위로 순이고, 「맨 위로」를 실행하면 「1번째로 옮겼습니다」가 나오고 커서가 그 줄에 남는다
  (다음 줄이 「채팅」). 「아래로」 → 「2번째로 옮겼습니다」, 「위로」 → 「1번째로 옮겼습니다」.
- 뒤로 가면 설정의 「탭 순서」 줄에 앉는다. 탭 줄이 내 주변 → 채팅 → 검색 → 길찾기로 바뀌어 있다.
- 앱을 닫고 다시 열면 같은 탭 줄이고 처음 화면이 내 주변(「둘러보기」)이다.
- 「내 주변」 바로가기 뒤 내 주변 화면이다.
- 「기본 순서로 되돌리기」를 누르면 「기본 순서로 되돌렸습니다」가 나오고 커서가 버튼에 남는다. 탭 줄이 기본 순서로 돌아온다.
끝에 로터 단위를 「문자」로 되돌리고 앱을 닫는다. 순서는 기본 순서로 돌아간다(시험 전 상태: 이 설정은 새 기능이라 저장값이 없었다).
종료 코드: 0 통과, 1 실패, 2 시작 조건 미충족.
"""
import importlib.util
import os
import re
import subprocess
import sys
import time

here = os.path.dirname(os.path.abspath(__file__))


def load(name: str, file: str):
    spec = importlib.util.spec_from_file_location(name, os.path.join(here, file))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


smoke = load("hansone_smoke", "hansone-smoke.py")  # 기기 지정·h7 불러오기까지 한다(main은 돌지 않는다)
rows = load("hansone_and_rows", "hansone-and-rows.py")
h7 = smoke.h7
record = smoke.record
press = smoke.press
current = smoke.current
find = smoke.find
enter = smoke.enter

DEV = "space.dodoplanet.gildongmu.dev"
COMPONENT = f"{DEV}/space.dodoplanet.gildongmu.MainActivity"
NAMES = ["채팅", "검색", "길찾기", "내 주변"]
DEFAULT = NAMES
ROTOR_PREV = "7 8 space 2 3"
rotor_moves = 0  # 「작업」까지 옮긴 횟수(되돌릴 때 쓴다)


def launch(action: str | None = None) -> list[str]:
    since = h7.now()
    if action:
        h7.sh("am", "start", "-f", "0x10008000", "-a", action, "-n", COMPONENT)
    else:
        h7.sh("am", "start", "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER", "-n", COMPONENT)
    time.sleep(6)
    return [smoke.norm(o) for o in h7.lcd(since)]


def dismiss_notice(out: list[str]) -> None:
    if any(t in o for o in out for t in smoke.NOTICE_TITLES) or find(smoke.NOTICE_TITLES[0], first="prev", limit=8):
        if find("닫기 버튼", limit=16):
            enter(3)
        record("INFO", "새 소식 창 닫기")


def tab_bar() -> list[str]:
    """탭 줄을 차례로 읽는다: 앞으로 훑다가 탭 이름으로 시작하고 「탭」이 든 줄을 모은다(넷이면 멈춘다)."""
    tabs: list[str] = []
    seen_last = ""
    for _ in range(60):
        line = current(press("space 4", label="탭 줄 훑기"))
        # 탭 줄은 「채팅 탭 …」 꼴이다. 「채팅 탭에서는 …」 같은 본문 줄(새 소식 창)을 탭으로 세지 않는다.
        name = next((n for n in NAMES if re.match(rf"(BT\s+|선택됨\s+)?{n}\s+탭(\s|$)", line)), None)
        if name and name not in tabs:
            tabs.append(name)
            if len(tabs) == 4:
                break
        elif tabs and not name:
            tabs = []  # 탭 줄이 아닌 줄이 끼면 다시 모은다(한 바퀴 돌아 처음부터)
        if h7.edge or (line and line == seen_last):
            break
        seen_last = line or seen_last
    return tabs


def find_exact(text: str, first: str = "next", limit: int = 14) -> str | None:
    keys = {"next": "space 4", "prev": "space 1"}
    for direction in (first, "prev" if first == "next" else "next"):
        for _ in range(limit):
            line = current(press(keys[direction], label=f"{direction}→{text}"))
            if line == text:
                time.sleep(1.0)
                return line
            if h7.edge:
                break
    return None


def to_actions() -> bool:
    global rotor_moves
    for _ in range(10):
        rotor_moves += 1
        if current(press(rows.ROTOR_NEXT, label="로터")) == "작업":
            return True
    return False


def run(name: str) -> list[str]:
    return rows.run_action(name, wait=4.0)


def open_tab_order() -> bool:
    if not find("설정", first="prev", limit=20):
        record("FAIL", "설정 버튼 찾기")
        return False
    enter(4)
    line = find("탭 순서", limit=10)
    if not line:
        record("FAIL", "설정에 「탭 순서」 줄 없음")
        return False
    record("PASS" if re.match(r"(BT\s+)?탭 순서(\s+활성화하려면|$)", line) else "WARN", "설정 「탭 순서」 줄 출력", line)
    out = enter(4)
    record("INFO", "탭 순서 화면 진입 출력", " / ".join(out)[-80:])
    return True


def check_rows(expected: list[str], label: str) -> None:
    got = []
    for _ in range(8):
        line = current(press("space 4", label="탭 순서 줄"))
        if "기본 순서로 되돌리기" in line:
            break
        if line in NAMES:
            got.append(line)
        elif line:
            record("INFO", "탭 순서 화면의 다른 줄", line[:40])
    record("PASS" if got == expected else "FAIL", f"탭 순서 줄({label})", " → ".join(got))


def check() -> None:
    out = launch()
    if not smoke.app_on_top():
        return record("FAIL", "실험판 앱 실행", smoke.focus())
    dismiss_notice(out)
    bar = tab_bar()
    record("PASS" if bar == DEFAULT else "FAIL", "새 기본 탭 줄", " → ".join(bar))

    if not open_tab_order():
        return
    check_rows(DEFAULT, "기본")
    if not find_exact("내 주변", first="prev", limit=8):
        return record("FAIL", "「내 주변」 줄 찾기")
    if not to_actions():
        return record("FAIL", "로터 「작업」 단위 없음")
    items = rows.list_actions()
    record("PASS" if items[:2] == ["맨 위로", "위로"] and "아래로" not in items else "FAIL", "마지막 줄 작업 메뉴", " → ".join(items))

    for action, position, after in (("맨 위로", 1, "채팅"), ("아래로", 2, "검색"), ("위로", 1, "채팅")):
        out = run(action)
        said = f"{position}번째로 옮겼습니다"
        intruded = any("뒤로 버튼" in o for o in out)  # 다시 앉히기의 비우기가 끼운 줄 — 통지를 지운다
        record("PASS" if any(said in o for o in out) and not intruded else "FAIL", f"「{action}」 통지(「뒤로」 줄 끼어듦 없음)", " / ".join(out)[-80:])
        time.sleep(1.5)
        nxt = current(press("space 4", label="다음 줄"))
        record("PASS" if nxt == after else "FAIL", f"「{action}」 뒤 커서가 그 줄에 남음(다음 줄 {after})", nxt)
        press("space 1", label="되돌아옴")  # 다시 「내 주변」 줄로

    since = h7.now()
    out = press("f4", wait=4, label="ESC")
    if not any(re.match(r"(BT\s+)?탭 순서", o) for o in out):
        time.sleep(1.5)  # 복귀 착지는 화면 전환이 끝난 뒤 앉는다 — 늦게 온 출력까지 본다
        out = [smoke.norm(o) for o in h7.lcd(since)]
    record("PASS" if out and re.match(r"(BT\s+)?탭 순서", out[-1]) else "FAIL", "뒤로 가면 설정 「탭 순서」 줄에 앉음(마지막 줄)", " / ".join(out)[-80:])
    moved = ["내 주변", "채팅", "검색", "길찾기"]
    bar = tab_bar()
    record("PASS" if bar == moved else "FAIL", "옮긴 뒤 탭 줄", " → ".join(bar))

    press("space z", wait=3, label="앱 닫기")
    h7.sh("am", "force-stop", DEV)
    out = launch()
    dismiss_notice(out)
    record("PASS" if any("둘러보기" in o for o in out) or find("둘러보기", limit=8) else "FAIL", "재실행 처음 화면이 내 주변(맨 앞 탭)", " / ".join(out)[-60:])
    bar = tab_bar()
    record("PASS" if bar == moved else "FAIL", "재실행 뒤 탭 줄 유지", " → ".join(bar))

    out = launch("space.dodoplanet.gildongmu.action.NEARBY")
    record("PASS" if smoke.app_on_top() and (any("둘러보기" in o for o in out) or find("둘러보기", limit=8)) else "FAIL", "바로가기 「내 주변」 → 내 주변 화면")

    if not open_tab_order():
        return
    check_rows(moved, "옮긴 뒤")
    if not find("기본 순서로 되돌리기", limit=8):
        return record("FAIL", "「기본 순서로 되돌리기」 찾기")
    out = enter(4)
    record("PASS" if any("기본 순서로 되돌렸습니다" in o for o in out) else "FAIL", "되돌리기 통지", " / ".join(out)[-60:])
    line = current(press("space 1", label="이전 줄"))
    record("PASS" if line == DEFAULT[-1] else "FAIL", f"되돌리기 뒤 커서가 버튼에 남음(이전 줄 {DEFAULT[-1]})", line)
    press("f4", wait=4, label="ESC")
    bar = tab_bar()
    record("PASS" if bar == DEFAULT else "FAIL", "되돌린 뒤 탭 줄", " → ".join(bar))


def restore_rotor() -> None:
    """로터 단위를 「문자」로(단위는 앱을 닫아도 남는다). 줄에 작업이 없으면 「작업」이 빠지므로 이름으로 찾는다."""
    for _ in range(10):
        if current(press(ROTOR_PREV, label="로터 되돌리기")) == "문자":
            return record("PASS", "로터 단위 「문자」로 되돌림")
    record("WARN", "로터 단위를 「문자」로 되돌리지 못함")


def main() -> int:
    args = sys.argv[1:]
    window = smoke.focus()
    if window == "?":
        print("adb로 한소네를 찾지 못했습니다.")
        return 2
    if smoke.TERMINAL_MODE in window:
        print("한소네가 터미널 모드입니다.")
        return 2
    if args[:1] == ["--apk"]:
        subprocess.run(["adb", "install", "-r", args[1]], check=True, timeout=300)
    if DEV not in h7.sh("pm", "list", "packages", DEV):
        print("실험판 길동무가 설치돼 있지 않습니다.")
        return 2
    try:
        h7.sh("am", "force-stop", DEV)
        check()
    except Exception as e:  # 기기 상태를 남기지 않게 마무리는 늘 한다
        record("FAIL", "점검 중 예외", repr(e)[:100])
    finally:
        if smoke.app_on_top():
            if rotor_moves:
                restore_rotor()
            press("space z", wait=3, label="앱 닫기")
    print("\n결과")
    for status, name, detail in smoke.results:
        print(f"  {status}  {name}  {detail}")
    return 1 if any(s == "FAIL" for s, _, _ in smoke.results) else 0


if __name__ == "__main__":
    sys.exit(main())
