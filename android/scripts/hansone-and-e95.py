#!/usr/bin/env python3
"""한소네 7 점검(and-e95: B31 대중교통 안내 E95 배선 — 남은 줄·탈 칸·진행 상황 전 과정 브리핑).

`hansone-and-m5-transit-5.py`의 단계(새 소식·검색·시작 버튼·시트 착지)를 그대로 불러 쓰고, 시트가 선 뒤 E95 줄만 본다.

    H7_SCRIPTS=<h7.py가 있는 폴더> python3 android/scripts/hansone-and-e95.py [검색어]

판정은 점자·화면 출력 기록(LCD)만 쓴다. 실제 승차·전화 걸기 없이 대기 국면에서 닿는 범위까지만 본다(역 전화 작업 메뉴는 열지 않는다).
대중교통 조회 한 번(ODsay 1회)이 든다. 종료 코드: 0 통과, 1 실패, 2 시작 조건 미충족.
"""
import importlib.util
import os
import sys

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("m5t5", os.path.join(here, "hansone-and-m5-transit-5.py"))
t = importlib.util.module_from_spec(spec)
spec.loader.exec_module(t)
smoke, record, find, enter, press, current = t.smoke, t.record, t.find, t.enter, t.press, t.current

L_REMAINING = "목적지까지"  # transitGuide_remainingStops 줄 머리(대기 중엔 도착 시각 없음)
L_REMAINING_WALK = "남은 도보"  # transitGuide_remainingWalk
L_QUICK = (" 문.",)  # route_transit_quickBoard* 「빠른 환승 8-4 문.」·「엘리베이터 3-3 문, 계단 2-4 문.」
L_PAST = "지난 구간"  # transitGuide_briefingPast
L_CURRENT = "지금 구간"  # transitGuide_briefingCurrent
L_OLD_QUICK_EXIT = "빠른 하차"  # 옛 대기 목록 줄(E95 ①에서 뺐다)


def check_e95_sheet() -> None:
    if not t.guard("대중교통 시트"):
        return
    title = find(t.L_TRANSIT_TITLE, first="prev", limit=16)
    if not title:
        record("FAIL", "대중교통 시트 제목", "시트가 서지 않음")
        return
    lines = [title] + t.sheet_lines()
    for l in lines:
        print(f"   | {l}", flush=True)
    status_i = next((i for i, l in enumerate(lines[1:5], 1) if any(h in l for h in t.WAIT_HINTS + t.RIDE_HINTS)), None)
    if status_i is None:
        record("WARN", "상태 문장 행", "제목 뒤 4줄에 상태 낱말 없음")
        return
    status = lines[status_i]
    nxt = lines[status_i + 1] if status_i + 1 < len(lines) else ""
    record("PASS" if nxt.startswith(L_REMAINING) or nxt.startswith(L_REMAINING_WALK) else "FAIL", "③ 상태 문장 바로 다음 줄이 남은 정거장·시간", nxt[:70])
    record("PASS" if "도착 예상" not in nxt else "FAIL", "③ 대기 중 남은 줄에 도착 시각 없음", nxt[:70])
    record("INFO", "① 상태 문장 탈 칸 조각", "있음" if any(q in status for q in L_QUICK) else "이 경로에 문 정보 없음(정상일 수 있음)")
    old = [l for l in lines if L_OLD_QUICK_EXIT in l]
    record("FAIL" if old else "PASS", "① 대기 목록의 옛 빠른 하차 줄 없음", old[0][:60] if old else "")
    twice = [l for l in lines if t.doubled(l)]
    record("FAIL" if twice else "PASS", "시트 줄 한 번 출력", twice[0][:60] if twice else "")


def check_e95_overview() -> None:
    if not t.guard("진행 상황"):
        return
    btn = find(t.L_PROGRESS, first="prev", limit=t.SCAN_LIMIT)
    if not btn:
        record("WARN", "「진행 상황」 단추", "못 찾음")
        return
    enter(5)
    rows = []
    for _ in range(14):
        line = current(press("space 4", label="조망 줄"))
        if rows and line == rows[-1]:
            break
        if line:
            rows.append(line)
    for r in rows:
        print(f"   | {r}", flush=True)
    first_body = next((r for r in rows if not r.startswith("BT ") and "닫기" not in r), "")
    record("PASS" if any(r.startswith(L_REMAINING) or r.startswith(L_REMAINING_WALK) for r in rows[:4]) else "FAIL", "③ 조망 머리 다음 첫 행이 남은 줄", first_body[:70])
    record("PASS" if any(r.startswith(L_CURRENT) or r.startswith(L_PAST) for r in rows) else "FAIL", "④ 전 과정 브리핑의 지난·지금 표식", next((r for r in rows if L_CURRENT in r or L_PAST in r), "")[:70])
    t.sh("input", "keyevent", "4")  # 뒤로 가기(조망 닫기)


L_WELCOME = "설치해 주셔서 감사합니다"  # 첫 설치 환영 창(android_releaseNotice_welcome*)


def close_welcome() -> None:
    """새 소식 창과 제목이 다른 첫 설치 환영 창이 떠 있으면 「닫기」로 닫는다(판정 대상 아님)."""
    if not find(L_WELCOME, first="prev", limit=12):
        return
    if find(t.L_NOTICE_CLOSE, limit=14):
        enter(4)
        record("INFO", "첫 설치 환영 창 닫음")
    else:
        record("WARN", "첫 설치 환영 창 「닫기」 못 찾음")


def run(query: str) -> None:
    if not t.step_notice():
        return
    close_welcome()
    if not t.step_search(query) or not t.step_start_button():
        return
    kind = t.step_open_sheet()
    if kind == "none":
        return
    if kind == "walk":
        record("INFO", "승차 전 도보 시트에 머묾", "E95 대중교통 줄 단계를 건너뛰고 종료")
        t.check_stop()
        return
    check_e95_sheet()
    check_e95_overview()
    t.check_stop()


def main() -> int:
    window = smoke.focus()
    if window == "?":
        print("adb로 한소네를 찾지 못했습니다.")
        return 2
    if smoke.TERMINAL_MODE in window:
        print("한소네가 터미널 모드입니다. 화면 읽기 프로그램 연결을 끊은 뒤 다시 실행하세요.")
        return 2
    try:
        run(sys.argv[1] if len(sys.argv) > 1 else "국립중앙박물관")
    finally:
        smoke.cleanup()
    print("\n결과")
    for status, name, detail in smoke.results:
        print(f"  {status}  {name}  {detail}")
    return 1 if any(s == "FAIL" for s, _, _ in smoke.results) else 0


if __name__ == "__main__":
    sys.exit(main())
