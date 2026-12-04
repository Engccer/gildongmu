#!/usr/bin/env python3
"""한소네 7 점검(and-hansone: A81·A80 화면 위로 잘린 줄).

    H7_SCRIPTS=<h7.py가 있는 폴더> python3 android/scripts/hansone-and-place-scroll.py [검색어]

① 탭 전환 복원(A81): 장소 상세를 아래로 훑어 스크롤한 채 채팅 탭에 갔다 검색 탭으로 돌아오면 커서가 제목에 앉는다.
   제목 다음 줄이 본문 첫 줄(분류)이면 통과. 화면 중간 줄이나 이름 없는 「BT」면 실패.
② 「화면 처음」(INFO): 스크롤한 채 화면 처음 → 다음. 한소네가 화면 위로 잘린 줄을 이름 없는 「BT」 하나로 내고 그 사이 줄을 건너뛰는지 기록한다.
③ 길찾기 탭(A80 갈래, INFO): 아래로 훑은 뒤 화면 처음 → 다음에서 같은 모양이 나오는지 기록한다.
검색어는 공공장소(기본 「서울시청」). 전화·외부 앱 줄은 누르지 않는다.
H7_SHOTS=<폴더>를 주면 ②·③의 「화면 처음 → 다음」 단계마다 화면을 찍는다(screencap은 접근성 서비스를 건드리지 않는다).
이름 없는 「BT」가 나온 순간의 화면에서 그 버튼이 스크롤 영역 가장자리에 걸쳐 잘렸는지 본다(A80).
종료 코드: 0 통과, 1 실패, 2 시작 조건 미충족, 124 SIGTERM(바깥 timeout).
"""
import importlib.util
import os
import signal
import subprocess
import sys

signal.signal(signal.SIGTERM, lambda *_: sys.exit(124))

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("hansone_smoke", os.path.join(here, "hansone-smoke.py"))
smoke = importlib.util.module_from_spec(spec)
spec.loader.exec_module(smoke)
h7 = smoke.h7
record, press, current, find, enter = smoke.record, smoke.press, smoke.current, smoke.find, smoke.enter

NAMELESS = "BT 활성화하려면"
SHOTS = os.environ.get("H7_SHOTS")


def shot(name: str) -> None:
    if SHOTS:
        try:
            os.makedirs(SHOTS, exist_ok=True)
            with open(os.path.join(SHOTS, f"{name}.png"), "wb") as f:
                subprocess.run(["adb", "exec-out", "screencap", "-p"], stdout=f, timeout=20, check=True)
        except (OSError, subprocess.SubprocessError) as e:
            record("WARN", f"화면을 찍지 못함({name})", str(e))


def walk(n: int, label: str) -> list[str]:
    return [current(press("space 4", label=label)) for _ in range(n)]


def from_top(label: str) -> list[str]:
    press("space 123", label="화면 처음")
    seen = []
    for n in range(4):
        seen.append(walk(1, label)[0])
        shot(f"{label}-{n + 1}")
    return seen


def run(query: str) -> None:
    h7.sh("am", "force-stop", smoke.PACKAGE)
    started = h7.now()
    h7.launch(f"{smoke.PACKAGE}/.MainActivity", wait=5)
    smoke.close_release_notice(started)
    if not find("검색 탭", first="prev", limit=20):
        return record("FAIL", "검색 탭 도달")
    enter(3)
    if not find("장소 검색"):
        return record("FAIL", "검색창 도달")
    enter(2.5)
    press("8 space", wait=1.5, label="한글")
    h7.type_text(query, "ko")
    enter(6)
    current(press("space 4", label="첫 결과"))
    title = current(enter(5))
    record("INFO", "장소 상세 진입", title)
    first = walk(1, "본문 첫 줄")[0]
    walk(13, "아래로 훑기")
    seen = from_top("화면 처음부터")
    shape = "잘린 줄이 이름 없는 BT" if any(NAMELESS in s for s in seen) else "이름 있음"
    record("INFO", f"② 스크롤한 채 화면 처음 → 다음({shape})", " / ".join(s[:24] for s in seen))
    walk(10, "다시 아래로")
    if find("채팅 탭", limit=30):
        enter(4)
    if not find("검색 탭", first="prev", limit=30):
        return record("FAIL", "검색 탭 복귀")
    landed = current(enter(5))
    after = walk(1, "복원 뒤 다음")[0]
    ok = landed.startswith(title.split(" H")[0] + " H") and after == first  # 제목 줄 뒤에 「목록에서 벗어남」이 붙어 나오기도 한다
    record("PASS" if ok else "FAIL", f"① 탭 전환 복원 뒤 제목 다음이 본문 첫 줄({first[:24]})", f"{landed[:30]} → {after[:40]}")
    # ③ 길찾기 탭
    if find("길찾기 탭", limit=40):
        enter(4)
        walk(16, "길찾기 아래로")
        seen = from_top("길찾기 처음부터")
        shape = "잘린 줄이 이름 없는 BT" if any(NAMELESS in s for s in seen) else "이름 있음"
        record("INFO", f"③ 길찾기 스크롤한 채 화면 처음 → 다음({shape})", " / ".join(s[:24] for s in seen))


def main() -> int:
    window = smoke.focus()
    if window == "?":
        print("adb로 한소네를 찾지 못했습니다.")
        return 2
    if smoke.TERMINAL_MODE in window:
        print("한소네가 터미널 모드입니다(위원장 사용 중일 수 있음). 시험하지 않습니다.")
        return 2
    try:
        run(sys.argv[1] if len(sys.argv) > 1 else "서울시청")
    finally:
        smoke.cleanup()
    fails = [r for r in smoke.results if r[0] == "FAIL"]
    print(f"\n결과: {len(smoke.results) - len(fails)}개 통과·기록, {len(fails)}개 실패")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())
