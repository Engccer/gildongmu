#!/usr/bin/env node
// 한국어 문구는 바뀌었는데 다른 언어 값이 그대로인 키의 목록(E94 위원장 판정 2026-12-28). 막는 검사가 아니다:
// 목록이 있어도 종료 코드는 0이고, 기준 ref가 없거나 읽지 못할 때만 실패한다. 새 키·지운 키는 넣지 않는다.
//
//   node scripts/i18n-stale.mjs <기준 ref>     # 예: 직전 iOS 출시 아카이브 커밋(docs/appstore/release-notes.md)
//
// 기준 ref는 필수다: 가장 최근 아카이브 커밋을 가리키는 태그나 기록된 값이 저장소에 없다.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function flatten(node, prefix = "", out = new Map()) {
  for (const [k, v] of Object.entries(node)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === "object") flatten(v, key, out);
    else out.set(key, v);
  }
  return out;
}

/** `{언어: messages}` 두 벌 → `{ko 밖 언어: [{key, koBefore, koAfter, value}]}`. */
export function staleTranslations(before, after) {
  const koBefore = flatten(before.ko);
  const changed = [...flatten(after.ko)].filter(([key, value]) => koBefore.has(key) && koBefore.get(key) !== value);
  const result = {};
  for (const [lang, messages] of Object.entries(after)) {
    if (lang === "ko") continue;
    const was = flatten(before[lang] ?? {});
    const now = flatten(messages);
    result[lang] = changed
      .filter(([key]) => now.has(key) && was.get(key) === now.get(key))
      .map(([key, value]) => ({ key, koBefore: koBefore.get(key), koAfter: value, value: now.get(key) }));
  }
  return result;
}

function git(...args) {
  return execFileSync("git", args, { cwd: REPO_ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 32 * 1024 * 1024 });
}

function main(ref) {
  if (!ref) throw new Error("사용법: node scripts/i18n-stale.mjs <기준 ref>");
  git("rev-parse", "--verify", "--quiet", "--end-of-options", `${ref}^{commit}`);
  const atRef = new Set(git("ls-tree", "--name-only", ref, "messages/").split("\n"));
  const before = {};
  const after = {};
  for (const file of readdirSync(path.join(REPO_ROOT, "messages")).filter((f) => f.endsWith(".json"))) {
    const lang = file.slice(0, -".json".length);
    after[lang] = JSON.parse(readFileSync(path.join(REPO_ROOT, "messages", file), "utf8"));
    if (atRef.has(`messages/${file}`)) before[lang] = JSON.parse(git("show", `${ref}:messages/${file}`));
  }
  if (!before.ko) throw new Error(`${ref}에 messages/ko.json이 없다`);
  for (const [lang, rows] of Object.entries(staleTranslations(before, after))) {
    console.log(`${lang} ${rows.length}건`);
    for (const r of rows) {
      console.log(`  ${r.key}\n    ko 전: ${JSON.stringify(r.koBefore)}\n    ko 후: ${JSON.stringify(r.koAfter)}\n    ${lang}: ${JSON.stringify(r.value)}`);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv[2]);
  } catch (e) {
    console.error(process.argv[2] ? `기준 ref를 읽지 못했다: ${process.argv[2]}\n${e.message}` : e.message);
    process.exit(1);
  }
}
