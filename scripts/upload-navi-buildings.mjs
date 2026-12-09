#!/usr/bin/env node
/**
 * E18 건물 주출입구 조각을 Vercel Blob 비공개 저장소(`icn1`)에 올린다(맥 로컬 전용).
 * 설계: docs/superpowers/specs/2026-12-09-e18-building-entrance-design.md §4.
 *
 * 쓰는 법: BLOB_READ_WRITE_TOKEN=... node scripts/upload-navi-buildings.mjs --dir <build>/v1
 *
 * ⚠ 보안각서 나항: 클라우드 세션·CI에서 돌리지 않는다. 입력 폴더가 저장소 안이면 거부한다.
 * 출력은 개수만 쓴다.
 */
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { put } from "@vercel/blob";

const i = process.argv.indexOf("--dir");
const dir = i > 0 ? process.argv[i + 1] : null;
if (!dir) {
  console.error("--dir <조각 폴더>가 필요합니다.");
  process.exit(2);
}
const top = realpathSync(execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim());
const abs = realpathSync(dir);
if (abs === top || abs.startsWith(top + sep)) {
  console.error("조각 폴더가 저장소 안입니다. 저장소 밖 경로를 주세요.");
  process.exit(2);
}

const files = readdirSync(abs).filter((f) => f.endsWith(".json"));
let done = 0;
for (const f of files) {
  await put(`navi-buildings/v1/${f}`, readFileSync(join(abs, f)), {
    access: "private",
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: "application/json",
  });
  done++;
  if (done % 25 === 0) console.log(`${done}/${files.length}`);
}
console.log(`올림 ${done}/${files.length}`);
