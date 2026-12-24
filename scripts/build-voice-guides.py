#!/usr/bin/env python3
"""서울교통공사 음성유도기 CSV(공공데이터포털 15100171) → 정적 seed JSON.

다운로드부터 수행(재현 가능). cp949, 컬럼: 연번,호선,외부역번호,역명,설치위치.
역명 괄호 병기("서울역 (1)")를 제거하고 정규화 키(소문자·역 접미 제거)를 사전 계산한다.
갱신: 수동 재실행(원본은 반기 갱신). 산출물 asOf는 원본 파일명 기준일에서 읽는다.
⚠ messages/*.json 여섯 로케일의 subway.voiceGuideSource에는 기준일이 문구로 적혀 있어
(VOICE_GUIDES_AS_OF는 서버 전용) 함께 고치고 iOS·안드로이드 문자열을 재생성한다.
어긋나면 src/lib/__tests__/voice-guides.test.ts가 빨개진다.

종전 원천 서울 열린데이터광장 OA-22526은 2025-08에 멈춰 있어 옮겼다(2026-12-25).

normalize()는 src/lib/station-match.ts의 normalizeStationName과 동일 규칙이어야
한다(키 사전 계산이 런타임 매칭과 일치해야 함). 수정 시 양쪽을 함께 고친다.
"""
import csv, io, json, re, urllib.parse, urllib.request

BASE = "https://www.data.go.kr"
PK = "15100171"

# 원본이 역명을 잘라 적은 역. 그대로 두면 런타임 역명과 짝이 맞지 않아 조용히 빠진다.
ALIASES = {
    "남한산성": "남한산성입구",
    "디지털미디어": "디지털미디어시티",
    "효창공원": "효창공원앞",
}


def normalize(name: str) -> str:
    n = re.sub(r"\s*\([^)]*\)", "", name).strip()
    n = re.sub(r"(?:\s+(?:\S*(?:선|철도)|GTX-\S*))+$", "", n, flags=re.I).strip()
    n = re.sub(r"\s*station$", "", n, flags=re.I)
    n = re.sub(r"역$", "", n).strip()
    return n.lower()


def get(path: str, **query):
    url = f"{BASE}{path}" + (f"?{urllib.parse.urlencode(query)}" if query else "")
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    return urllib.request.urlopen(req, timeout=60)


def download() -> tuple[str, str]:
    """(CSV 본문, 기준일 YYYY-MM). 상세 페이지 → 첨부 번호 → 파일 순서로 받는다."""
    page = get(f"/data/{PK}/fileData.do").read().decode("utf-8")
    detail = re.search(rf"fn_fileDataDown\('{PK}', '(uddi:[^']+)'", page)
    assert detail, "상세 페이지에서 파일 식별자를 찾지 못했다"
    meta = json.load(get("/tcs/dss/selectFileDataDownload.do",
                         publicDataPk=PK, publicDataDetailPk=detail[1], fileDetailSn=1))
    res = get("/cmm/cmm/fileDownload.do", atchFileId=meta["atchFileId"], fileDetailSn=1)
    # 파일명은 "…_20260904.csv". 한글 헤더 인코딩과 무관하게 날짜만 읽는다.
    date = re.search(r"_(\d{4})(\d{2})\d{2}\.csv", res.headers["Content-Disposition"] or "")
    assert date, "파일명에서 기준일을 찾지 못했다"
    return res.read().decode("cp949"), f"{date[1]}-{date[2]}"


def main():
    raw, as_of = download()
    rows = list(csv.reader(io.StringIO(raw)))
    assert rows[0] == ["연번", "호선", "외부역번호", "역명", "설치위치"], rows[0]
    entries = []
    for r in rows[1:]:
        if len(r) < 5 or not r[3].strip() or not r[4].strip():
            continue
        key = normalize(r[3])
        entries.append({"key": ALIASES.get(key, key), "line": r[1].strip(), "location": r[4].strip()})
    out = {"asOf": as_of, "entries": entries}
    with open("src/lib/data/voice-guides.json", "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
    print(f"asOf: {as_of}, entries: {len(entries)}, stations: {len(set(e['key'] for e in entries))}")


if __name__ == "__main__":
    main()
