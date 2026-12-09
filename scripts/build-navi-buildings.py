#!/usr/bin/env python3
"""내비게이션용DB 건물정보를 시군구 조각 JSON으로 줄인다(E18, 맥 로컬 전용).

설계: docs/superpowers/specs/2026-12-09-e18-building-entrance-design.md §4.

⚠ 보안각서(가항 좌표 표시 금지·나항 국외 반출 금지) 때문에 입력·출력은 저장소 밖에만 둔다.
출력 폴더가 저장소 안이면 거부한다. 출력에 좌표가 들어가므로 이 스크립트는 좌표를 찍지 않는다.

출력: <out>/v1/<시군구5>.json = {"<도로명>|<지하0/1>|<본번>|<부번>": [[이름, 지상층수, 위도, 경도], ...]}
      <out>/v1/manifest.json = {"source": ..., "shards": N, "rows": N}

필요: 7z(Homebrew), pyproj(저장소 밖 venv에 설치).
"""
import argparse
import json
import os
import re
import subprocess
import sys
from collections import defaultdict

from pyproj import Transformer

# 1-based 열 번호(가이드 「도로명주소DB 레이아웃(내비게이션용DB)」).
COL_BCODE, COL_ROAD, COL_UNDER, COL_BON, COL_BU = 1, 6, 7, 8, 9
COL_NAME, COL_FLOORS, COL_DETAIL = 12, 16, 20
COL_ENT_X, COL_ENT_Y = 26, 27


def refuse_inside_repo(out: str) -> None:
    """출력 경로가 어느 git 작업 트리 안이든 거부한다(이 저장소·형제 worktree·대소문자 변형 포함).

    아직 없는 경로는 가장 가까운 실재 상위 폴더에서 git에 묻는다.
    """
    p = os.path.abspath(out)
    while not os.path.exists(p):
        p = os.path.dirname(p)
    inside = subprocess.run(
        ["git", "-C", p, "rev-parse", "--is-inside-work-tree"], capture_output=True, text=True,
    ).stdout.strip()
    if inside == "true":
        print("출력 폴더가 git 저장소 안입니다. 저장소 밖 경로를 주세요.", file=sys.stderr)
        sys.exit(2)


def list_building_files(archive: str) -> list[str]:
    listing = subprocess.run(["7z", "l", archive], capture_output=True, text=True, check=True).stdout
    return sorted(set(re.findall(r"match_build_\w+\.txt", listing)))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--archive", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    refuse_inside_repo(args.out)

    to_wgs = Transformer.from_crs(5179, 4326, always_xy=True)
    shards: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    rows = 0
    for name in list_building_files(args.archive):
        proc = subprocess.Popen(["7z", "x", "-so", args.archive, name], stdout=subprocess.PIPE)
        assert proc.stdout is not None
        for raw in proc.stdout:
            f = raw.decode("cp949", errors="replace").rstrip("\r\n").split("|")
            if len(f) < COL_ENT_Y or not f[COL_ENT_X - 1] or not f[COL_ENT_Y - 1]:
                continue  # 비공개·공개제한 건물은 위치값이 없다
            lng, lat = to_wgs.transform(float(f[COL_ENT_X - 1]), float(f[COL_ENT_Y - 1]))
            base, detail = f[COL_NAME - 1].strip(), f[COL_DETAIL - 1].strip()
            label = f"{base} {detail}".strip() if detail else base
            floors = int(f[COL_FLOORS - 1] or 0)
            key = "|".join([f[COL_ROAD - 1], f[COL_UNDER - 1], f[COL_BON - 1], f[COL_BU - 1]])
            shards[f[COL_BCODE - 1][:5]][key].append([label, floors, round(lat, 6), round(lng, 6)])
            rows += 1
        if proc.wait() != 0:
            print(f"7z 추출 실패: {name}", file=sys.stderr)
            sys.exit(1)
        print(f"{name} 처리, 누적 {rows}행")

    out_dir = os.path.join(args.out, "v1")
    os.makedirs(out_dir, exist_ok=True)
    for code, table in shards.items():
        with open(os.path.join(out_dir, f"{code}.json"), "w", encoding="utf-8") as fp:
            json.dump(table, fp, ensure_ascii=False, separators=(",", ":"))
    source = re.search(r"(\d{6})", os.path.basename(args.archive))
    with open(os.path.join(out_dir, "manifest.json"), "w", encoding="utf-8") as fp:
        json.dump({"source": source.group(1) if source else None, "shards": len(shards), "rows": rows}, fp)
    print(f"조각 {len(shards)}개, {rows}행")


if __name__ == "__main__":
    main()
