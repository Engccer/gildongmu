#!/usr/bin/env python3
"""내비게이션용DB 건물정보 → 나들이 아파트 단지 조각 JSON(E82 아파트, 맥 로컬 전용).

설계: docs/superpowers/specs/2026-12-09-e82-apartment-landmark-design.md §5(원천 판정 2026-12-09: 도로명주소 건물 자료).

⚠ 보안각서(가항 좌표 표시 금지·나항 국외 반출 금지) 때문에 입력·출력은 저장소 밖에만 둔다. 출력 폴더가 git 작업 트리
안이면 거부한다. 출력에 좌표가 들어가므로 이 스크립트는 좌표를 찍지 않는다(건수만).

입력: 공동주택구분(18열) = 1(아파트)인 건물의 시군구(1열 앞 5자리)·시군구용건물명(12열)·지상층수(16열)·동 이름(20열)·
건물중심점(24·25열, UTM-K EPSG:5179).
단지: 같은 시군구에서 같은 이름이고 동끼리 `LINK_M` 안으로 이어진 덩어리. 동 이름이 부속 건물(관리동·상가·경비실 …)이면
점에서 빼고(본동이 하나도 없으면 전부 점), 큰 단지는 본동 3개 이상이거나 최고 지상층수 15 이상.
이름: 시군구용건물명 자체가 동 조각(「상계주공아파트 602동」 꼴, 다른 단지의 동이 따로 등록된 것)이면 싣지 않는다(떼어 실으면 서로 다른
단지의 동이 한 이름으로 들린다, 조사 9.2절). 괄호 속 동 목록(「(107,108동)」)은 떼고, 비었거나 동 하나뿐이면 싣지 않으며,
「아파트」가 없으면 붙인다(판정 2026-12-09 ㄱ).

출력: <out>/v1/<시군구5>.json = [[이름, 큰 단지 1/0, [[위도, 경도], ...]], ...]
      <out>/v1/index.json = {"<시군구5>": [최소 위도, 최소 경도, 최대 위도, 최대 경도]}  (서버가 반경에 걸친 조각을 고른다)
      <out>/v1/manifest.json = {"source": ..., "shards": N, "complexes": N, "points": N}

필요: 7z(Homebrew). 좌표 변환은 표준 라이브러리 구현(`utmk_to_wgs84`, pyproj 없이)이다.
"""
import argparse
import json
import math
import os
import re
import subprocess
import sys
from collections import defaultdict

COL_BCODE, COL_NAME, COL_FLOORS, COL_KIND, COL_DONG, COL_CX, COL_CY = 1, 12, 16, 18, 20, 24, 25
LINK_M = 200
ACCESSORY = re.compile(
    r"경비|상가|관리|노인|경로|유치원|어린이집|주민|커뮤니티|기계|전기|펌프|보육|복리|주차|근린|문고|독서|헬스|휴게|쓰레기|분리|"
    r"변전|정화|보안|게이트|문주|어린이|부속|공용"
)
# 동 이름: 숫자를 품은 동(「602동」, 「제2동」)이나 한 글자 동(「A동」, 「가동」). 한 글자는 영문과 가나다 순 글자만이다 —
# 「힐스테이트 강동」, 「호반써밋 목동」의 법정동 이름을 동으로 읽지 않는다.
DONG_LABEL = r"(?:[A-Za-z0-9가-힣-]*\d+[A-Za-z]?|[A-Za-z]|[가나다라마바사아자차카타파하])동"
DONG_PAREN = re.compile(rf"\s*\((?:[^()]*\d+[A-Za-z]?동[^()]*|{DONG_LABEL})\)$")
DONG_TAIL = re.compile(rf"\s+{DONG_LABEL}$")
DONG_ATTACHED = re.compile(r"(?:\d+[A-Za-z]?|[A-Z])동$")
DONG_ONLY = re.compile(rf"^{DONG_LABEL}$")
# 이 낱말로 끝나는 이름은 「아파트」를 붙이지 않는다(「창신3동주민센터아파트」가 되지 않게).
FACILITY = re.compile(r"(?:상가|오피스텔|원룸|숙소|기숙사|시장|관사|복지관|센터|교회|학교|병원|호텔|주차장|다세대)$")

# ── EPSG:5179(UTM-K, GRS80 횡메르카토르) → WGS84. GRS80과 WGS84 타원체 차이는 mm 수준이라 무시한다.
A = 6378137.0
F = 1 / 298.257222101
E2 = F * (2 - F)
EP2 = E2 / (1 - E2)
K0, LAT0, LON0, FE, FN = 0.9996, math.radians(38.0), math.radians(127.5), 1_000_000.0, 2_000_000.0


def _meridian(phi: float) -> float:
    e4, e6 = E2 * E2, E2 * E2 * E2
    return A * (
        (1 - E2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi
        - (3 * E2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi)
        + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi)
        - (35 * e6 / 3072) * math.sin(6 * phi)
    )


def utmk_to_wgs84(x: float, y: float) -> tuple[float, float]:
    """(동향, 북향) m → (위도, 경도) 도. Snyder(1987) 횡메르카토르 역변환."""
    m = _meridian(LAT0) + (y - FN) / K0
    mu = m / (A * (1 - E2 / 4 - 3 * E2 * E2 / 64 - 5 * E2 ** 3 / 256))
    e1 = (1 - math.sqrt(1 - E2)) / (1 + math.sqrt(1 - E2))
    phi1 = (
        mu
        + (3 * e1 / 2 - 27 * e1 ** 3 / 32) * math.sin(2 * mu)
        + (21 * e1 ** 2 / 16 - 55 * e1 ** 4 / 32) * math.sin(4 * mu)
        + (151 * e1 ** 3 / 96) * math.sin(6 * mu)
        + (1097 * e1 ** 4 / 512) * math.sin(8 * mu)
    )
    s, c, t = math.sin(phi1), math.cos(phi1), math.tan(phi1)
    c1 = EP2 * c * c
    t1 = t * t
    n1 = A / math.sqrt(1 - E2 * s * s)
    r1 = A * (1 - E2) / (1 - E2 * s * s) ** 1.5
    d = (x - FE) / (n1 * K0)
    lat = phi1 - (n1 * t / r1) * (
        d * d / 2
        - (5 + 3 * t1 + 10 * c1 - 4 * c1 * c1 - 9 * EP2) * d ** 4 / 24
        + (61 + 90 * t1 + 298 * c1 + 45 * t1 * t1 - 252 * EP2 - 3 * c1 * c1) * d ** 6 / 720
    )
    lon = LON0 + (
        d - (1 + 2 * t1 + c1) * d ** 3 / 6 + (5 - 2 * c1 + 28 * t1 - 3 * c1 * c1 + 8 * EP2 + 24 * t1 * t1) * d ** 5 / 120
    ) / c
    return math.degrees(lat), math.degrees(lon)


def refuse_inside_repo(out: str) -> None:
    """출력 경로가 어느 git 작업 트리 안이든 거부한다(`build-navi-buildings.py`와 같은 규칙)."""
    p = os.path.abspath(out)
    while not os.path.exists(p):
        p = os.path.dirname(p)
    inside = subprocess.run(
        ["git", "-C", p, "rev-parse", "--is-inside-work-tree"], capture_output=True, text=True,
    ).stdout.strip()
    if inside == "true":
        print("출력 폴더가 git 저장소 안입니다. 저장소 밖 경로를 주세요.", file=sys.stderr)
        sys.exit(2)


def complex_name(raw: str) -> str | None:
    """시군구용건물명 → 낭독 이름. None이면 싣지 않는다.

    띄어 쓰거나 붙여 쓴 동 꼬리(「상계주공아파트 602동」, 「센트로파크A동」)는 다른 단지의 동이 따로 등록된 조각이라 뺀다.
    괄호 속 동(「신서아너스뷰아파트(101동)」)은 떼어 같은 이름 단지와 묶는다. 글자가 없는 이름(「101」)도 뺀다.
    """
    raw = raw.strip()
    if DONG_TAIL.search(raw):
        return None
    name = DONG_PAREN.sub("", raw).strip()
    if not name or DONG_ONLY.match(name) or DONG_ATTACHED.search(name):
        return None
    if not re.search(r"[가-힣A-Za-z]", name.replace("아파트", "")):
        return None
    return name if "아파트" in name or FACILITY.search(name) else name + "아파트"


def is_accessory(dong: str, floors: int) -> bool:
    return bool(ACCESSORY.search(dong)) or (floors <= 2 and dong != "" and not re.search(r"\d", dong))


def clusters(points: list[tuple[float, float]]) -> list[list[int]]:
    """UTM-K 점들을 `LINK_M` 안으로 이어지는 덩어리로 나눈다(격자 + 합집합 찾기)."""
    parent = list(range(len(points)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    grid: dict[tuple[int, int], list[int]] = defaultdict(list)
    for i, (x, y) in enumerate(points):
        grid[(int(x // LINK_M), int(y // LINK_M))].append(i)
    for (gx, gy), members in grid.items():
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for j in grid.get((gx + dx, gy + dy), []):
                    for i in members:
                        if i < j and math.dist(points[i], points[j]) <= LINK_M:
                            parent[find(i)] = find(j)
    out: dict[int, list[int]] = defaultdict(list)
    for i in range(len(points)):
        out[find(i)].append(i)
    return list(out.values())


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--archive", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    refuse_inside_repo(args.out)

    listing = subprocess.run(["7z", "l", args.archive], capture_output=True, text=True, check=True).stdout
    files = sorted(set(re.findall(r"match_build_\w+\.txt", listing)))
    # (시군구, 원래 이름) → [(x, y, 층수, 동 이름)]
    groups: dict[tuple[str, str], list[tuple[float, float, int, str]]] = defaultdict(list)
    for name in files:
        proc = subprocess.Popen(["7z", "x", "-so", args.archive, name], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
        assert proc.stdout is not None
        for raw in proc.stdout:
            f = raw.decode("cp949", errors="replace").rstrip("\r\n").split("|")
            if len(f) < COL_CY or f[COL_KIND - 1] != "1" or not f[COL_CX - 1] or not f[COL_CY - 1]:
                continue
            floors = int(f[COL_FLOORS - 1]) if f[COL_FLOORS - 1].isdigit() else 0
            groups[(f[COL_BCODE - 1][:5], f[COL_NAME - 1].strip())].append(
                (float(f[COL_CX - 1]), float(f[COL_CY - 1]), floors, f[COL_DONG - 1].strip()))
        if proc.wait() != 0:
            print(f"7z 추출 실패: {name}", file=sys.stderr)
            sys.exit(1)

    shards: dict[str, list] = defaultdict(list)
    index: dict[str, list[float]] = {}
    skipped = points_total = large_total = 0
    # 낭독 이름으로 다시 묶는다 — 「제일」과 「제일아파트」, 「○○(101동)」과 「○○」가 한 시군구에 따로 등록돼 있어도 한 단지다.
    named: dict[tuple[str, str], list[tuple[float, float, int, str]]] = defaultdict(list)
    for (code, raw_name), rows in groups.items():
        name = complex_name(raw_name)
        if name is None:
            skipped += 1
            continue
        named[(code, name)].extend(rows)
    for (code, name), rows in named.items():
        for members in clusters([(r[0], r[1]) for r in rows]):
            dongs = [rows[i] for i in members]
            main_dongs = [r for r in dongs if not is_accessory(r[3], r[2])]
            large = len(main_dongs) >= 3 or max(r[2] for r in dongs) >= 15
            pts = [utmk_to_wgs84(r[0], r[1]) for r in (main_dongs or dongs)]
            pts = sorted({(round(la, 6), round(lo, 6)) for la, lo in pts})
            shards[code].append([name, 1 if large else 0, [list(p) for p in pts]])
            points_total += len(pts)
            large_total += large
            box = index.setdefault(code, [90.0, 180.0, -90.0, -180.0])
            for la, lo in pts:
                box[0], box[1], box[2], box[3] = min(box[0], la), min(box[1], lo), max(box[2], la), max(box[3], lo)

    out_dir = os.path.join(args.out, "v1")
    os.makedirs(out_dir, exist_ok=True)
    for code, table in shards.items():
        table.sort(key=lambda c: (c[0], c[2][0]))
        with open(os.path.join(out_dir, f"{code}.json"), "w", encoding="utf-8") as fp:
            json.dump(table, fp, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(out_dir, "index.json"), "w", encoding="utf-8") as fp:
        json.dump(index, fp, separators=(",", ":"))
    complexes = sum(len(t) for t in shards.values())
    source = re.search(r"(\d{6})", os.path.basename(args.archive))
    with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8") as fp:
        json.dump({"source": source.group(1) if source else None, "shards": len(shards), "complexes": complexes,
                   "points": points_total}, fp)
    print(f"조각 {len(shards)}개, 단지 {complexes}(큰 단지 {large_total}), 점 {points_total}, 이름 없거나 동 조각이라 뺀 묶음 {skipped}")


if __name__ == "__main__":
    main()
