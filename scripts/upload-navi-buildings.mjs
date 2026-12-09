#!/usr/bin/env node
/**
 * E18 건물 주출입구 조각을 Vercel Blob 비공개 저장소(`icn1`)에 올린다(맥 로컬 전용).
 * 설계: docs/superpowers/specs/2026-12-09-e18-building-entrance-design.md §4.
 *
 * 쓰는 법: BLOB_READ_WRITE_TOKEN=... node scripts/upload-navi-buildings.mjs --prefix navi-buildings/v2 --dir <build>/v2
 *   E82 아파트 조각(`scripts/build-navi-apartments.py`)은 `--prefix navi-apartments/v1 --dir <build>/apartments/v1`.
 *   두 자료는 파일 이름(`<시군구5>.json`)이 같아 접두를 빠뜨리면 서로 덮어쓴다 — 그래서 `--prefix`는 기본값 없이 필수다.
 *
 * ⚠ 보안각서 나항: 클라우드 세션·CI에서 돌리지 않는다. 입력 폴더가 저장소 안이면 거부한다.
 * 출력은 개수만 쓴다.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { put } from "@vercel/blob";

const i = process.argv.indexOf("--dir");
const dir = i > 0 ? process.argv[i + 1] : null;
const p = process.argv.indexOf("--prefix");
const prefix = p > 0 ? process.argv[p + 1] : null;
if (!dir || !prefix || !/^navi-(?:buildings|apartments)\/v\d+$/.test(prefix)) {
  console.error("--dir <조각 폴더>와 --prefix(navi-buildings/vN 또는 navi-apartments/vN)가 필요합니다.");
  process.exit(2);
}
const abs = realpathSync(dir);
// 어느 git 작업 트리 안이든 거부한다(이 저장소·형제 worktree·대소문자 변형 포함).
let inside = "false";
try {
  inside = execFileSync("git", ["-C", abs, "rev-parse", "--is-inside-work-tree"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
} catch {
  // 저장소 밖이면 git이 실패한다
}
if (inside === "true") {
  console.error("조각 폴더가 git 저장소 안입니다. 저장소 밖 경로를 주세요.");
  process.exit(2);
}

const files = readdirSync(abs).filter((f) => f.endsWith(".json"));
let done = 0;
// 조각 하나에 몇 초씩 걸려(1.4MB 약 3.5초) 동시에 넷씩 올린다.
const queue = [...files];
async function worker() {
  for (let f = queue.shift(); f; f = queue.shift()) {
    await put(`${prefix}/${f}`, readFileSync(join(abs, f)), {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: "application/json",
    });
    done++;
    if (done % 10 === 0) console.log(`${done}/${files.length}`);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
console.log(`올림 ${done}/${files.length}`);
